-- VERIFY AGAINST LIVE pg_get_functiondef BEFORE APPLYING
begin;

CREATE OR REPLACE FUNCTION public.localdino_create_first_business(p_user uuid, p_email text, p_profile jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare state jsonb; v_account uuid; v_business uuid:=gen_random_uuid(); v_services text[]; v_details jsonb; v_baseline jsonb; v_industry text; v_color text; v_city text;
begin
 p_email:=lower(trim(p_email));
 if p_user is null or p_email is null or p_email='' then return jsonb_build_object('error','forbidden');end if;
 -- Same email lock as live billing projection; serializes payment events with creation.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('true:'||p_email,1));
 state:=public.localdino_onboarding_state(p_user,p_email);
 if state->>'state'<>'ready' then return state;end if;
 if p_profile is null or jsonb_typeof(p_profile) is distinct from 'object'
 or exists(select 1 from jsonb_object_keys(p_profile) k where k not in ('name','industry','specialty','website','phone','contact_email','location','description','brand_color','brand_voice','audience','differentiators','services'))
 or coalesce(length(trim(p_profile->>'name')),0) not between 1 and 200
 or coalesce(length(trim(p_profile->>'industry')),0) not between 1 and 120
 or coalesce(length(trim(p_profile->>'specialty')),0)>120
 or jsonb_typeof(p_profile->'services') is distinct from 'array'
 then return jsonb_build_object('error','invalid');end if;
 if jsonb_array_length(p_profile->'services') not between 1 and 200 then return jsonb_build_object('error','invalid');end if;
 if exists(select 1 from jsonb_array_elements(p_profile->'services') s where jsonb_typeof(s) is distinct from 'object' or coalesce(length(trim(s->>'name')),0) not between 1 and 200 or coalesce(length(s->>'description'),0)>3000 or coalesce(s->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then return jsonb_build_object('error','invalid');end if;
 if (select count(distinct lower(trim(s->>'name'))) from jsonb_array_elements(p_profile->'services') s)<>jsonb_array_length(p_profile->'services') or (select count(distinct s->>'id') from jsonb_array_elements(p_profile->'services') s)<>jsonb_array_length(p_profile->'services') then return jsonb_build_object('error','invalid');end if;
 v_city:=coalesce(trim(p_profile->>'location'),''); v_industry:=trim(p_profile->>'industry');v_color:=coalesce(nullif(p_profile->>'brand_color',''),'#059669');
 if v_color !~ '^#[0-9a-fA-F]{6}$' then return jsonb_build_object('error','invalid');end if;
 select array_agg(s->>'name' order by ord),jsonb_object_agg(s->>'name',coalesce(s->>'description','')) into v_services,v_details from jsonb_array_elements(p_profile->'services') with ordinality as j(s,ord);
 insert into public.accounts(type,owner_email,name) values('personal',p_email,trim(p_profile->>'name')) returning id into v_account;
 insert into public.account_members(account_id,email,user_id,role) values(v_account,p_email,p_user,'owner');
 insert into public.businesses(id,owner_id,owner_email,account_id,slug,name,industry,city,brand_color,services,service_descriptions)
 values(v_business,p_user,p_email,v_account,'ld-'||replace(v_business::text,'-',''),trim(p_profile->>'name'),v_industry,v_city,v_color,v_services,v_details);
 v_baseline:=jsonb_build_object('name',trim(p_profile->>'name'),'industry',v_industry,'city',v_city,'brand_color',v_color,'services',to_jsonb(v_services),'service_descriptions',v_details,'logo_url','');
 insert into public.local_dino_hub_profiles(business_id,account_id,ready,profile,product_baselines,updated_by)
 values(v_business,v_account,true,p_profile||jsonb_build_object('specialty',coalesce(trim(p_profile->>'specialty'),''),'brand_color',v_color,'logoAssetId',null),jsonb_build_object('review',v_baseline),p_user);
 return jsonb_build_object('state','created','businessId',v_business,'accountId',v_account,'socialConnection','not_connected','plan',state->>'plan');
end $function$

commit;
