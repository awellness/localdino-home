begin;

create or replace function public.localdino_create_first_business(p_user uuid, p_business uuid, p_account uuid, p_revision text, p_changes jsonb)
 returns jsonb language plpgsql set search_path to ''
as $function$
declare v_profile public.local_dino_hub_profiles%rowtype; v_revision bigint; v_social uuid; v_asset text;
begin
 perform 1 from public.businesses b where b.id=p_business and b.account_id=p_account for share;
 if not found then return jsonb_build_object('error','not_found'); end if;
 perform 1 from public.account_members m where m.user_id=p_user and m.account_id=p_account and m.role in ('owner','manager') and (m.business_id=p_business or m.business_id is null) for share;
 if not found then return jsonb_build_object('error','forbidden'); end if;
 select * into v_profile from public.local_dino_hub_profiles where business_id=p_business and account_id=p_account for update;
 if not found or not v_profile.ready then return jsonb_build_object('error','not_ready'); end if;
 if v_profile.revision::text is distinct from p_revision then return jsonb_build_object('error','conflict'); end if;
 if p_changes is null or jsonb_typeof(p_changes) is distinct from 'object' or p_changes='{}'::jsonb
   or exists(select 1 from jsonb_object_keys(p_changes) as fields(k) where k not in ('name','industry','website','phone','contact_email','location','description','brand_color','brand_voice','audience','differentiators','services','logoAssetId'))
 then return jsonb_build_object('error','invalid'); end if;
 if p_changes ? 'logoAssetId' and p_changes->'logoAssetId' <> 'null'::jsonb then
   v_asset:=p_changes->>'logoAssetId'; perform 1 from public.local_dino_hub_logo_refs l where l.id::text=v_asset and l.business_id=p_business and l.account_id=p_account and l.eligible for share;
   if not found then return jsonb_build_object('error','forbidden'); end if;
 end if;
 if exists(select 1 from public.local_dino_hub_sync_jobs j where j.business_id=p_business and j.account_id=p_account and j.state in ('pending','leased','failed','conflict','partial'))
 then return jsonb_build_object('error','sync_pending'); end if;
 select social_business_id into v_social from public.local_dino_account_business where review_business_id=p_business and review_account_id=p_account and status='applied' and social_business_id is not null for share;
 if jsonb_typeof(v_profile.product_baselines->'review') is distinct from 'object' or (v_social is not null and jsonb_typeof(v_profile.product_baselines->'social') is distinct from 'object')
 then return jsonb_build_object('error','not_ready'); end if;
 update public.local_dino_hub_profiles p set profile=p.profile||p_changes,revision=p.revision+1,updated_by=p_user,updated_at=now() where p.business_id=p_business and p.account_id=p_account returning p.revision into v_revision;
 insert into public.local_dino_hub_sync_jobs(business_id,account_id,product,target_id,source_revision,changes,baseline) values(p_business,p_account,'review',p_business,v_revision,p_changes,v_profile.product_baselines->'review');
 if v_social is not null then insert into public.local_dino_hub_sync_jobs(business_id,account_id,product,target_id,source_revision,changes,baseline) values(p_business,p_account,'social',v_social,v_revision,p_changes,v_profile.product_baselines->'social'); end if;
 return public.ld_hub_read(p_user,p_business);
end $function$;

commit;