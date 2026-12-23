-- Handoff gates, closing checklist, offers to price, notifications, buyer tools, first-admin setup.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete cascade,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;
create policy own_read on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (select app.my_role()) is not null);
create policy own_mark on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.notifications;

-- Tells the assigned person, or everyone in that role when nobody is assigned.
create function app.notify(p_deal uuid, p_role public.team_role, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, deal_id, body)
  select p.id, d.id, p_body || ': ' || d.street_address
  from public.deals d join public.profiles p on p.role = p_role and p.is_active
  where d.id = p_deal and p.id is distinct from auth.uid()
    and (p_role = 'admin'
      or (p_role = 'dispo' and coalesce(d.assigned_dispo_id, p.id) = p.id)
      or (p_role = 'tc' and coalesce(d.assigned_tc_id, p.id) = p.id))
$$;

create function app.stage_gate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  missing text[] := '{}';
  hrs int;
begin
  if new.stage = 'dead' then return new; end if;
  if old.contracted_at is null and new.contracted_at is not null then
    if not exists (select 1 from public.deal_financials where deal_id = new.id and contract_price is not null) then missing := array_append(missing, 'contract price'); end if;
    if new.inspection_deadline is null then missing := array_append(missing, 'inspection deadline'); end if;
    if new.closing_date is null then missing := array_append(missing, 'closing date'); end if;
    if not exists (select 1 from public.documents where deal_id = new.id and category = 'psa') then missing := array_append(missing, 'signed PSA file'); end if;
    if missing <> '{}' then
      raise exception 'Before this deal goes under contract, add: %', array_to_string(missing, ', ') using errcode = 'P0001';
    end if;
  end if;
  if new.stage >= 'assigned' and (old.stage < 'assigned' or old.stage = 'dead') then
    if not exists (select 1 from public.offers where deal_id = new.id and status = 'accepted') then missing := array_append(missing, 'accepted offer'); end if;
    if not exists (select 1 from public.documents where deal_id = new.id and category = 'assignment') then missing := array_append(missing, 'signed assignment file'); end if;
    if not exists (select 1 from public.offers o join public.buyers b on b.id = o.buyer_id
        where o.deal_id = new.id and o.status = 'accepted' and b.pof_date is not null) then missing := array_append(missing, 'buyer proof-of-funds date'); end if;
    if missing <> '{}' then
      raise exception 'Before this deal is assigned, add: %', array_to_string(missing, ', ') using errcode = 'P0001';
    end if;
    if new.emd_due_at is null then
      select emd_hard_window_hours into hrs from public.offers where deal_id = new.id and status = 'accepted';
      new.emd_due_at := now() + make_interval(hours => hrs);
    end if;
  end if;
  return new;
end $$;
-- Named to run after the "contracted" trigger, which sets contracted_at.
create trigger gate before update on public.deals
  for each row when (old.stage is distinct from new.stage) execute function app.stage_gate();

create function app.after_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.contracted_at is not null and (tg_op = 'INSERT' or old.contracted_at is null) then
    insert into public.tc_transactions (deal_id) values (new.id) on conflict do nothing;
    insert into public.tc_escrow (deal_id) values (new.id) on conflict do nothing;
    if not exists (select 1 from public.tc_checklist_items where deal_id = new.id) then
      insert into public.tc_checklist_items (deal_id, title, category, created_at) values
        (new.id, 'Open title', 'title_lien', now() + interval '1 ms'), (new.id, 'Order lien and municipal search', 'title_lien', now() + interval '2 ms'),
        (new.id, 'Order mortgage payoff or HOA estoppel', 'payoff_hoa', now() + interval '3 ms'), (new.id, 'Verify seller ID and vesting', 'contract', now() + interval '4 ms'),
        (new.id, 'Confirm EMD receipt', 'emd', now() + interval '5 ms'), (new.id, 'Review ALTA / HUD', 'closing_hud', now() + interval '6 ms'),
        (new.id, 'Schedule closing', 'closing_hud', now() + interval '7 ms'), (new.id, 'Confirm wire disbursement', 'closing_hud', now() + interval '8 ms');
    end if;
    perform app.notify(new.id, 'dispo', 'New contract to market');
    perform app.notify(new.id, 'tc', 'New contract, open title');
  end if;
  if tg_op = 'UPDATE' and new.stage is distinct from old.stage then
    if new.stage = 'assigned' then
      perform app.notify(new.id, 'tc', 'Buyer assigned, EMD clock started');
      perform app.notify(new.id, 'admin', 'Buyer assigned');
    elsif new.stage in ('clear_to_close', 'closed_funded') then
      perform app.notify(new.id, 'admin', case new.stage when 'clear_to_close' then 'Clear to close' else 'Closed and funded' end);
      perform app.notify(new.id, 'dispo', case new.stage when 'clear_to_close' then 'Clear to close' else 'Closed and funded' end);
    elsif new.stage = 'dead' and old.contracted_at is not null then
      perform app.notify(new.id, 'dispo', 'Deal is dead');
      perform app.notify(new.id, 'tc', 'Deal is dead');
    end if;
  end if;
  return new;
end $$;
create trigger workflow after insert or update on public.deals for each row execute function app.after_stage();

-- The accepted offer sets the buyer price, so the spread is always right.
create function app.sync_accepted_price() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d uuid := coalesce(new.deal_id, old.deal_id);
begin
  update public.deal_financials set accepted_buyer_price =
    (select offer_amount from public.offers where deal_id = d and status = 'accepted') where deal_id = d;
  if tg_op = 'INSERT' then
    perform app.notify(d, 'admin', 'New offer');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status <> 'accepted' then
    perform app.notify(d, 'admin', 'Offer accepted');
  end if;
  return null;
end $$;
create trigger accepted_price after insert or update or delete on public.offers
  for each row execute function app.sync_accepted_price();

create function app.emd_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.emd_status = 'cleared' then new.emd_received_at := coalesce(new.emd_received_at, now()); end if;
  if new.emd_status is distinct from old.emd_status then
    perform app.notify(new.deal_id, 'admin', 'EMD ' || new.emd_status::text);
    perform app.notify(new.deal_id, 'dispo', 'EMD ' || new.emd_status::text);
  end if;
  return new;
end $$;
create trigger emd before update on public.tc_transactions for each row execute function app.emd_notice();

create function app.mention_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, deal_id, body)
  select p.id, new.deal_id, 'You were mentioned: ' || left(new.body, 140)
  from public.profiles p
  where p.id = any (new.mentions) and p.is_active and p.id is distinct from new.actor_id
    and (p.role = 'admin' or (new.visibility = 'team' and (new.deal_id is null or app.is_contracted(new.deal_id))));
  return null;
end $$;
create trigger mention after insert on public.activities
  for each row when (new.mentions <> '{}') execute function app.mention_notice();

-- Buyers for a deal. A buyer with no market, asset type or price set counts as "any".
create function public.match_buyers(p_deal uuid) returns setof public.buyers
language sql stable security invoker set search_path = '' as $$
  select b.* from public.buyers b join public.deals d on d.id = p_deal
  where (b.asset_classes = '{}' or d.asset_class::text = any (b.asset_classes))
    and (b.target_states = '{}' or upper(d.state) = any (b.target_states))
    and (b.target_counties = '{}' or d.county is null
      or exists (select 1 from unnest(b.target_counties) c where lower(c) = lower(d.county)))
    and (d.target_dispo_price is null or
      (coalesce(b.min_price, 0) <= d.target_dispo_price and coalesce(b.max_price, 'infinity') >= d.target_dispo_price))
  order by b.is_vip desc, coalesce(b.pof_date >= current_date - 30, false) desc,
    (b.target_states <> '{}') desc, b.created_at desc
  limit 100
$$;

-- Adds a batch from a CSV, skipping buyers whose email (or phone, if no email) is already there.
create function public.import_buyers(p_rows jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Send at most 1000 rows at a time'; end if;
  with r as (
    select distinct on (coalesce(lower(x.email), x.phone, gen_random_uuid()::text)) x.*
    from jsonb_to_recordset(p_rows) as x (entity_name text, managing_member text, contact_name text, phone text, email text,
      asset_classes text[], target_states text[], target_counties text[], min_price numeric, max_price numeric,
      tags text[], notes text, source public.buyer_source)
  )
  insert into public.buyers (entity_name, managing_member, contact_name, phone, email, asset_classes, target_states,
    target_counties, min_price, max_price, tags, notes, source)
  select entity_name, managing_member, contact_name, phone, email, coalesce(asset_classes, '{}'), coalesce(target_states, '{}'),
    coalesce(target_counties, '{}'), min_price, max_price, coalesce(tags, '{}'), notes, coalesce(source, 'other')
  from r where coalesce(entity_name, managing_member, contact_name) is not null
    and not exists (select 1 from public.buyers b where
      case when r.email is not null then lower(b.email) = lower(r.email) else r.phone is not null and b.phone = r.phone end);
  get diagnostics n = row_count;
  return n;
end $$;
create index buyers_phone_idx on public.buyers (phone);

-- Run once in the SQL editor to switch on the first admin. Not reachable from the app.
create function app.make_admin(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set role = 'admin', is_active = true where lower(email) = lower(p_email);
  if not found then raise exception 'No login found for %. Add the user under Authentication first.', p_email; end if;
  return p_email || ' is now an admin';
end $$;

revoke execute on all functions in schema app from public;
revoke execute on function public.match_buyers(uuid), public.import_buyers(jsonb) from public, anon;
grant execute on function public.match_buyers(uuid), public.import_buyers(jsonb) to authenticated;
