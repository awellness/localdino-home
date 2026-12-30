const ROOT='https://eejhvgjkvtfoudyzdgzd.supabase.co', SOCIAL='https://appsocial.localdino.com/api/internal/localdino/media-source';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==='string'&&UUID.test(v);
const enc=new TextEncoder(), domain='localdino:catalog:v1:';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const json=(s,v)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const str=(s,n=200)=>typeof s==='string'?s.slice(0,n):'';
const photo=m=>['image/jpeg','image/png','image/webp','image/gif'].includes(m);
const drive=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(v)?v:null;
export function photoUrl(v){
 try{const u=new URL(v);return u.origin===ROOT&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.startsWith('/storage/v1/object/public/post-photos/')?u.href:null;}catch{return null;}
}
export function catalog(review,social,allowed){
 const result=[],byDrive=new Map();
 function add(row,driveId){
  const previous=driveId&&byDrive.get(driveId);
  if(previous){previous.libraries=[...new Set([...previous.libraries,...row.libraries])];previous.services=[...new Set([...previous.services,...row.services])];if(previous.origin==='unknown'&&row.origin!=='unknown')previous.origin=row.origin;return;}
  result.push(row);if(driveId)byDrive.set(driveId,row);
 }
 for(const r of review){
  const url=photoUrl(r.url), thumb=photoUrl(r.thumb_url)||url;
  if(!url)continue;
  add({id:'review:'+r.id,title:str(r.topic)||'Business photo',type:'photo',origin:'unknown',services:r.topic?[str(r.topic)]:[],libraries:['Review Dino'],preview:thumb,reviewReady:allowed.review,native:'review'},r.source==='drive'?drive(r.drive_file_id):null);
 }
 for(const r of social){
  const type=photo(r.mime_type)?'photo':String(r.mime_type||'').startsWith('video/')?'video':String(r.mime_type||'').startsWith('audio/')?'audio':'other';
  const key=r.provider==='google_drive'?drive(r.provider_file_id):null;
  // Social-only media is not exposed to Review-only subscriptions without independently verified reuse permission.
  if(!allowed.social)continue;
  const services=[...new Set([str(r.service),...(Array.isArray(r.tags)?r.tags.filter(x=>typeof x==='string').map(x=>str(x)):[])].filter(Boolean))].slice(0,30);
  add({id:'social:'+r.id,title:str(r.title)||'Media asset',type,origin:'unknown',services,libraries:['Social Dino'],preview:null,reviewReady:false,native:'social',status:str(r.review_status)},key);
 }
 return result;
}
async function readBody(req){const reader=req.body?.getReader();if(!reader)throw Error();let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();throw Error();}parts.push(value);}const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
export function createCatalog({url,key,secret,fetcher=fetch,now=()=>Date.now()}){
 return async req=>{
  if(req.method!=='POST')return json(405,{error:'Method not allowed.'});
  if(url!==ROOT||!key||!secret||secret.length<32)return json(503,{error:'Media unavailable.'});
  const sig=req.headers.get('x-localdino-media-signature')||'';
  if(!/^[a-f0-9]{64}$/.test(sig))return json(401,{error:'Unauthorized.'});
  try{
   const raw=await readBody(req),hmac=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
   if(!await crypto.subtle.verify('HMAC',hmac,Uint8Array.from(sig.match(/../g),v=>parseInt(v,16)),enc.encode(domain+raw)))return json(401,{error:'Unauthorized.'});
   const b=JSON.parse(raw),t=Math.floor(now()/1000);
   if(!b||Object.keys(b).sort().join(',')!=='businessId,exp,iat,jti,userId,v'||b.v!==1||!id(b.businessId)||!id(b.userId)||!id(b.jti)||!Number.isInteger(b.iat)||!Number.isInteger(b.exp)||b.iat>t+5||b.exp<=t||b.exp-b.iat!==30)return json(401,{error:'Unauthorized.'});
   const db=async(path,body)=>{const r=await fetcher(ROOT+path,{method:body?'POST':'GET',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();return r.json();};
   const rest=(p,b)=>db('/rest/v1/'+p,b);
   const scope=await rest('rpc/ld_hub_read',{p_user:b.userId,p_business:b.businessId}),g=scope?.grant;
   if(!g||g.businessId!==b.businessId||!id(g.accountId)||!['owner','manager','member','staff'].includes(g.role)&&!(g.role==='super_admin'&&g.platformAdminVerified===true)||scope?.row?.ready!==true||scope.row.businessId!==b.businessId||scope.row.accountId!==g.accountId)return json(404,{error:'Business unavailable or setup incomplete.'});
   const user=await db('/auth/v1/admin/users/'+b.userId);
   if(user.id!==b.userId||!user.email_confirmed_at||typeof user.email!=='string')return json(403,{error:'Verified sign-in required.'});
   const e=await rest('rpc/localdino_resolve_entitlements',{p_user:b.userId,p_email:user.email,p_account:g.accountId});
   if(e?.verified!==true||e.account_id!==g.accountId||!['review_basic','review_pro','social','complete','review_social','agency'].includes(e.plan))return json(403,{error:'An active, verified subscription is required.'});
   const allowed={review:e.modules?.review===true,social:e.modules?.social===true,edit:e.modules?.social===true&&['owner','manager','super_admin'].includes(g.role)};
   if(!allowed.review&&!allowed.social)return json(403,{error:'Media access requires a subscription.'});
   const mq=new URLSearchParams({select:'review_account_id,review_business_id,social_business_id',review_account_id:'eq.'+g.accountId,review_business_id:'eq.'+b.businessId,login_user_id:'eq.'+b.userId,status:'eq.applied',limit:'2'});
   const maps=await rest('local_dino_account_business?'+mq);
   if(!Array.isArray(maps)||maps.length>1)throw Error();
   const mapped=maps.length===1&&maps[0].review_account_id===g.accountId&&maps[0].review_business_id===b.businessId&&id(maps[0].social_business_id);
   const review=[],social=[];
   async function pages(target,fetchPage,businessId){
    let cursor=null,seen=new Set();
    for(let n=0;n<25;n++){
     const data=await fetchPage(cursor),rows=data.rows;
     if(!Array.isArray(rows)||rows.length>200||rows.some(r=>!id(r.id)||r.business_id!==businessId||seen.has(r.id)))throw Error();
     for(const r of rows){if(seen.has(r.id))throw Error();seen.add(r.id);target.push(r);}
     const next=data.nextCursor;
     if(next!==(rows.length===200?rows.at(-1).id:null))throw Error();
     if(next===null)return;
     if(next===cursor)throw Error();cursor=next;
    }throw Error();
   }
   // Review photos remain available for existing Review users, and for a mapped Social workspace.
   const a=(allowed.review||allowed.social&&mapped)?pages(review,async cursor=>{
    const q=new URLSearchParams({select:'id,business_id,source,topic,drive_file_id,url,thumb_url',business_id:'eq.'+b.businessId,order:'id.asc',limit:'200'});
    if(cursor)q.set('id','gt.'+cursor);
    const rows=await rest('photo_library?'+q);return {rows,nextCursor:rows.length===200?rows.at(-1).id:null};
   },b.businessId):Promise.resolve();
   let socialError=false;
   const z=allowed.social&&mapped?pages(social,async cursor=>{
    const iat=Math.floor(now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:crypto.randomUUID(),businessId:maps[0].social_business_id,cursor,limit:200});
    const signature=hex(await crypto.subtle.sign('HMAC',hmac,enc.encode('localdino:media-source:social:v1:'+body)));
    const r=await fetcher(SOCIAL,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':signature},body,signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error();return r.json();
   },maps[0].social_business_id).catch(()=>{socialError=true;social.length=0;}):Promise.resolve();
   await Promise.all([a,z]);
   return json(200,{businessId:b.businessId,permissions:allowed,mapped,socialError,assets:catalog(review,social,allowed)});
  }catch{return json(503,{error:'Media library temporarily unavailable.'});}
 };
}
