-- DD-24 (Dec 31, 2026): shared Media Library photo uploads for Review Dino Pro.
-- Owner decision (Al, Dec 31, 2026): Review Pro, Social Dino and Local Dino Complete can upload photos
-- to the shared Media Library. Review Basic stays browse/select only. Supersedes the Dec 30 rule
-- ("Social-entitled editors only; Review Basic/Pro browse/select only").
--
-- Change: public.ld_media_register_upload keeps every existing check and ADDS Review Pro
-- (modules.advanced = true, which covers review_pro, complete and agency) next to the existing
-- Social module check. Review Basic has advanced=false and social=false, so it stays denied.
-- Additive and reversible: CREATE OR REPLACE of one function; no table, row, grant or policy changes.
-- Rollback: rollback_ld_media_register_upload.sql (exact pre-change definition, MD5 83cb4de4691f64d56d1116c10249bd2f).

CREATE OR REPLACE FUNCTION public.ld_media_register_upload(p_user uuid, p_business uuid, p_account uuid, p_id uuid, p_owner uuid, p_path text, p_url text, p_origin text, p_service text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a jsonb; e jsonb; em text;
begin
 a:=public.ld_hub_read(p_user,p_business);
 if a->'grant'->>'accountId' is distinct from p_account::text or a->'row'->>'ready' is distinct from 'true' or not (a->'grant'->>'role' in ('owner','manager') or (a->'grant'->>'role'='super_admin' and a->'grant'->>'platformAdminVerified'='true')) then raise exception 'unauthorized'; end if;
 select email into em from auth.users where id=p_user and email_confirmed_at is not null;
 e:=public.localdino_resolve_entitlements(p_user,em,p_account);
 -- Upload allowed for Social-entitled plans (social, review_social, complete, agency) or Review Dino Pro (advanced).
 if e->>'verified' is distinct from 'true' or e->>'account_id' is distinct from p_account::text or (e->'modules'->>'social' is distinct from 'true' and e->'modules'->>'advanced' is distinct from 'true') then raise exception 'entitlement required'; end if;
 if not exists(select 1 from public.businesses where id=p_business and owner_id=p_owner) or p_path is distinct from p_owner::text||'/'||p_business::text||'/shared-'||p_id::text||'.jpg' or p_url is distinct from 'https://eejhvgjkvtfoudyzdgzd.supabase.co/storage/v1/object/public/post-photos/'||p_path or p_origin not in ('unknown','real','stock','ai') or length(p_service)>200 then raise exception 'invalid media'; end if;
 insert into public.photo_library(id,owner_id,business_id,path,url,source,topic) values(p_id,p_owner,p_business,p_path,p_url,'upload',nullif(p_service,''));
 insert into public.local_dino_media_labels(business_id,account_id,asset_ref,origin,service_tags,updated_by) values(p_business,p_account,'review:'||p_id::text,p_origin,case when p_service='' then '{}'::text[] else array[p_service] end,p_user);
end; $function$
;
