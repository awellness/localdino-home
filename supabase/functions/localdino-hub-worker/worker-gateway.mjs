// Private service-to-service worker gateway. Separate HMAC domain from login and Hub API.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const encoder=new TextEncoder();
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(o,k)=>plain(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function workerGateway({secret,url,key,fetcher=fetch,now=()=>Date.now()}){
 return async req=>{
  if(req.method!=='POST')return reply(405,{error:'method'});
  if(typeof secret!=='string'||secret.length<32||!key||url!=='https://eejhvgjkvtfoudyzdgzd.supabase.co')return reply(503,{error:'unavailable'});
  const sig=req.headers.get('x-localdino-worker-signature')||'';
  if(!/^[0-9a-f]{64}$/.test(sig)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply(401,{error:'unauthorized'});
  try{
   const reader=req.body?.getReader();if(!reader)return reply(400,{error:'invalid'});
   const chunks=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>140000){await reader.cancel();return reply(413,{error:'too_large'});}chunks.push(value);}
   const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   const hmac=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
   const binary=Uint8Array.from(sig.match(/../g),x=>parseInt(x,16));
   if(!await crypto.subtle.verify('HMAC',hmac,binary,encoder.encode('localdino:hub-worker:v1:'+raw)))return reply(401,{error:'unauthorized'});
   const b=JSON.parse(raw),t=Math.floor(now()/1000);
   if(!keys(b,['v','iat','exp','jti','operation','args'])||b.v!==1||!Number.isInteger(b.iat)||!Number.isInteger(b.exp)||b.iat>t+5||b.exp<=t||b.exp-b.iat!==30||!uuid(b.jti))return reply(401,{error:'unauthorized'});
   const a=b.args;let rpc;
   if(b.operation==='health'&&keys(a,[]))return reply(200,{state:'ready'});
   if(b.operation==='review'&&keys(a,[]))rpc='ld_hub_next_review';
   else if(b.operation==='claim'&&keys(a,[]))rpc='ld_hub_claim_social';
   else if(b.operation==='verify'&&keys(a,['p_job','p_lease'])&&uuid(a.p_job)&&uuid(a.p_lease))rpc='ld_hub_verify_social_lease';
   else if(b.operation==='finish'&&keys(a,['p_job','p_lease','p_state','p_applied'])&&uuid(a.p_job)&&uuid(a.p_lease)&&['synced','conflict','failed'].includes(a.p_state)&&plain(a.p_applied))rpc='ld_hub_finish_social';
   else return reply(400,{error:'invalid'});
   const result=await fetcher(url+'/rest/v1/rpc/'+rpc,{method:'POST',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(a),signal:AbortSignal.timeout(8000)});
   if(!result.ok)return reply(503,{error:'unavailable'});
   return reply(200,await result.json());
  }catch{return reply(503,{error:'unavailable'});}
 };
}
