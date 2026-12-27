-- Canonical Review database. Durable Social lease and finalization.
-- Only trusted service role may claim/verify/finish; no user-facing execution.
begin;
create function public.ld_hub_verify_social_lease(p_job uuid,p_lease uuid)
returns boolean language sql stable security invoker set search_path='' as $$
select exists(
 select 1 from public.local_dino_hub_sync_jobs j
 join public.local_dino_hub_profiles p on p.business_id=j.business_id and p.account_id=j.account_id
 join public.local_dino_account_business m on m.review_business_id=j.business_id and m.review_account_id=j.account_id and m.social_business_id=j.target_id and m.status='applied'
 join public.businesses b on b.id=j.business_id and b.account_id=j.account_id
 where j.id=p_job and j.product='social' and j.state='leased' and j.lease_token=p_lease and j.lease_expires_at>now()
 and p.ready and p.revision=j.source_revision
 and exists(select 1 from public.account_members a where a.account_id=p.account_id and a.user_id=p.updated_by and a.role in ('owner','manager') and (a.business_id=p.business_id or a.business_id is null))
)
$$;
create function public.ld_hub_claim_social()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 j public.local_dino_hub_sync_jobs%rowtype;
 p public.local_dino_hub_profiles%rowtype;
 patch jsonb:='{}';
 expected jsonb:='{}';
 canonical_only jsonb:='[]';
 bad jsonb:='[]';
 k text; target_key text; v jsonb; d jsonb; n jsonb;
 token uuid;
begin
 select q.* into j from public.local_dino_hub_sync_jobs q
 join public.local_dino_hub_profiles h on h.business_id=q.business_id and h.account_id=q.account_id
 where q.product='social' and h.ready and h.revision=q.source_revision and
 ((q.state in ('pending','failed') and q.next_attempt_at<=now()) or (q.state='leased' and q.lease_expires_at<=now()))
 and (q.attempts<5 or (q.state='leased' and q.lease_expires_at<=now()))
 order by q.created_at,q.id limit 1;
 if not found then return jsonb_build_object('state','idle'); end if;
 -- Lock consistently with the canonical commit/Review consumer.
 perform 1 from public.businesses b where b.id=j.business_id and b.account_id=j.account_id for share;
 if not found then return jsonb_build_object('state','not_found');end if;
 select * into p from public.local_dino_hub_profiles where business_id=j.business_id and account_id=j.account_id;
 if not found then return jsonb_build_object('state','not_found');end if;
 perform 1 from public.account_members a where a.account_id=p.account_id and a.user_id=p.updated_by and a.role in ('owner','manager') and (a.business_id=p.business_id or a.business_id is null) for share;
 if not found then return jsonb_build_object('state','forbidden');end if;
 select * into p from public.local_dino_hub_profiles where business_id=j.business_id and account_id=j.account_id for update;
 select * into j from public.local_dino_hub_sync_jobs where id=j.id for update;
 if not p.ready or p.revision<>j.source_revision or not ((j.state in ('pending','failed') and j.next_attempt_at<=now()) or (j.state='leased' and j.lease_expires_at<=now())) then return jsonb_build_object('state','idle');end if;
 if j.attempts>=5 then
   update public.local_dino_hub_sync_jobs set state='failed',result='{"reason":"retry_limit"}',lease_token=null,lease_expires_at=null where id=j.id;
   return jsonb_build_object('state','failed');
 end if;
 perform 1 from public.local_dino_account_business m where m.review_business_id=j.business_id and m.review_account_id=j.account_id and m.social_business_id=j.target_id and m.status='applied' for share;
 if not found then
   update public.local_dino_hub_sync_jobs set state='conflict',result='{"reason":"mapping_not_active"}',lease_token=null,lease_expires_at=null where id=j.id;
   return jsonb_build_object('state','conflict');
 end if;
 for k,v in select key,value from jsonb_each(j.changes) loop
   target_key:=case k when 'name' then 'business_name' when 'phone' then 'business_phone' when 'description' then 'business_description'
       when 'industry' then k when 'website' then k when 'contact_email' then k when 'location' then k when 'brand_voice' then k when 'audience' then k when 'differentiators' then k else null end;
   if target_key is not null then
      if jsonb_typeof(v) is distinct from 'string' then bad:=bad||jsonb_build_array(k);else patch:=patch||jsonb_build_object(target_key,v);end if;
   elsif k='services' then
      if jsonb_typeof(v) is distinct from 'array' or jsonb_typeof(j.baseline->'service_details') is distinct from 'object' then bad:=bad||jsonb_build_array(k);continue;end if;
      if exists(select 1 from jsonb_each(j.baseline->'service_details') e where jsonb_typeof(e.value)<>'string') or
         exists(select 1 from jsonb_array_elements(v) e where jsonb_typeof(e->'name') is distinct from 'string' or jsonb_typeof(e->'description') is distinct from 'string') then bad:=bad||jsonb_build_array(k);continue;end if;
      select coalesce(jsonb_agg(e->>'name' order by ord),'[]'::jsonb),coalesce(jsonb_object_agg(e->>'name',e->>'description'),'{}'::jsonb)
      into n,d from jsonb_array_elements(v) with ordinality as items(e,ord);
      patch:=patch||jsonb_build_object('services',n,'service_details',(j.baseline->'service_details')||d);
   elsif k='logoAssetId' then
      -- No unverified cross-storage logo replacement or deletion.
      bad:=bad||jsonb_build_array(k);
   else canonical_only:=canonical_only||jsonb_build_array(k);end if;
 end loop;
 for k,v in select key,value from jsonb_each(patch) loop
   if not j.baseline?k then bad:=bad||jsonb_build_array(k);
   else expected:=expected||jsonb_build_object(k,j.baseline->k);end if;
 end loop;
 if jsonb_array_length(bad)>0 then
   update public.local_dino_hub_sync_jobs set state='conflict',result=jsonb_build_object('fields',bad),lease_token=null,lease_expires_at=null where id=j.id;
   return jsonb_build_object('state','conflict');
 end if;
 token:=gen_random_uuid();
 update public.local_dino_hub_sync_jobs set state='leased',attempts=attempts+1,lease_token=token,lease_expires_at=now()+interval '2 minutes',
 result=jsonb_build_object('patch',patch,'expected',expected,'canonical_only',canonical_only) where id=j.id;
 return jsonb_build_object('state','claimed','jobId',j.id,'lease',token,'targetId',j.target_id,'expected',expected,'patch',patch);
end
$$;
create function public.ld_hub_finish_social(p_job uuid,p_lease uuid,p_state text,p_applied jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.local_dino_hub_sync_jobs%rowtype; p public.local_dino_hub_profiles%rowtype;
begin
 if p_state is null or p_state not in ('synced','conflict','failed') then return jsonb_build_object('state','invalid');end if;
 select * into j from public.local_dino_hub_sync_jobs where id=p_job and product='social';
 if not found then return jsonb_build_object('state','not_found');end if;
 perform 1 from public.businesses b where b.id=j.business_id and b.account_id=j.account_id for share;
 if not found then return jsonb_build_object('state','not_found');end if;
 select * into p from public.local_dino_hub_profiles where business_id=j.business_id and account_id=j.account_id for update;
 select * into j from public.local_dino_hub_sync_jobs where id=p_job for update;
 if not public.ld_hub_verify_social_lease(p_job,p_lease) then return jsonb_build_object('state','lease_invalid');end if;
 if p_state='synced' then
   if p_applied is distinct from (j.result->'patch') then return jsonb_build_object('state','invalid_receipt');end if;
   update public.local_dino_hub_profiles set product_baselines=jsonb_set(product_baselines,'{social}',(product_baselines->'social')||p_applied) where business_id=p.business_id and account_id=p.account_id;
 end if;
 update public.local_dino_hub_sync_jobs set state=p_state,lease_token=null,lease_expires_at=null,
 next_attempt_at=now()+make_interval(secs=>least(300,15*attempts)),
 result=case when p_state='synced' then jsonb_build_object('canonical_only',j.result->'canonical_only') else jsonb_build_object('reason',p_state) end
 where id=p_job;
 return jsonb_build_object('state',p_state);
end
$$;
create function public.ld_hub_next_review()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j uuid;
begin
 select q.id into j from public.local_dino_hub_sync_jobs q join public.local_dino_hub_profiles h on h.business_id=q.business_id and h.account_id=q.account_id
 where q.product='review' and q.state in ('pending','failed') and q.next_attempt_at<=now() and q.attempts<5 and h.ready and h.revision=q.source_revision
 order by q.created_at,q.id limit 1;
 if not found then return jsonb_build_object('state','idle');end if;
 return public.ld_hub_sync_review(j);
end
$$;
revoke all on function public.ld_hub_claim_social(),public.ld_hub_verify_social_lease(uuid,uuid),public.ld_hub_finish_social(uuid,uuid,text,jsonb),public.ld_hub_next_review() from public,anon,authenticated;
grant execute on function public.ld_hub_claim_social(),public.ld_hub_verify_social_lease(uuid,uuid),public.ld_hub_finish_social(uuid,uuid,text,jsonb),public.ld_hub_next_review() to service_role;
commit;
