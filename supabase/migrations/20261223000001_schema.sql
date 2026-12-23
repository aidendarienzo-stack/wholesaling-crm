-- Wholesaling CRM: tables, enums, indexes.
-- Postgres row security works on whole rows, not columns. Anything one role must
-- not see therefore lives in its own table (deal_financials, deal_private, tc_escrow).

create schema if not exists app;

create type public.team_role as enum ('admin', 'dispo', 'tc');
create type public.asset_class as enum ('sfr', 'land', 'commercial', 'multifamily');
create type public.exit_strategy as enum ('assignment', 'double_close', 'novation', 'subto', 'seller_finance');
create type public.deal_stage as enum (
  'new_lead', 'contacted', 'underwriting', 'offer_sent', 'under_contract',
  'dispo_prep', 'active_marketing', 'offers_received', 'assigned',
  'emd_title_open', 'due_diligence', 'clear_to_close', 'closed_funded',
  'dead'
);
create type public.dead_reason as enum ('seller_backed_out', 'title_defect', 'buyer_defaulted', 'numbers_didnt_work', 'other');
create type public.lease_type as enum ('nnn', 'gross', 'modified_gross', 'vacant');
create type public.buyer_source as enum ('investorlift_artemis', 'investorlift_god_mode', 'crexi', 'broker', 'direct', 'other');
create type public.financing_type as enum ('cash', 'hard_money', 'private', 'creative');
create type public.offer_status as enum ('submitted', 'countered', 'accepted', 'backup', 'rejected');
create type public.emd_status as enum ('pending', 'wired', 'cleared', 'forfeited');
create type public.closing_type as enum ('mail_away', 'in_person', 'ron');
create type public.checklist_category as enum ('contract', 'emd', 'title_lien', 'payoff_hoa', 'closing_hud');
create type public.activity_type as enum ('call', 'sms', 'email', 'note', 'stage_change', 'handoff');
create type public.activity_visibility as enum ('admin', 'team');
create type public.document_category as enum (
  'psa', 'assignment', 'pof', 'emd_receipt', 'title_commitment', 'lien_search',
  'payoff', 'hud_alta', 'addendum', 'photos'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null,
  phone text,
  role public.team_role,                      -- null until an admin assigns one
  is_active boolean not null default false,   -- no access until switched on
  created_at timestamptz not null default now()
);

create table public.team_settings (
  id boolean primary key default true check (id),   -- exactly one row
  dispo_can_see_contract_price boolean not null default false,
  max_all_in_pct numeric(5,2) not null default 65 check (max_all_in_pct > 0 and max_all_in_pct <= 100),
  updated_at timestamptz not null default now()
);
insert into public.team_settings default values;

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  street_address text not null,
  city text,
  state text,
  zip text,
  county text,
  parcel_apn text,
  asset_class public.asset_class not null default 'sfr',
  exit_strategy public.exit_strategy not null default 'assignment',
  stage public.deal_stage not null default 'new_lead',
  assigned_dispo_id uuid references public.profiles (id) on delete set null,
  assigned_tc_id uuid references public.profiles (id) on delete set null,
  dead_reason public.dead_reason,
  arv_or_value numeric(14,2) check (arv_or_value >= 0),
  rehab_estimate numeric(14,2) check (rehab_estimate >= 0),
  target_dispo_price numeric(14,2) check (target_dispo_price >= 0),
  noi numeric(14,2),
  cap_rate numeric(6,3),
  occupancy_pct numeric(5,2) check (occupancy_pct between 0 and 100),
  lease_type public.lease_type,
  zoning text,
  acreage numeric(12,4) check (acreage >= 0),
  psa_signed_date date,
  inspection_deadline timestamptz,
  emd_due_at timestamptz,
  closing_date date,
  next_follow_up_at timestamptz,
  contracted_at timestamptz,                  -- kept by trigger; decides Dispo/TC visibility
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dead_needs_reason check (stage <> 'dead' or dead_reason is not null)
);
create index deals_stage_idx on public.deals (stage);
create index deals_follow_up_idx on public.deals (next_follow_up_at) where next_follow_up_at is not null;
create index deals_closing_idx on public.deals (closing_date) where closing_date is not null;

-- Seller pricing and spread. Dispo sees this only when the admin toggle is on.
create table public.deal_financials (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  asking_price numeric(14,2) check (asking_price >= 0),
  contract_price numeric(14,2) check (contract_price >= 0),
  accepted_buyer_price numeric(14,2) check (accepted_buyer_price >= 0),
  projected_spread numeric(14,2) generated always as (accepted_buyer_price - contract_price) stored,
  actual_net_fee numeric(14,2),
  updated_at timestamptz not null default now()
);

-- Admin only, always.
create table public.deal_private (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  lead_source text,
  motivation_notes text,
  updated_at timestamptz not null default now()
);

create table public.sellers (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  mailing_address text,
  dnc_flag boolean not null default false,
  preferred_contact_method text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sellers_deal_idx on public.sellers (deal_id);

create table public.buyers (
  id uuid primary key default gen_random_uuid(),
  entity_name text,
  managing_member text,
  contact_name text,
  phone text,
  email text,
  source public.buyer_source not null default 'other',
  asset_classes text[] not null default '{}',
  target_states text[] not null default '{}',
  target_counties text[] not null default '{}',
  min_price numeric(14,2),
  max_price numeric(14,2),
  tags text[] not null default '{}',
  pof_verified boolean not null default false,
  pof_date date,
  pof_file_path text,
  is_vip boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buyer_has_a_name check (coalesce(entity_name, managing_member, contact_name) is not null),
  constraint buyer_price_range check (min_price is null or max_price is null or min_price <= max_price)
);
create index buyers_asset_idx on public.buyers using gin (asset_classes);
create index buyers_states_idx on public.buyers using gin (target_states);
create index buyers_counties_idx on public.buyers using gin (target_counties);
create index buyers_email_idx on public.buyers (lower(email));

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  buyer_id uuid not null references public.buyers (id) on delete restrict,
  offer_amount numeric(14,2) not null check (offer_amount > 0),
  emd_amount numeric(14,2) check (emd_amount >= 0),
  emd_hard_window_hours int not null default 48 check (emd_hard_window_hours > 0),
  closing_days int check (closing_days > 0),
  financing_type public.financing_type not null default 'cash',
  status public.offer_status not null default 'submitted',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index offers_deal_idx on public.offers (deal_id);
create index offers_buyer_idx on public.offers (buyer_id);
create unique index one_accepted_offer_per_deal on public.offers (deal_id) where status = 'accepted';

-- EMD and closing status. Dispo may read this.
create table public.tc_transactions (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  emd_status public.emd_status not null default 'pending',
  emd_received_at timestamptz,
  closing_type public.closing_type,
  updated_at timestamptz not null default now()
);

-- Title company and escrow contact. Admin and TC only.
create table public.tc_escrow (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  title_company text,
  escrow_officer_name text,
  escrow_officer_email text,
  escrow_officer_phone text,
  file_number text,
  updated_at timestamptz not null default now()
);

create table public.tc_checklist_items (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  title text not null,
  category public.checklist_category not null,
  is_completed boolean not null default false,
  due_date date,
  completed_by uuid references public.profiles (id) on delete set null,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checklist_deal_idx on public.tc_checklist_items (deal_id);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid references public.deals (id) on delete cascade,
  buyer_id uuid references public.buyers (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null default auth.uid(),
  type public.activity_type not null default 'note',
  visibility public.activity_visibility not null default 'admin',   -- private unless shared
  body text not null default '',
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint activity_has_subject check (deal_id is not null or buyer_id is not null)
);
create index activities_deal_idx on public.activities (deal_id, created_at desc);
create index activities_buyer_idx on public.activities (buyer_id, created_at desc);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  category public.document_category not null,
  file_name text not null,
  storage_path text not null unique,
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- storage rules read the deal and category from the path, so it must match the row
  constraint path_matches_row check (storage_path like deal_id::text || '/%')
);
create index documents_deal_idx on public.documents (deal_id);
