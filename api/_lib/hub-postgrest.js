'use strict';
const {HubError,UUID}=require('./hub-domain');
const errors={
 not_found:[404,'Business not available.'],forbidden:[403,'You do not have permission to edit this business.'],
 conflict:[409,'Profile changed. Reload and review before saving.'], not_ready:[409,'Shared profile needs owner-approved setup.','profile_missing'],
 sync_pending:[409,'Resolve the previous product synchronization before saving another revision.'],invalid:[400,'Invalid profile changes.'],
 plan_required:[403,'A verified paid plan is required to finish shared setup.','profile_missing'],
 profile_missing:[409,'Setting up your shared profile','profile_missing'],
 owner_approval_required:[409,'Ask the business owner to finish setup.','owner_approval_required'],
 business_not_created:[409,'Create your business to start shared setup.','business_not_created']
};
// Private server transport. It cannot be enabled unless the DB RPCs, membership
// resolver, profile initialization and sync worker have been verified.
function createPostgrestRepository({url,key,fetcher=fetch}){
 const u=new URL(url);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||u.username||u.password||u.pathname!=='/'||u.search||u.hash||typeof key!=='string'||!key)throw Error('Invalid private Hub repository configuration');
 const rpc=async(name,args)=>{
  const response=await fetcher(u.origin+'/rest/v1/rpc/'+name,{
   method:'POST',redirect:'error',cache:'no-store',
   headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(args),signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new HubError(503,'Shared business storage is not available.');
  const body=await response.json();
  if(body&&typeof body==='object'&&typeof body.error==='string'){
   const mapped=Object.hasOwn(errors,body.error)?errors[body.error]:[503,'Shared business request failed.','hub_unavailable'];
   throw new HubError(mapped[0],mapped[1],mapped[2]);
  }
  return body;
 };
 const check=v=>{if(typeof v!=='string'||!UUID.test(v))throw new HubError(400,'Invalid business or login identifier.');return v;};
 return {
  async listAuthorized(userId){const r=await rpc('ld_hub_list',{p_user:check(userId)});if(!Array.isArray(r))throw new HubError(503,'Business list is unavailable.');return r;},
  readAuthorized({userId,businessId}){return rpc('ld_hub_read',{p_user:check(userId),p_business:check(businessId)});},
  commitAuthorized({userId,businessId,accountId,revision,changes}){return rpc('ld_hub_commit',{p_user:check(userId),p_business:check(businessId),p_account:check(accountId),p_revision:revision,p_changes:changes});},
  setupState(userId){return rpc('ld_hub_setup_state',{p_user:check(userId)});},
  adoptExistingBusiness({userId,businessId}){return rpc('ld_hub_adopt_existing_business',{p_user:check(userId),p_business:check(businessId)});}
 };
}
module.exports={createPostgrestRepository};
