// Server-only signed RPC gateway. No browser credentials or arbitrary RPC names.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder=new TextEncoder();
const MAX=140000;
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
const uuid=v=>typeof v==='string'&&UUID.test(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(obj,allowed)=>plain(obj)&&Object.keys(obj).length===allowed.length&&allowed.every(k=>Object.hasOwn(obj,k));
const hex=v=>Uint8Array.from(v.match(/../g)||[],x=>parseInt(x,16));
export function createBridge({secret,url,key,writeEnabled=false,fetcher=fetch,now=()=>Date.now()}){
 return async req=>{
  if(req.method!=='POST')return reply(405,{error:'method'});
  if(typeof secret!=='string'||secret.length<32||!key||url!=='https://eejhvgjkvtfoudyzdgzd.supabase.co')return reply(503,{error:'unavailable'});
  const signature=req.headers.get('x-localdino-hub-signature')||'';
  if(!/^[0-9a-f]{64}$/.test(signature)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply(401,{error:'unauthorized'});
  try{
   // Limit actual streamed bytes, not just the caller-provided length.
   const reader=req.body?.getReader();if(!reader)return reply(400,{error:'invalid'});
   const chunks=[];let length=0;
   for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX){await reader.cancel();return reply(413,{error:'too_large'});}chunks.push(value);}
   const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   const hmac=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
   if(!await crypto.subtle.verify('HMAC',hmac,hex(signature),encoder.encode('localdino:hub:v1:'+raw)))return reply(401,{error:'unauthorized'});
   const b=JSON.parse(raw);const t=Math.floor(now()/1000);
   if(!keys(b,['v','iat','exp','jti','operation','args'])||b.v!==1||!Number.isInteger(b.iat)||!Number.isInteger(b.exp)||b.iat>t+5||b.exp<=t||b.exp-b.iat!==30||!uuid(b.jti))return reply(401,{error:'unauthorized'});
   const a=b.args;let rpc;
   if((['entitlements','onboarding_state'].includes(b.operation)&&keys(a,['p_user'])&&uuid(a.p_user))||(b.operation==='onboarding_create'&&keys(a,['p_user','p_profile'])&&uuid(a.p_user)&&plain(a.p_profile))||(b.operation==='social_prepare'&&keys(a,['p_user','p_business'])&&uuid(a.p_user)&&uuid(a.p_business))||(b.operation==='social_finalize'&&keys(a,['p_user','p_target'])&&uuid(a.p_user)&&uuid(a.p_target))){
     if(['onboarding_create','social_prepare','social_finalize'].includes(b.operation)&&!writeEnabled)return reply(503,{error:'writes_disabled'});
     // Bind a signed session's stable user ID to its current confirmed email server-side.
     const userRes=await fetcher(url+'/auth/v1/admin/users/'+a.p_user,{method:'GET',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key},signal:AbortSignal.timeout(8000)});
     if(!userRes.ok)return reply(503,{error:'unavailable'});
     const user=await userRes.json();
     if(user.id!==a.p_user||typeof user.email!=='string'||!user.email_confirmed_at)return reply(403,{error:'forbidden'});
     a.p_email=user.email.toLowerCase().trim();
     rpc=({onboarding_state:'localdino_onboarding_state',onboarding_create:'localdino_create_first_business',social_prepare:'ld_prepare_selected_social_workspace',social_finalize:'ld_finalize_social_workspace',entitlements:'localdino_resolve_entitlements'})[b.operation];
   }else if(b.operation==='list'&&keys(a,['p_user'])&&uuid(a.p_user))rpc='ld_hub_list';
   else if(b.operation==='setup_state'&&keys(a,['p_user'])&&uuid(a.p_user))rpc='ld_hub_setup_state';
   else if(b.operation==='adopt_existing'&&keys(a,['p_user','p_business'])&&uuid(a.p_user)&&uuid(a.p_business)){
    if(!writeEnabled)return reply(503,{error:'writes_disabled'});
    rpc='ld_hub_adopt_existing_business';
   }
   else if(b.operation==='read'&&keys(a,['p_user','p_business'])&&uuid(a.p_user)&&uuid(a.p_business))rpc='ld_hub_read';
   else if(b.operation==='commit'&&keys(a,['p_user','p_business','p_account','p_revision','p_changes'])&&uuid(a.p_user)&&uuid(a.p_business)&&uuid(a.p_account)&&typeof a.p_revision==='string'&&/^[0-9]{1,18}$/.test(a.p_revision)&&plain(a.p_changes)){
    // Only enable after the native sync worker has been tested. Atomic revision
    // CAS in ld_hub_commit rejects replay of an already committed request.
    if(!writeEnabled)return reply(503,{error:'writes_disabled'});
    if(Object.hasOwn(a.p_changes,'logoAssetId'))return reply(200,{error:'forbidden'});
    rpc='ld_hub_commit';
   }else return reply(400,{error:'invalid'});
   const result=await fetcher(url+'/rest/v1/rpc/'+rpc,{method:'POST',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(a),signal:AbortSignal.timeout(8000)});
   if(!result.ok)return reply(503,{error:'unavailable'});
   return reply(200,await result.json());
  }catch{return reply(503,{error:'unavailable'});}
 };
}
