import {createHmac,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
const GATEWAY='https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/localdino-hub-worker';
const SOCIAL='https://txlnukbrksrqctydpawt.supabase.co';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const allowed=new Set(['business_name','industry','website','business_phone','contact_email','location','business_description','brand_voice','audience','differentiators','business_specialty','services','service_details']);
export function createHubWorker({secret,socialUrl,socialKey,fetcher=fetch,now=()=>Date.now()}){
 if(typeof secret!=='string'||secret.length<32||socialUrl!==SOCIAL||!socialKey)throw Error('Hub worker is not configured');
 async function request(operation,args={}){
  const iat=Math.floor(now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:randomUUID(),operation,args});
  const signature=createHmac('sha256',secret).update('localdino:hub-worker:v1:'+body).digest('hex');
  const res=await fetcher(GATEWAY,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-worker-signature':signature},body,signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('Hub gateway unavailable');
  return res.json();
 }
 async function tick(){
  await request('review');
  const job=await request('claim');
  if(job?.state!=='claimed')return {state:job?.state||'idle'};
  if(!uuid(job.jobId)||!uuid(job.lease)||!uuid(job.targetId)||!plain(job.expected)||!plain(job.patch)||
   Object.keys(job.patch).some(k=>!allowed.has(k)||!Object.hasOwn(job.expected,k)))throw Error('Invalid claimed job');
  const args={p_job:job.jobId,p_lease:job.lease};
  // Refresh authorization immediately before cross-project CAS.
  if(await request('verify',args)!==true)return {state:'lease_invalid'};
  let state='failed',applied={};
  try{
   const response=await fetcher(SOCIAL+'/rest/v1/rpc/ld_hub_social_cas',{
    method:'POST',redirect:'error',cache:'no-store',headers:{apikey:socialKey,'content-type':'application/json',...(socialKey.startsWith('sb_secret_')?{}:{authorization:'Bearer '+socialKey})},
    body:JSON.stringify({p_target:job.targetId,p_expected:job.expected,p_patch:job.patch}),signal:AbortSignal.timeout(10000)});
   if(response.ok){
    const result=await response.json();
    if(result?.state==='synced'&&isDeepStrictEqual(result.applied,job.patch)){state='synced';applied=result.applied;}
    else if(['conflict','not_found','invalid'].includes(result?.state))state='conflict';
   }
  }catch{/* leave retryable; next claim replays exact CAS safely */}
  const finish=await request('finish',{...args,p_state:state,p_applied:applied});
  return {state:finish?.state||'failed'};
 }
 return {tick,health:()=>request('health')};
}
export function startHubWorker(env=process.env,{logger=console,intervalMs=60000}={}){
 // Deployment opt-in; missing credentials never block the existing Social app.
 if(env.LOCALDINO_HUB_SYNC_ENABLED!=='true')return null;
 let worker;try{worker=createHubWorker({secret:env.LOCALDINO_HANDOFF_SECRET,socialUrl:String(env.SUPABASE_URL||'').replace(/\/$/,''),socialKey:env.SUPABASE_SECRET_KEY});}
 catch{logger.warn('[business-hub] worker configuration missing');return null;}
 let busy=false;
 async function run(){if(busy)return;busy=true;try{await worker.tick();}catch{logger.warn('[business-hub] worker tick unavailable; retry scheduled');}finally{busy=false;}}
 const timer=setInterval(run,intervalMs);timer.unref?.();
 // Let the app initialize before processing. Never restart existing server.
 const initial=setTimeout(run,5000);initial.unref?.();
 logger.info('[business-hub] worker started');
 return ()=>{clearInterval(timer);clearTimeout(initial);};
}
