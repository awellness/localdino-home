-- Additive hub setup RPCs. Does not rename tables or identifiers.
-- Does not update or delete existing business, profile, or mapping rows.
-- Apply only after review. This file does not seed or rewrite Jersey Weight Loss Clinic.
--
-- Marker:
--   local_dino_hub_profiles.updated_by is uuid and is required by existing sync workers,
--   so it cannot store a text marker. This migration adds nullable setup_source.
--   Adopted profile rows are marked setup_source = 'adopt_existing_business'.
--   Adopted account/business links use the existing source column with the same value.
--
-- Rollback SQL (run only to undo this migration; deletes marked rows only):
--   begin;
--   delete from public.local_dino_hub_sync_jobs
--     where business_id in (
--       select business_id from public.local_dino_hub_profiles
--       where setup_source = 'adopt_existing_business'
--     );
--   delete from public.local_dino_hub_logo_refs
--     where business_id in (
--       select business_id from public.local_dino_hub_profiles
--       where setup_source = 'adopt_existing_business'
--     );
--   delete from public.local_dino_account_business
--     where source = 'adopt_existing_business';
--   delete from public.local_dino_hub_profiles
--     where setup_source = 'adopt_existing_business';
--   drop function if exists public.ld_hub_adopt_existing_business(uuid, uuid);
--   drop function if exists public.ld_hub_setup_state(uuid);
--   alter table public.local_dino_hub_profiles drop column if exists setup_source;
--   commit;

begin;

alter table public.local_dino_hub_profiles
  add column if not exists setup_source text;

create function public.ld_hub_setup_state(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_ent jsonb;
  v_social_plan boolean := false;
  v_row record;
  v_state text;
  v_social_missing boolean := false;
begin
  if p_user is null then
    return jsonb_build_object('state','business_not_created','businessId',null,'businessName',null,'accountId',null,'role',null,'social_mapping_missing',false);
  end if;

  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = p_user and u.email_confirmed_at is not null;

  if v_email is not null then
    v_ent := public.localdino_resolve_entitlements(p_user, v_email, null);
    v_social_plan := v_ent->>'verified' = 'true' and coalesce((v_ent->'modules'->>'social')::boolean, false);
  end if;

  -- Prefer an owned business that still needs a shared profile, then a member
  -- business that needs owner setup, then any ready business.
  select g.business_id, g.account_id, g.business_name, g.access_role,
         p.business_id is not null as has_profile,
         coalesce(p.ready, false) as ready,
         exists(
           select 1 from public.local_dino_account_business m
           where m.review_business_id = g.business_id
             and m.review_account_id = g.account_id
             and m.social_business_id is not null
             and m.status = 'applied'
         ) as social_linked
    into v_row
  from public.ld_hub_grants(p_user) g
  left join public.local_dino_hub_profiles p
    on p.business_id = g.business_id and p.account_id = g.account_id
  order by
    case
      when g.access_role = 'owner' and (p.business_id is null or not coalesce(p.ready, false)) then 1
      when g.access_role <> 'owner' and (p.business_id is null or not coalesce(p.ready, false)) then 2
      else 3
    end,
    g.business_name,
    g.business_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'state','business_not_created',
      'businessId',null,
      'businessName',null,
      'accountId',null,
      'role',null,
      'social_mapping_missing',false
    );
  end if;

  if v_row.has_profile and v_row.ready then
    v_state := 'complete';
  elsif v_row.access_role = 'owner' then
    v_state := 'profile_missing';
  else
    v_state := 'owner_approval_required';
  end if;

  v_social_missing := v_social_plan and not v_row.social_linked;

  return jsonb_build_object(
    'state', v_state,
    'businessId', v_row.business_id,
    'businessName', v_row.business_name,
    'accountId', v_row.account_id,
    'role', v_row.access_role,
    'social_mapping_missing', v_social_missing
  );
end
$$;

create function public.ld_hub_adopt_existing_business(p_user uuid, p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_ent jsonb;
  v_business public.businesses%rowtype;
  v_color text;
  v_services jsonb;
  v_service_names jsonb;
  v_details jsonb;
  v_profile jsonb;
  v_baseline jsonb;
  v_inserted integer := 0;
  v_link_inserted integer := 0;
begin
  if p_user is null or p_business is null then
    return jsonb_build_object('error','invalid');
  end if;

  select * into v_business
  from public.businesses b
  where b.id = p_business
  for update;
  if not found or v_business.account_id is null then
    return jsonb_build_object('error','not_found');
  end if;

  -- Owner only. Managers, staff, and members cannot adopt.
  perform 1
  from public.account_members m
  where m.user_id = p_user
    and m.account_id = v_business.account_id
    and m.role = 'owner'
    and (m.business_id = p_business or m.business_id is null)
  for share;
  if not found then
    return jsonb_build_object('error','forbidden');
  end if;

  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then
    return jsonb_build_object('error','forbidden');
  end if;

  v_ent := public.localdino_resolve_entitlements(p_user, v_email, v_business.account_id);
  if v_ent->>'verified' is distinct from 'true'
     or coalesce(v_ent->>'plan','none') not in ('review_basic','review_pro','social','complete','review_social','agency') then
    return jsonb_build_object('error','plan_required');
  end if;

  -- Never overwrite an existing profile, including Jersey Weight Loss Clinic.
  if exists (
    select 1 from public.local_dino_hub_profiles p
    where p.business_id = p_business
  ) then
    if not exists (
      select 1 from public.local_dino_account_business m
      where m.review_business_id = p_business
    ) then
      insert into public.local_dino_account_business(
        review_account_id, review_business_id, social_business_id,
        login_user_id, status, source, approved_by, approved_at
      ) values (
        v_business.account_id, p_business, null,
        p_user, 'applied', 'adopt_existing_business', 'adopt_existing_business', now()
      )
      on conflict (login_user_id, review_business_id, social_business_id) do nothing;
      get diagnostics v_link_inserted = row_count;
    end if;
    return public.ld_hub_setup_state(p_user) || jsonb_build_object('adopted', false, 'linkInserted', v_link_inserted > 0);
  end if;

  v_color := coalesce(nullif(trim(v_business.brand_color), ''), '#059669');
  if v_color !~ '^#[0-9a-fA-F]{6}$' then
    v_color := '#059669';
  end if;

  v_details := coalesce(v_business.service_descriptions, '{}'::jsonb);
  if jsonb_typeof(v_details) is distinct from 'object' then
    v_details := '{}'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', gen_random_uuid(),
           'name', trim(s.name),
           'description', coalesce(v_details->>trim(s.name), '')
         ) order by s.ord), '[]'::jsonb),
         coalesce(jsonb_agg(to_jsonb(trim(s.name)) order by s.ord), '[]'::jsonb)
    into v_services, v_service_names
  from unnest(coalesce(v_business.services, '{}'::text[])) with ordinality as s(name, ord)
  where coalesce(trim(s.name), '') <> '';

  -- Mirror localdino_create_first_business profile + review baseline shape.
  v_profile := jsonb_build_object(
    'name', trim(v_business.name),
    'industry', coalesce(nullif(trim(v_business.industry), ''), 'other'),
    'website', '',
    'phone', '',
    'contact_email', '',
    'location', coalesce(v_business.city, ''),
    'description', '',
    'brand_color', v_color,
    'brand_voice', '',
    'audience', '',
    'differentiators', '',
    'services', v_services,
    'logoAssetId', null
  );
  v_baseline := jsonb_build_object(
    'name', trim(v_business.name),
    'industry', coalesce(nullif(trim(v_business.industry), ''), 'other'),
    'city', coalesce(v_business.city, ''),
    'brand_color', v_color,
    'services', v_service_names,
    'service_descriptions', v_details,
    'logo_url', coalesce(v_business.logo_url, '')
  );

  insert into public.local_dino_hub_profiles(
    business_id, account_id, ready, profile, product_baselines, updated_by, setup_source
  ) values (
    p_business, v_business.account_id, true, v_profile,
    jsonb_build_object('review', v_baseline), p_user, 'adopt_existing_business'
  )
  on conflict (business_id) do nothing;
  get diagnostics v_inserted = row_count;

  if not exists (
    select 1 from public.local_dino_account_business m
    where m.review_business_id = p_business
  ) then
    insert into public.local_dino_account_business(
      review_account_id, review_business_id, social_business_id,
      login_user_id, status, source, approved_by, approved_at
    ) values (
      v_business.account_id, p_business, null,
      p_user, 'applied', 'adopt_existing_business', 'adopt_existing_business', now()
    )
    on conflict (login_user_id, review_business_id, social_business_id) do nothing;
    get diagnostics v_link_inserted = row_count;
  end if;

  return public.ld_hub_setup_state(p_user) || jsonb_build_object(
    'adopted', v_inserted > 0,
    'linkInserted', v_link_inserted > 0
  );
end
$$;

revoke all on function public.ld_hub_setup_state(uuid), public.ld_hub_adopt_existing_business(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ld_hub_setup_state(uuid), public.ld_hub_adopt_existing_business(uuid, uuid) to service_role;

commit;
