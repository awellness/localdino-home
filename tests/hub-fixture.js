'use strict';
// Test-only repository. Do not import from any production endpoint.
const {HubError,EDIT_ROLES}=require('../api/_lib/hub-domain');
const U=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const IDs={owner:U(1),manager:U(2),staff:U(3),outsider:U(4),admin:U(5),a:U(11),b:U(12),c:U(13),account:U(21),other:U(22),logo:U(31),foreignLogo:U(32),service:U(41),social:U(51)};
function fixture(){
 const grants=new Map(),rows=new Map(),assets=new Map(),jobs=[];
 const grant=(user,business,account,role,extra={})=>grants.set(user+':'+business,{businessId:business,accountId:account,role,name:'Business '+business.slice(-2),...extra});
 grant(IDs.owner,IDs.a,IDs.account,'owner',{socialLinked:true,profileReady:true});
 grant(IDs.owner,IDs.b,IDs.account,'owner',{profileReady:true});
 grant(IDs.manager,IDs.a,IDs.account,'manager');
 grant(IDs.staff,IDs.a,IDs.account,'staff');
 grant(IDs.outsider,IDs.c,IDs.other,'owner');
 grant(IDs.admin,IDs.a,IDs.account,'super_admin',{platformAdminVerified:true});
 for(const [businessId,accountId] of [[IDs.a,IDs.account],[IDs.b,IDs.account],[IDs.c,IDs.other]])rows.set(businessId,{accountId,businessId,revision:'1',ready:true,profile:{name:'Business '+businessId.slice(-2),services:[{id:IDs.service,name:'Drain cleaning',description:'Existing'}],logoAssetId:null},sync:{review:'synced',social:'not_connected'},connections:[{label:'Google',status:'Connected',token:'never-return'}]});
 assets.set(IDs.a,[{id:IDs.logo,businessId:IDs.a,eligible:true,label:'Approved logo',privateUrl:'never-return'}]);
 assets.set(IDs.c,[{id:IDs.foreignLogo,businessId:IDs.c,eligible:true,label:'Other logo'}]);
 const listAuthorized=async user=>Array.from(grants.entries()).filter(([k])=>k.startsWith(user+':')).map(([,v])=>structuredClone(v));
 async function readAuthorized({userId,businessId}){const g=grants.get(userId+':'+businessId);if(!g)return null;return structuredClone({grant:g,row:rows.get(businessId),assets:assets.get(businessId)||[]});}
 async function commitAuthorized({userId,businessId,accountId,revision,changes}){
  const g=grants.get(userId+':'+businessId),r=rows.get(businessId);
  if(!g||!EDIT_ROLES.has(g.role)||g.accountId!==accountId||r.accountId!==accountId)throw new HubError(403,'Permission changed');
  if(r.revision!==revision)throw new HubError(409,'Revision changed');
  if(changes.logoAssetId&&!assets.get(businessId)?.some(a=>a.id===changes.logoAssetId&&a.eligible))throw new HubError(403,'Logo changed');
  r.profile={...r.profile,...structuredClone(changes)};r.revision=String(Number(r.revision)+1);r.sync={review:'pending',social:g.socialLinked?'pending':'not_connected'};
  jobs.push({businessId,accountId,revision:r.revision,changes:structuredClone(changes)});
  return readAuthorized({userId,businessId});
 }
 const setupState=async user=>{
  const list=await listAuthorized(user);
  if(!list.length)return {state:'business_not_created',businessId:null,businessName:null,accountId:null,role:null,social_mapping_missing:false};
  const pending=list.find(g=>{const row=rows.get(g.businessId);return !row||row.ready!==true;});
  const chosen=pending||list[0],row=rows.get(chosen.businessId);
  const ready=!!row&&row.ready===true;
  return {state:ready?'complete':chosen.role==='owner'?'profile_missing':'owner_approval_required',businessId:chosen.businessId,businessName:chosen.name,accountId:chosen.accountId,role:chosen.role,social_mapping_missing:chosen.socialLinked!==true};
 };
 async function adoptExistingBusiness({userId,businessId}){
  const g=grants.get(userId+':'+businessId);
  if(!g)throw new HubError(404,'Business not available.');
  if(g.role!=='owner')throw new HubError(403,'You do not have permission to edit this business.','owner_approval_required');
  if(g.paid===false)throw new HubError(403,'A verified paid plan is required to finish shared setup.','profile_missing');
  if(!rows.has(businessId)){
   rows.set(businessId,{accountId:g.accountId,businessId,revision:'1',ready:true,setup_source:'adopt_existing_business',profile:{name:g.name,industry:'other',website:'',phone:'',contact_email:'',location:'',description:'',brand_color:'#059669',brand_voice:'',audience:'',differentiators:'',services:[],logoAssetId:null},sync:{review:'not_required',social:'not_connected'},connections:[]});
   g.profileReady=true;
  }
  return {...await setupState(userId),adopted:rows.get(businessId)?.setup_source==='adopt_existing_business'};
 }
 return {repo:{listAuthorized,readAuthorized,commitAuthorized,setupState,adoptExistingBusiness},grants,rows,assets,jobs,grant};
}
module.exports={fixture,IDs};
