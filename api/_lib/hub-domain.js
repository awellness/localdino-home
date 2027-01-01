'use strict';
const {randomUUID}=require('node:crypto');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITS={name:200,industry:120,website:2048,phone:80,contact_email:320,location:500,description:5000,brand_color:7,brand_voice:3000,audience:3000,differentiators:3000,specialty:120};
const FIELDS=Object.freeze(Object.keys(LIMITS));
const READ_ROLES=new Set(['owner','manager','staff','member','super_admin']);
const EDIT_ROLES=new Set(['owner','manager','super_admin']);
const own=(o,k)=>Object.hasOwn(o,k);
class HubError extends Error { constructor(status,message,code){super(message);this.status=status;if(code)this.code=code;} }
const die=(status,message,code)=>{throw new HubError(status,message,code);};
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
function id(v,label='Business'){if(typeof v!=='string'||!UUID.test(v))die(400,label+' identifier is invalid.');return v;}
function text(v,k,max){if(typeof v!=='string'||v.length>max||v.includes('\0'))die(400,'Invalid '+k+'.');return v.trim();}
function parsePatch(patch,current={},assets=[]){
 if(!plain(patch)||Object.keys(patch).length===0)die(400,'Provide changed profile fields.');
 const next={};
 for(const [k,v] of Object.entries(patch)){
  if(own(LIMITS,k)){
   next[k]=text(v,k,LIMITS[k]);
   if(k==='name'&&!next[k])die(400,'Business name is required.');
   if(k==='website'&&next[k]){try{const u=new URL(next[k]);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error();}catch{die(400,'Invalid website URL.');}}
   if(k==='contact_email'&&next[k]&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next[k]))die(400,'Invalid public contact email.');
   if(k==='brand_color'&&next[k]&&!/^#[0-9a-f]{6}$/i.test(next[k]))die(400,'Invalid brand color.');
  }else if(k==='logoAssetId'){
   if(v!==null){id(v,'Logo');if(!assets.some(a=>a.id===v&&a.eligible===true))die(403,'Logo is not available for this business.');}
   next[k]=v;
  }else if(k==='services'){
   if(!Array.isArray(v)||v.length>200)die(400,'Invalid service list.');
   const previous=new Set((current.services||[]).map(s=>s.id));
   const names=new Set(),ids=new Set();
   next.services=v.map(s=>{
    if(!plain(s)||Object.keys(s).some(k=>!['id','name','description'].includes(k)))die(400,'Invalid service fields.');
    const name=text(s.name,'service name',200),description=text(s.description,'service description',3000);
    if(!name||names.has(name))die(400,'Service names must be distinct.');
    names.add(name);
    if(s.id!==undefined){id(s.id,'Service');if(!previous.has(s.id)||ids.has(s.id))die(400,'Unknown or duplicate service identifier.');}
    const serviceId=s.id||randomUUID();ids.add(serviceId);
    return {id:serviceId,name,description};
   });
  }else die(400,'Unsupported shared profile field.');
 }
 return next;
}
// The repository is the live authorization boundary. It must return only
// verified active grants, never email matches, stale copied mapping roles or plan labels.
function access(grant,businessId){
 if(!grant||grant.businessId!==businessId||!UUID.test(grant.accountId||'')||!READ_ROLES.has(grant.role))die(404,'Business not available.');
 if(grant.role==='super_admin'&&grant.platformAdminVerified!==true)die(404,'Business not available.');
 return grant;
}
function safeProfile(row){
 const out={};
 for(const k of FIELDS)out[k]=typeof row[k]==='string'?row[k]:'';
 out.services=Array.isArray(row.services)?row.services.map(s=>({id:s.id,name:s.name,description:s.description})):[];
 out.logoAssetId=UUID.test(row.logoAssetId||'')?row.logoAssetId:null;
 return out;
}
const SYNC_STATES=new Set(['pending','synced','conflict','failed','not_connected','not_required','partial']);
function statusFor(v){return SYNC_STATES.has(v)?v:'pending';}
function setupCodeFor(grant,row){
 if(row&&row.ready===true)return 'complete';
 if(grant?.role==='owner')return 'profile_missing';
 return 'owner_approval_required';
}
function snapshot(grant,row,assets){
 if(!row||row.accountId!==grant.accountId||row.businessId!==grant.businessId||row.ready!==true||typeof row.revision!=='string'||!row.revision||!plain(row.profile)){
  const code=setupCodeFor(grant,row);
  die(409,code==='profile_missing'?'Setting up your shared profile':'Ask the business owner to finish setup.',code);
 }
 const logos=assets.filter(a=>a.eligible===true&&UUID.test(a.id||'')&&a.businessId===grant.businessId).map(a=>({id:a.id,label:String(a.label||'Business logo').slice(0,200)}));
 const profile=safeProfile(row.profile);
 if(profile.logoAssetId&&!logos.some(a=>a.id===profile.logoAssetId))profile.logoAssetId=null;
 return {accountId:grant.accountId,businessId:grant.businessId,revision:row.revision,canEdit:EDIT_ROLES.has(grant.role),profile,logoOptions:logos,
  sync:{review:statusFor(row.sync?.review),social:statusFor(row.sync?.social)},
  connections:(Array.isArray(row.connections)?row.connections:[]).filter(c=>c&&typeof c.label==='string'&&typeof c.status==='string').map(c=>({label:c.label,status:c.status}))};
}
function makeHub(repo){
 return {
  async list(userId){
   id(userId,'Login');
   const rows=await repo.listAuthorized(userId);
   const seen=new Set();return rows.filter(r=>{try{access(r,r.businessId);id(r.businessId);if(seen.has(r.businessId))return false;seen.add(r.businessId);return true;}catch{return false;}}).map(r=>({accountId:r.accountId,businessId:r.businessId,name:String(r.name||'Business').slice(0,200),role:r.role,isOwner:r.role==='owner',canEdit:EDIT_ROLES.has(r.role),socialLinked:r.socialLinked===true,profileReady:r.profileReady===true}));
  },
  async setup(userId){
   id(userId,'Login');
   if(typeof repo.setupState!=='function')die(503,'Temporarily unavailable, try again.','hub_unavailable');
   return repo.setupState(userId);
  },
  async adopt(userId,businessId){
   id(userId,'Login');id(businessId);
   if(typeof repo.adoptExistingBusiness!=='function')die(503,'Temporarily unavailable, try again.','hub_unavailable');
   return repo.adoptExistingBusiness({userId,businessId});
  },
  async get(userId,businessId){
   id(userId,'Login');id(businessId);
   // readAuthorized must resolve grant and profile in the same authoritative operation.
   let result=await repo.readAuthorized({userId,businessId});
   let grant=access(result?.grant,businessId);
   // Owners of Review-created businesses have no hub profile. Adopt once, then continue.
   if((!result.row||result.row.ready!==true)&&grant.role==='owner'&&!result.row&&typeof repo.adoptExistingBusiness==='function'){
    await repo.adoptExistingBusiness({userId,businessId});
    result=await repo.readAuthorized({userId,businessId});
    grant=access(result?.grant,businessId);
   }
   return snapshot(grant,result.row,result.assets||[]);
  },
  async save(userId,businessId,revision,patch){
   id(userId,'Login');id(businessId);
   if(typeof revision!=='string'||!revision||revision.length>128)die(400,'Expected profile revision is required.');
   const current=await repo.readAuthorized({userId,businessId});
   const grant=access(current?.grant,businessId);
   if(!EDIT_ROLES.has(grant.role))die(403,'You do not have permission to edit this business.');
   snapshot(grant,current.row,current.assets||[]);
   if(current.row.revision!==revision)die(409,'Profile changed. Reload and review before saving.');
   const allowedAssets=(current.assets||[]).filter(a=>a.businessId===businessId);
   const changes=parsePatch(patch,current.row.profile,allowedAssets);
   // commitAuthorized must atomically re-check membership, account/business consistency,
   // revision, logo authorization, profile write and durable outbox enqueue.
   // It must return the committed snapshot and never perform product calls inline.
   const result=await repo.commitAuthorized({userId,businessId,accountId:grant.accountId,revision,changes});
   const confirmed=access(result?.grant,businessId);
   if(confirmed.accountId!==grant.accountId)die(409,'Business mapping changed.');
   return snapshot(confirmed,result.row,result.assets||[]);
  }
 };
}
module.exports={HubError,makeHub,parsePatch,access,FIELDS,EDIT_ROLES,UUID,setupCodeFor};
