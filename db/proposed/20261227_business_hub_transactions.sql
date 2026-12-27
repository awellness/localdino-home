-- PROPOSED, NOT APPLIED. Depends on Claude's applied canonical crosswalk
-- and 20261227_business_hub_storage.sql. Service role only.
-- Initial scope: active account_members with canonical user_id; no email,
-- legacy agency subscription or global admin fallback. Explicit audited
-- superadmin access remains a subsequent identity integration.
begin;
create function public.ld_hub_grants(p_user uuid)
returns table(business_id uuid, account_id uuid, business_name text, access_role text)
language sql stable security invoker set search_path = ''
as $$
  select distinct on (b.id) b.id,b.account_id,b.name,m.role
  from public.businesses b
  join public.account_members m on m.account_id=b.account_id
  where m.user_id=p_user and m.role in ('owner','manager','staff','member')
    and (m.business_id=b.id or (m.business_id is null and m.role in ('owner','manager')))
  order by b.id,case m.role when 'owner' then 1 when 'manager' then 2 when 'staff' then 3 else 4 end,m.id
$$;

create function public.ld_hub_list(p_user uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
select coalesce(jsonb_agg(jsonb_build_object(
    'businessId',g.business_id,'accountId',g.account_id,'name',g.business_name,'role',g.access_role,
    'socialLinked',exists(select 1 from public.local_dino_account_business m
       where m.review_business_id=g.business_id and m.review_account_id=g.account_id and m.social_business_id is not null and m.status='applied'),
    'profileReady',coalesce(p.ready,false)
  ) order by g.business_name,g.business_id),'[]'::jsonb)
from public.ld_hub_grants(p_user) g
left join public.local_dino_hub_profiles p on p.business_id=g.business_id and p.account_id=g.account_id
$$;

create function public.ld_hub_read(p_user uuid,p_business uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
select jsonb_build_object(
 'grant',jsonb_build_object('businessId',g.business_id,'accountId',g.account_id,'name',g.business_name,'role',g.access_role),
 'row',case when p.business_id is null then null else jsonb_build_object(
   'businessId',p.business_id,'accountId',p.account_id,'revision',p.revision::text,'ready',p.ready,'profile',p.profile,
   'sync',jsonb_build_object(
     'review',coalesce((select case state when 'leased' then 'pending' when 'superseded' then 'pending' else state end from public.local_dino_hub_sync_jobs j where j.business_id=p.business_id and j.account_id=p.account_id and j.product='review' order by j.source_revision desc limit 1),'not_required'),
     'social',case when not exists(select 1 from public.local_dino_account_business m where m.review_business_id=p.business_id and m.review_account_id=p.account_id and m.social_business_id is not null and m.status='applied') then 'not_connected'
       else coalesce((select case state when 'leased' then 'pending' when 'superseded' then 'pending' else state end from public.local_dino_hub_sync_jobs j where j.business_id=p.business_id and j.account_id=p.account_id and j.product='social' order by j.source_revision desc limit 1),'not_required') end
   ),'connections','[]'::jsonb
 ) end,
 'assets',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'businessId',l.business_id,'label',l.label,'eligible',l.eligible) order by l.label,l.id)
  from public.local_dino_hub_logo_refs l where l.business_id=g.business_id and l.account_id=g.account_id and l.eligible),'[]'::jsonb)
)
from public.ld_hub_grants(p_user) g
left join public.local_dino_hub_profiles p on p.business_id=g.business_id and p.account_id=g.account_id
where g.business_id=p_business
$$;

create function public.ld_hub_commit(p_user uuid,p_business uuid,p_account uuid,p_revision text,p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
 v_profile public.local_dino_hub_profiles%rowtype;
 v_revision bigint;
 v_social uuid;
 v_asset text;
begin
 -- Lock the current business and matching edit membership. Revocations and account moves serialize with this write.
 perform 1 from public.businesses b
 where b.id=p_business and b.account_id=p_account for share;
 if not found then return jsonb_build_object('error','not_found'); end if;
 perform 1 from public.account_members m
 where m.user_id=p_user and m.account_id=p_account and m.role in ('owner','manager')
   and (m.business_id=p_business or m.business_id is null) for share;
 if not found then return jsonb_build_object('error','forbidden'); end if;
 select * into v_profile from public.local_dino_hub_profiles
 where business_id=p_business and account_id=p_account for update;
 if not found or not v_profile.ready then return jsonb_build_object('error','not_ready'); end if;
 if v_profile.revision::text is distinct from p_revision then return jsonb_build_object('error','conflict'); end if;
 -- Trusted server has validated full values/service IDs. Defense-in-depth field allowlist.
 if p_changes is null or jsonb_typeof(p_changes) is distinct from 'object' or p_changes='{}'::jsonb
   or exists(select 1 from jsonb_object_keys(p_changes) as fields(k) where k not in ('name','industry','website','phone','contact_email','location','description','brand_color','brand_voice','audience','differentiators','services','logoAssetId'))
 then return jsonb_build_object('error','invalid'); end if;
 if p_changes ? 'logoAssetId' and p_changes->'logoAssetId' <> 'null'::jsonb then
   v_asset:=p_changes->>'logoAssetId';
   perform 1 from public.local_dino_hub_logo_refs l where l.id::text=v_asset and l.business_id=p_business and l.account_id=p_account and l.eligible for share;
   if not found then return jsonb_build_object('error','forbidden'); end if;
 end if;
 -- Pilot: don't permit later writes to overtake incomplete outbox work. Resolve the earlier revision first.
 if exists(select 1 from public.local_dino_hub_sync_jobs j where j.business_id=p_business and j.account_id=p_account and j.state in ('pending','leased','failed','conflict','partial'))
 then return jsonb_build_object('error','sync_pending'); end if;
 select social_business_id into v_social from public.local_dino_account_business
 where review_business_id=p_business and review_account_id=p_account and status='applied' and social_business_id is not null for share;
 -- Require explicit owner-approved source baselines. Never infer an empty target.
 if jsonb_typeof(v_profile.product_baselines->'review') is distinct from 'object' or
   (v_social is not null and jsonb_typeof(v_profile.product_baselines->'social') is distinct from 'object')
 then return jsonb_build_object('error','not_ready'); end if;
 update public.local_dino_hub_profiles p set profile=p.profile||p_changes,revision=p.revision+1,updated_by=p_user,updated_at=now()
 where p.business_id=p_business and p.account_id=p_account returning p.revision into v_revision;
 insert into public.local_dino_hub_sync_jobs(business_id,account_id,product,target_id,source_revision,changes,baseline)
 values(p_business,p_account,'review',p_business,v_revision,p_changes,v_profile.product_baselines->'review');
 if v_social is not null then
   insert into public.local_dino_hub_sync_jobs(business_id,account_id,product,target_id,source_revision,changes,baseline)
   values(p_business,p_account,'social',v_social,v_revision,p_changes,v_profile.product_baselines->'social');
 end if;
 return public.ld_hub_read(p_user,p_business);
end
$$;
-- Explicitly revoke automatic PostgREST access to these service-role-only functions.
revoke all on function public.ld_hub_grants(uuid), public.ld_hub_list(uuid), public.ld_hub_read(uuid,uuid), public.ld_hub_commit(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ld_hub_grants(uuid), public.ld_hub_list(uuid), public.ld_hub_read(uuid,uuid), public.ld_hub_commit(uuid,uuid,uuid,text,jsonb) to service_role;
commit;
