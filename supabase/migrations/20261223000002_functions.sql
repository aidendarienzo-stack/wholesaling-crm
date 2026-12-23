-- Permission helpers, triggers, and the two actions that need server-side checks.
-- Helpers live in the "app" schema, which the public API does not expose.

create function app.my_role() returns public.team_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create function app.is_contracted(d uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deals where id = d and contracted_at is not null)
$$;

create function app.dispo_sees_price() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select dispo_can_see_contract_price from public.team_settings), false)
$$;

create function app.is_assigned_buyer(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.offers o join public.deals d on d.id = o.deal_id
    where o.buyer_id = b and o.status = 'accepted' and d.contracted_at is not null)
$$;

-- Text arguments so a malformed storage path returns false instead of an error.
create function app.can_read_document(d text, category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case app.my_role()
    when 'admin' then true
    when 'tc' then exists (select 1 from public.deals where id::text = d and contracted_at is not null)
    when 'dispo' then
      exists (select 1 from public.deals where id::text = d and contracted_at is not null)
      -- these papers show the contract price, so they follow the price toggle
      and (category in ('assignment', 'pof', 'photos', 'emd_receipt', 'title_commitment', 'lien_search')
           or app.dispo_sees_price())
    else false end
$$;

create function app.can_upload_document(d text, category text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case app.my_role()
    when 'admin' then exists (select 1 from public.deals where id::text = d)
    when 'dispo' then category in ('pof', 'assignment', 'photos')
      and exists (select 1 from public.deals where id::text = d and contracted_at is not null)
    when 'tc' then category in ('title_commitment', 'lien_search', 'hud_alta', 'payoff', 'addendum', 'emd_receipt')
      and exists (select 1 from public.deals where id::text = d and contracted_at is not null)
    else false end
$$;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['team_settings','deals','deal_financials','deal_private','sellers',
    'buyers','offers','tc_transactions','tc_escrow','tc_checklist_items'] loop
    execute format('create trigger touch before update on public.%I for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;

-- A deal becomes visible to Dispo and TC once contracted. Moving it back hides it again.
-- A dead deal keeps whatever visibility it had.
create function app.set_contracted_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage in ('new_lead', 'contacted', 'underwriting', 'offer_sent') then
    new.contracted_at := null;
  elsif new.stage = 'dead' then
    new.contracted_at := case when tg_op = 'UPDATE' then old.contracted_at end;
  else
    new.contracted_at := coalesce(case when tg_op = 'UPDATE' then old.contracted_at end, now());
  end if;
  if new.stage <> 'dead' then new.dead_reason := null; end if;
  return new;
end $$;
create trigger contracted before insert or update on public.deals
  for each row execute function app.set_contracted_at();

create function app.after_deal_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deal_financials (deal_id) values (new.id);
  insert into public.deal_private (deal_id) values (new.id);
  return new;
end $$;
create trigger companions after insert on public.deals
  for each row execute function app.after_deal_insert();

create function app.log_stage_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activities (deal_id, actor_id, type, visibility, body)
  values (new.id, auth.uid(), 'stage_change', 'team', old.stage::text || ' -> ' || new.stage::text);
  return new;
end $$;
create trigger stage_log after update on public.deals
  for each row when (old.stage is distinct from new.stage) execute function app.log_stage_change();

create function app.stamp_checklist() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.is_completed then
    new.completed_at := null; new.completed_by := null;
  elsif tg_op = 'INSERT' or not old.is_completed then
    new.completed_at := now(); new.completed_by := auth.uid();
  end if;
  return new;
end $$;
create trigger stamp before insert or update on public.tc_checklist_items
  for each row execute function app.stamp_checklist();

-- New logins start with no role and no access. Role is never read from sign-up
-- metadata, because the person signing up controls that.
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- Dispo and TC cannot update deals directly; they move stages through this.
create function public.move_deal_stage(p_deal uuid, p_stage public.deal_stage, p_dead_reason public.dead_reason default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.team_role := app.my_role();
  cur public.deal_stage;
begin
  select stage into cur from public.deals
    where id = p_deal and (r = 'admin' or contracted_at is not null) for update;
  if r is null or cur is null then
    raise exception 'Deal not found' using errcode = 'P0002';
  end if;
  if not (
    r = 'admin'
    or (r = 'dispo'
        and cur in ('under_contract', 'dispo_prep', 'active_marketing', 'offers_received', 'assigned')
        and p_stage in ('dispo_prep', 'active_marketing', 'offers_received', 'assigned'))
    or (r = 'tc'
        and cur in ('assigned', 'emd_title_open', 'due_diligence', 'clear_to_close', 'closed_funded')
        and p_stage in ('emd_title_open', 'due_diligence', 'clear_to_close', 'closed_funded'))
  ) then
    raise exception 'Your role cannot move this deal from % to %', cur, p_stage using errcode = '42501';
  end if;
  update public.deals set stage = p_stage, dead_reason = p_dead_reason where id = p_deal;
end $$;

create function public.set_member_access(p_user uuid, p_role public.team_role, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.my_role() is distinct from 'admin' then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot change your own access' using errcode = '42501';
  end if;
  update public.profiles set role = p_role, is_active = p_active where id = p_user;
  if not found then raise exception 'User not found' using errcode = 'P0002'; end if;
end $$;

revoke execute on all functions in schema app from public;
revoke execute on function public.move_deal_stage(uuid, public.deal_stage, public.dead_reason) from public, anon;
revoke execute on function public.set_member_access(uuid, public.team_role, boolean) from public, anon;
grant usage on schema app to authenticated;
grant execute on function app.my_role(), app.is_contracted(uuid), app.dispo_sees_price(),
  app.is_assigned_buyer(uuid), app.can_read_document(text, text), app.can_upload_document(text, text) to authenticated;
grant execute on function public.move_deal_stage(uuid, public.deal_stage, public.dead_reason) to authenticated, service_role;
grant execute on function public.set_member_access(uuid, public.team_role, boolean) to authenticated;
