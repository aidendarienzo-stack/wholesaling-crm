-- Private file buckets.
--   deal-files:  {deal_id}/{category}/{file}
--   buyer-files: {buyer_id}/{file}
insert into storage.buckets (id, name, public) values
  ('deal-files', 'deal-files', false), ('buyer-files', 'buyer-files', false)
on conflict (id) do nothing;

create policy crm_deal_files_read on storage.objects for select to authenticated using (
  bucket_id = 'deal-files'
  and app.can_read_document((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy crm_deal_files_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'deal-files'
  and app.can_upload_document((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy crm_deal_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'deal-files' and (select app.my_role()) = 'admin');

create policy crm_buyer_files_read on storage.objects for select to authenticated using (
  bucket_id = 'buyer-files' and (select app.my_role()) in ('admin', 'dispo'));
create policy crm_buyer_files_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'buyer-files' and (select app.my_role()) in ('admin', 'dispo'));
create policy crm_buyer_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'buyer-files' and (select app.my_role()) = 'admin');

-- Live sync. Row security also applies to what each person receives.
-- Do NOT set "replica identity full" on these tables: delete events skip row
-- security, and with the default setting they carry only the row id.
-- buyers is left out on purpose so a 100k-row import does not flood every screen.
alter publication supabase_realtime add table
  public.deals, public.deal_financials, public.deal_private, public.sellers, public.offers,
  public.tc_transactions, public.tc_escrow, public.tc_checklist_items,
  public.activities, public.documents, public.team_settings;
