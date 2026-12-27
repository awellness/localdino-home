-- DESIGN / NOT APPLIED. Review Dino canonical Supabase project only.
-- Depends on Claude's reviewed account crosswalk migration and its
-- businesses(id,account_id) unique constraint. Do not run prior to verified
-- backups, approved mappings, reconciliation, final authorization RPC review.
-- This schema introduces no automatic import and creates no profile rows.
begin;
create table public.local_dino_hub_profiles (
  business_id uuid primary key,
  account_id uuid not null,
  revision bigint not null default 1 check(revision > 0),
  ready boolean not null default false,
  profile jsonb not null default '{}'::jsonb check(jsonb_typeof(profile)='object'),
  product_baselines jsonb not null default '{}'::jsonb check(jsonb_typeof(product_baselines)='object'),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique(business_id,account_id),
  foreign key(business_id,account_id) references public.businesses(id,account_id) on delete restrict
);
create table public.local_dino_hub_logo_refs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  account_id uuid not null,
  label text not null check(length(label) between 1 and 200),
  eligible boolean not null default false,
  -- References are server-side only, populated by approved existing asset linkage.
  review_logo_url text,
  social_media_id text,
  unique(id,business_id,account_id),
  foreign key(business_id,account_id) references public.local_dino_hub_profiles(business_id,account_id) on delete restrict
);
create table public.local_dino_hub_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  account_id uuid not null,
  product text not null check(product in ('review','social')),
  target_id uuid not null,
  source_revision bigint not null check(source_revision>0),
  -- Immutable changed fields + last approved target baseline for field-level CAS.
  changes jsonb not null check(jsonb_typeof(changes)='object'),
  baseline jsonb not null check(jsonb_typeof(baseline)='object'),
  state text not null default 'pending'
    check(state in ('pending','leased','synced','partial','conflict','failed','superseded')),
  attempts integer not null default 0 check(attempts>=0),
  lease_token uuid,
  lease_expires_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(business_id,source_revision,product),
  foreign key(business_id,account_id) references public.local_dino_hub_profiles(business_id,account_id) on delete restrict,
  check(product<>'review' or target_id=business_id)
);
create index hub_sync_pending on public.local_dino_hub_sync_jobs(next_attempt_at) where state in ('pending','failed','leased');
alter table public.local_dino_hub_profiles enable row level security;
alter table public.local_dino_hub_logo_refs enable row level security;
alter table public.local_dino_hub_sync_jobs enable row level security;
revoke all on public.local_dino_hub_profiles,public.local_dino_hub_logo_refs,public.local_dino_hub_sync_jobs from public,anon,authenticated;
grant select,insert,update on public.local_dino_hub_profiles,public.local_dino_hub_logo_refs,public.local_dino_hub_sync_jobs to service_role;
-- No client policies by design. Application access via narrowly-scoped server
-- transactions only. Atomic authorization + revision + outbox RPCs are a
-- separate integration step; do not enable runtime with only these tables.
commit;
