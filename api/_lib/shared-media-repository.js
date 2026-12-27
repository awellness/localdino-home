'use strict';
const {createHmac,randomUUID}=require('node:crypto');
const {indexNativeMedia}=require('./media-native-index');
const {HubError,UUID,access}=require('./hub-domain');
const {authorize}=require('./shared-media');
const URL='https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/localdino-media';
const domain='localdino:media-gateway:v1:';
const id=v=>typeof v==='string'&&UUID.test(v);
const fail=()=>{throw new HubError(503,'Shared media source unavailable.');};
function createSourceRepository({secret,hubRepository,resolveEntitlement,fetcher=fetch,now=()=>Date.now()}){
 if(typeof secret!=='string'||secret.length<32||!hubRepository||typeof resolveEntitlement!=='function')throw Error('Verified media configuration required.');
 async function resolveAuthorized({userId,businessId}){
  if(!id(userId)||!id(businessId))throw new HubError(400,'Invalid identity.');
  const scope=await hubRepository.readAuthorized({userId,businessId});
  const grant=access(scope?.grant,businessId);
  if(scope?.row?.ready!==true||scope.row.accountId!==grant.accountId||scope.row.businessId!==businessId)throw new HubError(409,'Shared business setup incomplete.');
  return {grant,entitlement:await resolveEntitlement({userId,accountId:grant.accountId,businessId})};
 }
 async function page({userId,businessId,source,cursor}){
  const iat=Math.floor(now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:randomUUID(),userId,businessId,source,cursor,limit:200});
  const sig=createHmac('sha256',secret).update(domain+body).digest('hex');
  try{
   const r=await fetcher(URL,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':sig},body,signal:AbortSignal.timeout(20000)});
   if(r.status===404)throw new HubError(404,'Business not available.');
   if(r.status===409)throw new HubError(409,'Shared media mapping required.');
   if(!r.ok)fail();
   return await r.json();
  }catch(e){if(e instanceof HubError)throw e;fail();}
 }
 const sameMapping=(a,b)=>a?.applied===true&&b?.applied===true&&['accountId','businessId','reviewBusinessId','socialBusinessId'].every(k=>id(a[k])&&a[k]===b[k]);
 async function readSource(identity,grant,source){
  let cursor=null,mapping=null,rows=[],seen=new Set();
  // Explicit bounded pilot inventory. Fail rather than silently dropping sources.
  for(let i=0;i<25;i++){
   const result=await page({...identity,source,cursor});
   if(result?.grant?.accountId!==grant.accountId||result.grant.businessId!==grant.businessId||result.grant.role!==grant.role||
    result.mapping?.accountId!==grant.accountId||result.mapping.businessId!==grant.businessId||!sameMapping(result.mapping,result.mapping)||
    (mapping&&!sameMapping(mapping,result.mapping))||!Array.isArray(result.rows)||result.rows.length>200)fail();
   mapping=result.mapping;
   const nativeId=source==='review'?mapping.reviewBusinessId:mapping.socialBusinessId;
   for(const r of result.rows){if(!id(r?.id)||r.business_id!==nativeId||seen.has(r.id))fail();seen.add(r.id);rows.push(r);}
   if(result.nextCursor===null)return {mapping,rows};
   if(!id(result.nextCursor)||result.nextCursor===cursor||result.nextCursor!==result.rows.at(-1)?.id||result.rows.length!==200)fail();
   cursor=result.nextCursor;
  }
  fail();
 }
 async function listScoped({userId,businessId,accountId,product='shared',operation='list'}){
  const identity={userId,businessId},ctx=await resolveAuthorized(identity);
  const {grant}=authorize(ctx,businessId,operation,product);
  if(grant.accountId!==accountId)throw new HubError(403,'Media subscription or business access unavailable.');
  const [review,social]=await Promise.all([readSource(identity,grant,'review'),readSource(identity,grant,'social')]);
  if(!sameMapping(review.mapping,social.mapping))fail();
  const current=authorize(await resolveAuthorized(identity),businessId,operation,product);
  if(current.grant.accountId!==grant.accountId||current.grant.role!==grant.role)throw new HubError(403,'Media access changed.');
  return indexNativeMedia({mapping:review.mapping,reviewRows:review.rows,socialRows:social.rows});
 }
 return {resolveAuthorized,listScoped,
  async getScoped(args){const rows=await listScoped(args);return rows.find(r=>r.id===args.assetId)||null;}
 };
}
module.exports={createSourceRepository};
