-- Row security. No matching policy means no access.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Admin has everything except profiles and team_settings, handled below.
    if t not in ('profiles', 'team_settings') then
      execute format($p$create policy admin_all on public.%I for all to authenticated
        using ((select app.my_role()) = 'admin') with check ((select app.my_role()) = 'admin')$p$, t);
    end if;
  end loop;
end $$;

-- profiles: everyone sees the team; people edit only their own name and phone.
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
create policy read_team on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select app.my_role()) is not null);
create policy edit_self on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select app.my_role()) is not null)
  with check (id = (select auth.uid()));

-- team_settings
revoke insert, delete on public.team_settings from authenticated;
create policy read_settings on public.team_settings for select to authenticated
  using ((select app.my_role()) is not null);
create policy admin_settings on public.team_settings for update to authenticated
  using ((select app.my_role()) = 'admin') with check ((select app.my_role()) = 'admin');

-- deals and sellers: Dispo and TC read contracted deals only.
create policy team_read on public.deals for select to authenticated
  using ((select app.my_role()) in ('dispo', 'tc') and contracted_at is not null);
create policy team_read on public.sellers for select to authenticated
  using ((select app.my_role()) in ('dispo', 'tc') and app.is_contracted(deal_id));

create policy tc_read on public.deal_financials for select to authenticated
  using ((select app.my_role()) = 'tc' and app.is_contracted(deal_id));
create policy dispo_read_if_allowed on public.deal_financials for select to authenticated
  using ((select app.my_role()) = 'dispo' and (select app.dispo_sees_price()) and app.is_contracted(deal_id));

-- deal_private: admin_all only.

-- buyers: Dispo adds and edits. TC sees only the buyer on an accepted offer.
create policy dispo_read on public.buyers for select to authenticated using ((select app.my_role()) = 'dispo');
create policy dispo_add on public.buyers for insert to authenticated with check ((select app.my_role()) = 'dispo');
create policy dispo_edit on public.buyers for update to authenticated
  using ((select app.my_role()) = 'dispo') with check ((select app.my_role()) = 'dispo');
create policy tc_read_assigned on public.buyers for select to authenticated
  using ((select app.my_role()) = 'tc' and app.is_assigned_buyer(id));

create policy dispo_read on public.offers for select to authenticated
  using ((select app.my_role()) = 'dispo' and app.is_contracted(deal_id));
create policy dispo_add on public.offers for insert to authenticated
  with check ((select app.my_role()) = 'dispo' and app.is_contracted(deal_id));
create policy dispo_edit on public.offers for update to authenticated
  using ((select app.my_role()) = 'dispo' and app.is_contracted(deal_id))
  with check ((select app.my_role()) = 'dispo' and app.is_contracted(deal_id));
create policy tc_read_accepted on public.offers for select to authenticated
  using ((select app.my_role()) = 'tc' and status = 'accepted' and app.is_contracted(deal_id));

-- TC workspace
do $$
declare t text;
begin
  foreach t in array array['tc_transactions', 'tc_escrow', 'tc_checklist_items'] loop
    execute format($p$create policy tc_read on public.%I for select to authenticated
      using ((select app.my_role()) = 'tc' and app.is_contracted(deal_id))$p$, t);
    execute format($p$create policy tc_add on public.%I for insert to authenticated
      with check ((select app.my_role()) = 'tc' and app.is_contracted(deal_id))$p$, t);
    execute format($p$create policy tc_edit on public.%I for update to authenticated
      using ((select app.my_role()) = 'tc' and app.is_contracted(deal_id))
      with check ((select app.my_role()) = 'tc' and app.is_contracted(deal_id))$p$, t);
  end loop;
end $$;
create policy dispo_read_status on public.tc_transactions for select to authenticated
  using ((select app.my_role()) = 'dispo' and app.is_contracted(deal_id));

-- activities: Dispo and TC see shared entries only, and cannot edit history.
create policy team_read on public.activities for select to authenticated using (
  visibility = 'team' and (
    ((select app.my_role()) in ('dispo', 'tc') and deal_id is not null and app.is_contracted(deal_id))
    or ((select app.my_role()) = 'dispo' and deal_id is null)));
create policy team_add on public.activities for insert to authenticated with check (
  visibility = 'team' and actor_id = (select auth.uid())
  and type in ('call', 'sms', 'email', 'note')
  and (((select app.my_role()) in ('dispo', 'tc') and deal_id is not null and app.is_contracted(deal_id))
    or ((select app.my_role()) = 'dispo' and deal_id is null)));

-- documents
create policy team_read on public.documents for select to authenticated
  using (app.can_read_document(deal_id::text, category::text));
create policy team_upload on public.documents for insert to authenticated
  with check (uploaded_by = (select auth.uid())
    and app.can_upload_document(deal_id::text, category::text)
    and storage_path like deal_id::text || '/' || category::text || '/%');
