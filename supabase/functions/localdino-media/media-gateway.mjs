const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID=v=>typeof v==='string'&&UUID.test(v),enc=new TextEncoder();
const ROOT='https://eejhvgjkvtfoudyzdgzd.supabase.co',SOCIAL='https://appsocial.localdino.com/api/internal/localdino/media-source';
const DOMAIN='localdino:media-gateway:v1:',SOCIAL_DOMAIN='localdino:media-source:social:v1:';
const roles=new Set(['owner','manager','member','staff']);
const reply=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const bytesToHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const fromHex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
async function smallBody(req){
 const read=req.body?.getReader();if(!read)throw Error('missing body');
 let total=0,chunks=[];for(;;){const {done,value}=await read.read();if(done)break;total+=value.byteLength;if(total>2048){await read.cancel();throw Error('too large');}chunks.push(value);}
 const bytes=new Uint8Array(total);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
export function createMediaGateway({url,key,secret,fetcher=fetch,now=()=>Date.now()}){
 return async req=>{
  if(req.method!=='POST')return reply(405,{error:'method'});
  if(url!==ROOT||!key||typeof secret!=='string'||secret.length<32)return reply(503,{error:'unavailable'});
  const sig=req.headers.get('x-localdino-media-signature')||'';
  if(!/^[a-f0-9]{64}$/.test(sig)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply(401,{error:'unauthorized'});
  try {
   const raw=await smallBody(req),hmac=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
   if(!await crypto.subtle.verify('HMAC',hmac,fromHex(sig),enc.encode(DOMAIN+raw)))return reply(401,{error:'unauthorized'});
   let b;try{b=JSON.parse(raw);}catch{return reply(400,{error:'invalid'});}
   const t=Math.floor(now()/1000);
   if(!b||Array.isArray(b)||Object.keys(b).sort().join(',')!=='businessId,cursor,exp,iat,jti,limit,source,userId,v'||
    b.v!==1||!ID(b.userId)||!ID(b.businessId)||!ID(b.jti)||!(b.cursor===null||ID(b.cursor))||
    !['review','social'].includes(b.source)||!Number.isInteger(b.limit)||b.limit<1||b.limit>200||
    !Number.isInteger(b.iat)||!Number.isInteger(b.exp)||b.iat>t+5||b.exp<=t||b.exp-b.iat!==30)return reply(401,{error:'unauthorized'});
   const db=async(path,body)=>{
    const r=await fetcher(ROOT+'/rest/v1/'+path,{method:body?'POST':'GET',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('storage unavailable');return r.json();
   };
   // Resolve live membership before accessing either native media source.
   const scope=await db('rpc/ld_hub_read',{p_user:b.userId,p_business:b.businessId});
   const g=scope?.grant;
   if(!g||g.businessId!==b.businessId||!ID(g.accountId)||!roles.has(g.role)||scope?.row?.ready!==true||
    scope.row.businessId!==b.businessId||scope.row.accountId!==g.accountId)return reply(404,{error:'not_available'});
   const mq=new URLSearchParams({select:'review_account_id,review_business_id,social_business_id',review_account_id:'eq.'+g.accountId,review_business_id:'eq.'+b.businessId,login_user_id:'eq.'+b.userId,status:'eq.applied',limit:'2'});
   const mappings=await db('local_dino_account_business?'+mq);
   if(!Array.isArray(mappings)||mappings.length!==1||mappings[0].review_account_id!==g.accountId||mappings[0].review_business_id!==b.businessId||!ID(mappings[0].social_business_id))return reply(409,{error:'mapping_required'});
   const m={applied:true,accountId:g.accountId,businessId:b.businessId,reviewBusinessId:b.businessId,socialBusinessId:mappings[0].social_business_id};
   let rows,nextCursor,nativeId;
   if(b.source==='review'){
    nativeId=m.reviewBusinessId;
    const q=new URLSearchParams({select:'id,business_id,source,topic,drive_file_id',business_id:'eq.'+nativeId,order:'id.asc',limit:String(b.limit)});
    if(b.cursor)q.set('id','gt.'+b.cursor);
    rows=await db('photo_library?'+q);
    if(!Array.isArray(rows))throw Error('invalid source');
    nextCursor=rows.length===b.limit?rows.at(-1)?.id:null;
   }else{
    nativeId=m.socialBusinessId;
    const iat=Math.floor(now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:crypto.randomUUID(),businessId:nativeId,cursor:b.cursor,limit:b.limit});
    const signature=bytesToHex(await crypto.subtle.sign('HMAC',hmac,enc.encode(SOCIAL_DOMAIN+body)));
    const r=await fetcher(SOCIAL,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':signature},body,signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('social unavailable');
    const data=await r.json();rows=data?.rows;nextCursor=data?.nextCursor;
   }
   if(!Array.isArray(rows)||rows.length>b.limit||rows.some(r=>!ID(r.id)||r.business_id!==nativeId)||!(nextCursor===null||ID(nextCursor))||nextCursor!== (rows.length===b.limit?rows.at(-1)?.id:null))throw Error('invalid source');
   // DTO intentionally excludes all URLs and unknown rights remain unverified.
   rows=b.source==='review'?rows.map(r=>({id:r.id,business_id:r.business_id,source:r.source,topic:r.topic,drive_file_id:r.source==='drive'?r.drive_file_id:null})):rows.map(r=>({id:r.id,business_id:r.business_id,provider:r.provider,provider_file_id:r.provider==='google_drive'?r.provider_file_id:null,title:r.title,mime_type:r.mime_type,service:r.service,tags:r.tags,review_status:r.review_status,consent_status:r.consent_status}));
   return reply(200,{grant:{accountId:g.accountId,businessId:b.businessId,role:g.role},mapping:m,rows,nextCursor});
  }catch{return reply(503,{error:'unavailable'});}
 };
}
