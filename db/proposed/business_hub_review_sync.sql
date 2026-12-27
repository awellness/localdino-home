-- Atomic Review Dino outbox consumer; run only as service_role.
-- No schedule, no profile activation, no native update as part of migration.
begin;
create function public.ld_hub_sync_review(p_job uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 j public.local_dino_hub_sync_jobs%rowtype;
 p public.local_dino_hub_profiles%rowtype;
 b public.businesses%rowtype;
 v_current jsonb;
 v_patch jsonb:='{}';
 v_canonical_only jsonb:='[]';
 v_conflicts jsonb:='[]';
 v_key text;
 v_value jsonb;
 v_desc jsonb;
 v_names jsonb;
 v_logo text;
begin
 -- Lock in the same order as profile commit (business, membership, profile, job).
 select * into j from public.local_dino_hub_sync_jobs where id=p_job and product='review';
 if not found then return jsonb_build_object('state','not_found'); end if;
 if j.state='synced' then return jsonb_build_object('state','synced','replay',true); end if;
 select * into b from public.businesses where id=j.business_id and account_id=j.account_id and id=j.target_id for update;
 if not found then return jsonb_build_object('state','not_found'); end if;
 select * into p from public.local_dino_hub_profiles where business_id=j.business_id and account_id=j.account_id;
 if not found or not p.ready then return jsonb_build_object('state','not_ready'); end if;
 perform 1 from public.account_members m where m.user_id=p.updated_by and m.account_id=p.account_id and m.role in ('owner','manager') and (m.business_id=p.business_id or m.business_id is null) for share;
 if not found then return jsonb_build_object('state','forbidden'); end if;
 -- With the business locked, commit cannot advance this profile while we work.
 select * into p from public.local_dino_hub_profiles where business_id=j.business_id and account_id=j.account_id for update;
 select * into j from public.local_dino_hub_sync_jobs where id=p_job and product='review' for update;
 if j.state='synced' then return jsonb_build_object('state','synced','replay',true); end if;
 if not p.ready or p.revision<>j.source_revision or j.target_id<>p.business_id then return jsonb_build_object('state','not_current'); end if;
 if j.state not in ('pending','failed') or j.next_attempt_at>now() or j.attempts>=5 then return jsonb_build_object('state',j.state,'claimed',false); end if;
 v_current:=jsonb_build_object('name',b.name,'industry',b.industry,'brand_color',b.brand_color,'services',b.services,'service_descriptions',b.service_descriptions,'logo_url',b.logo_url);
 for v_key,v_value in select key,value from jsonb_each(j.changes) loop
   if v_key in ('name','industry','brand_color') then
     if jsonb_typeof(v_value)<>'string' then return jsonb_build_object('state','invalid'); end if;
     v_patch:=v_patch||jsonb_build_object(v_key,v_value);
   elsif v_key='services' then
     if jsonb_typeof(v_value)<>'array' or jsonb_typeof(v_current->'service_descriptions') is distinct from 'object' then
       v_conflicts:=v_conflicts||jsonb_build_array('services'); continue;
     end if;
     if exists(select 1 from jsonb_each(v_current->'service_descriptions') e where jsonb_typeof(e.value)<>'string') or
        exists(select 1 from jsonb_array_elements(v_value) e where jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'description') is distinct from 'string') then
       v_conflicts:=v_conflicts||jsonb_build_array('services'); continue;
     end if;
     select coalesce(jsonb_agg(e->>'name' order by ord),'[]'::jsonb),coalesce(jsonb_object_agg(e->>'name',e->>'description'),'{}'::jsonb)
     into v_names,v_desc from jsonb_array_elements(v_value) with ordinality as items(e,ord);
     v_patch:=v_patch||jsonb_build_object('services',v_names,'service_descriptions',(v_current->'service_descriptions')||v_desc);
   elsif v_key='logoAssetId' then
     -- Explicit logo clearing and unverified cross-store refs require human review.
     select l.review_logo_url into v_logo from public.local_dino_hub_logo_refs l
       where l.id::text=(v_value#>>'{}') and l.business_id=j.business_id and l.account_id=j.account_id and l.eligible for share;
     if not found or coalesce(v_logo,'')='' then v_conflicts:=v_conflicts||jsonb_build_array('logoAssetId');
     else v_patch:=v_patch||jsonb_build_object('logo_url',v_logo); end if;
   else
     -- Review does not currently have native columns for these shared fields.
     v_canonical_only:=v_canonical_only||jsonb_build_array(v_key);
   end if;
 end loop;
 -- Compare each intended native field, never overwrite a concurrent manual edit.
 for v_key,v_value in select key,value from jsonb_each(v_patch) loop
   if (v_current->v_key) is distinct from v_value and
      (not (j.baseline ? v_key) or (v_current->v_key) is distinct from (j.baseline->v_key)) then
     v_conflicts:=v_conflicts||jsonb_build_array(v_key);
   end if;
 end loop;
 if jsonb_array_length(v_conflicts)>0 then
   update public.local_dino_hub_sync_jobs set state='conflict',attempts=attempts+1,result=jsonb_build_object('fields',v_conflicts) where id=j.id;
   return jsonb_build_object('state','conflict','fields',v_conflicts);
 end if;
 if exists(select 1 from jsonb_each(v_patch) e where (v_current->e.key) is distinct from e.value) then
   update public.businesses set
    name=case when v_patch?'name' then v_patch->>'name' else name end,
    industry=case when v_patch?'industry' then v_patch->>'industry' else industry end,
    brand_color=case when v_patch?'brand_color' then v_patch->>'brand_color' else brand_color end,
    logo_url=case when v_patch?'logo_url' then v_patch->>'logo_url' else logo_url end,
    services=case when v_patch?'services' then array(select jsonb_array_elements_text(v_patch->'services')) else services end,
    service_descriptions=case when v_patch?'service_descriptions' then v_patch->'service_descriptions' else service_descriptions end,
    updated_at=now()
   where id=b.id and account_id=b.account_id;
 end if;
 -- Advance only fields this transaction actually verified; preserve other baselines.
 update public.local_dino_hub_profiles set product_baselines=jsonb_set(product_baselines,'{review}',(product_baselines->'review')||v_patch)
   where business_id=p.business_id and account_id=p.account_id;
 update public.local_dino_hub_sync_jobs set state='synced',attempts=attempts+1,result=jsonb_build_object('canonical_only',v_canonical_only),lease_token=null,lease_expires_at=null where id=j.id;
 return jsonb_build_object('state','synced','canonical_only',v_canonical_only);
end
$$;
revoke all on function public.ld_hub_sync_review(uuid) from public,anon,authenticated;
grant execute on function public.ld_hub_sync_review(uuid) to service_role;
commit;
