-- Social Dino project ONLY. Service-role-only target CAS, no schedule or caller enabled.
-- Cross-project worker must verify canonical lease + exact applied mapping before calling.
-- Service-role DB access is not a substitute for end-user authorization.
begin;
create function public.ld_hub_social_cas(p_target uuid,p_expected jsonb,p_patch jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_profile jsonb;
 v_key text;
 v_value jsonb;
 v_current jsonb;
 v_conflicts jsonb:='[]';
 v_applied jsonb:='{}';
begin
 if jsonb_typeof(p_expected) is distinct from 'object' or jsonb_typeof(p_patch) is distinct from 'object'
 or exists(select 1 from jsonb_object_keys(p_patch) k where k not in ('business_name','industry','website','business_phone','contact_email','location','business_description','brand_voice','audience','differentiators','services','service_details'))
 or exists(select 1 from jsonb_object_keys(p_patch) k where not p_expected?k)
 then return jsonb_build_object('state','invalid'); end if;
 -- Lock the existing row; never create a Social workspace or profile.
 select profile into v_profile from public.tidecast_v2_business_profiles where business_id=p_target for update;
 if not found or jsonb_typeof(v_profile) is distinct from 'object' then return jsonb_build_object('state','not_found'); end if;
 for v_key,v_value in select key,value from jsonb_each(p_patch) loop
   if v_key='services' then
     if jsonb_typeof(v_value) is distinct from 'array' then return jsonb_build_object('state','invalid');end if;
     if exists(select 1 from jsonb_array_elements(v_value) e where jsonb_typeof(e)<>'string') then return jsonb_build_object('state','invalid');end if;
   elsif v_key='service_details' then
     if jsonb_typeof(v_value) is distinct from 'object' then return jsonb_build_object('state','invalid');end if;
     if exists(select 1 from jsonb_each(v_value) e where jsonb_typeof(e.value)<>'string') then return jsonb_build_object('state','invalid');end if;
     -- Preserve historical detail keys; the worker may update details but cannot silently remove old ones.
     if jsonb_typeof(v_profile->v_key) is distinct from 'object' then return jsonb_build_object('state','conflict','fields',jsonb_build_array(v_key));end if;
     if exists(select 1 from jsonb_object_keys(v_profile->v_key) k where not v_value?k) then return jsonb_build_object('state','conflict','fields',jsonb_build_array(v_key));end if;
   elsif jsonb_typeof(v_value) is distinct from 'string' then return jsonb_build_object('state','invalid');
   end if;
   v_current:=coalesce(v_profile->v_key,'null'::jsonb);
   if v_current is distinct from v_value and v_current is distinct from (p_expected->v_key) then
     v_conflicts:=v_conflicts||jsonb_build_array(v_key);
   end if;
 end loop;
 if jsonb_array_length(v_conflicts)>0 then return jsonb_build_object('state','conflict','fields',v_conflicts);end if;
 if exists(select 1 from jsonb_each(p_patch) e where (v_profile->e.key) is distinct from e.value) then
   update public.tidecast_v2_business_profiles set profile=profile||p_patch,updated_at=now() where business_id=p_target returning profile into v_profile;
 end if;
 select coalesce(jsonb_object_agg(k,v_profile->k),'{}'::jsonb) into v_applied from jsonb_object_keys(p_patch) k;
 return jsonb_build_object('state','synced','applied',v_applied);
end
$$;
revoke all on function public.ld_hub_social_cas(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ld_hub_social_cas(uuid,jsonb,jsonb) to service_role;
commit;
