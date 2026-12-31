'use strict';
const {createHmac,randomUUID}=require('node:crypto');
const {HubError,UUID}=require('./hub-domain');
const URL='https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/localdino-hub';
const errors={ai_unavailable:[503,'Dino could not generate service drafts right now. You can enter descriptions manually or try again. Your business setup can still continue.'],limit:[429,'Setup allowance reached. You can still enter details manually.'],not_found:[404,'Business not available.'],forbidden:[403,'You do not have permission to edit this business.'],conflict:[409,'Profile changed. Reload and review before saving.'],not_ready:[409,'Shared profile needs owner-approved setup.','profile_missing'],sync_pending:[409,'Resolve the previous product synchronization before saving another revision.'],invalid:[400,'Invalid profile changes.'],plan_required:[403,'A verified paid plan is required to finish shared setup.','profile_missing'],profile_missing:[409,'Setting up your shared profile','profile_missing'],owner_approval_required:[409,'Ask the business owner to finish setup.','owner_approval_required'],business_not_created:[409,'Create your business to start shared setup.','business_not_created']};
function createBridgeRepository({secret,fetcher=fetch,now=()=>Date.now()}){
 if(typeof secret!=='string'||secret.length<32)throw Error('Private Hub bridge not configured');
 const check=v=>{if(typeof v!=='string'||!UUID.test(v))throw new HubError(400,'Invalid business or login identifier.');return v;};
 async function rpc(operation,args,assist=false){
  const iat=Math.floor(now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:randomUUID(),operation,args});
  const signature=createHmac('sha256',secret).update('localdino:hub:v1:'+body).digest('hex');
  try{
   const r=await fetcher(assist?URL.replace('localdino-hub','localdino-onboarding-assist'):URL,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-hub-signature':signature},body,signal:AbortSignal.timeout(assist?45000:12000)});
   if(!r.ok)throw new HubError(503,'Shared business storage is unavailable.');
   const value=await r.json();
   if(value&&typeof value.error==='string'){
    const mapped=Object.hasOwn(errors,value.error)?errors[value.error]:[503,'Shared business request failed.','hub_unavailable'];
    throw new HubError(mapped[0],mapped[1],mapped[2]);
   }
   return value;
  }catch(e){if(e instanceof HubError)throw e;throw new HubError(503,'Shared business storage is unavailable.');}
 }
 return {
  suggestServices(userId,details,services){return rpc('onboarding_suggest',{p_user:check(userId),details,services},true);},
  createFirstBusinessLogo(userId,profile,logo){return rpc('onboarding_create_logo',{p_user:check(userId),p_profile:profile,logo},true);},
  onboardingState(userId){return rpc('onboarding_state',{p_user:check(userId)});},
  createFirstBusiness(userId,profile){return rpc('onboarding_create',{p_user:check(userId),p_profile:profile});},
  entitlements(userId){return rpc('entitlements',{p_user:check(userId)});},
  async listAuthorized(userId){const r=await rpc('list',{p_user:check(userId)});if(!Array.isArray(r))throw new HubError(503,'Business list unavailable.');return r;},
  readAuthorized({userId,businessId}){return rpc('read',{p_user:check(userId),p_business:check(businessId)});},
  commitAuthorized({userId,businessId,accountId,revision,changes}){return rpc('commit',{p_user:check(userId),p_business:check(businessId),p_account:check(accountId),p_revision:revision,p_changes:changes});},
  setupState(userId){return rpc('setup_state',{p_user:check(userId)});},
  adoptExistingBusiness({userId,businessId}){return rpc('adopt_existing',{p_user:check(userId),p_business:check(businessId)});}
 };
}
module.exports={createBridgeRepository};
