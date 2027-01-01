'use strict';
// Adapter contract: jobs are durable, scoped to one verified canonical business
// and one explicitly mapped external target. Never derive target IDs from email.
const {isDeepStrictEqual}=require('node:util');
const {UUID}=require('./hub-domain');
const MAP={
 review:{name:'name',industry:'industry',brand_color:'brand_color'},
 social:{name:'business_name',industry:'industry',website:'website',phone:'business_phone',contact_email:'contact_email',location:'location',description:'business_description',brand_voice:'brand_voice',audience:'audience',differentiators:'differentiators',specialty:'business_specialty'}
};
const copy=v=>structuredClone(v);
function buildProjection(job,current){
 if(!Object.hasOwn(MAP,job.product))throw Error('Unknown product');
 const native={},unsupported=[];
 for(const [key,value] of Object.entries(job.changes)){
  const mapped=Object.hasOwn(MAP[job.product],key)?MAP[job.product][key]:null;
  if(mapped){native[mapped]=value;continue;}
  if(key==='services'){
   // Native descriptions have to be confirmed as string maps by each product adapter.
   // Preserve all old description keys, including removed service names and aliases.
   const descKey=job.product==='review'?'service_descriptions':'service_details';
   const old=current[descKey];
   if(job.serviceDescriptionFormat!=='string-map'||!old||Array.isArray(old)||typeof old!=='object'||Object.values(old).some(v=>typeof v!=='string')){unsupported.push(key);continue;}
   native.services=value.map(s=>s.name);
   native[descKey]=Object.fromEntries([...Object.entries(old),...value.map(s=>[s.name,s.description])]);
   continue;
  }
  if(key==='logoAssetId'){
   const ref=job.logoReference;
   if(value===null||!ref||ref.assetId!==value||ref.businessId!==job.businessId||ref.verified!==true||typeof ref.value!=='string'||!ref.value){unsupported.push(key);continue;}
   native[job.product==='review'?'logo_url':'business_logo_media_id']=ref.value;continue;
  }
  // Fields not present in the product's known schema stay canonical only.
  unsupported.push(key);
 }
 return {native,unsupported};
}
function plan(job,current){
 const {native,unsupported}=buildProjection(job,current);
 const conflicts=[],patch={};
 for(const [key,desired] of Object.entries(native)){
  if(isDeepStrictEqual(current[key],desired))continue;
  if(!job.baseline||!Object.hasOwn(job.baseline,key)||!isDeepStrictEqual(current[key],job.baseline[key]))conflicts.push(key);
  else patch[key]=copy(desired);
 }
 return {patch,conflicts,unsupported};
}
async function runSyncJob(job,adapter){
 // claimAndResolve must verify current revision, active link and ownership atomically,
 // acquire a lease, and return the immutable job plus verified target scope.
 const claim=await adapter.claimAndResolve(job.id);
 if(!claim||claim.state!=='claimed')return {status:claim?.state||'not_claimed'};
 const j=claim.job;
 if(!UUID.test(j.businessId||'')||!UUID.test(j.accountId||'')||!UUID.test(j.targetId||'')||
    !Object.hasOwn(MAP,j.product)||claim.mapping?.status!=='applied'||claim.mapping?.accountId!==j.accountId||
    claim.mapping?.businessId!==j.businessId||claim.mapping?.targetId!==j.targetId||claim.mapping?.product!==j.product){
  await adapter.finish(claim,{status:'conflict',reason:'Mapping not verified'});return {status:'conflict'};
 }
 try{
  const target=await adapter.readTarget(claim);
  if(!target||target.id!==j.targetId||typeof target.revision!=='string'||!target.profile)throw Error('Target unavailable');
  const p=plan(j,target.profile);
  if(p.conflicts.length){await adapter.finish(claim,{status:'conflict',fields:p.conflicts});return {status:'conflict',fields:p.conflicts};}
  // CAS is mandatory even across projects. Adapter checks active mapping/lease
  // again, refuses stale target revision, applies allowed fields only, and records idempotency.
  if(Object.keys(p.patch).length)await adapter.compareAndSetTarget(claim,target.revision,p.patch);
  const status=p.unsupported.length?'partial':'synced';
  await adapter.finish(claim,{status,unsupported:p.unsupported});
  return {status,unsupported:p.unsupported};
 }catch(e){const status=e?.status===409?'conflict':'failed';await adapter.finish(claim,{status,reason:'Target update not confirmed'});return {status};}
}
module.exports={buildProjection,plan,runSyncJob};
