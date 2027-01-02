const ROOT='https://eejhvgjkvtfoudyzdgzd.supabase.co', SOCIAL='https://appsocial.localdino.com/api/internal/localdino/media-source';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==='string'&&UUID.test(v);
const enc=new TextEncoder(), domain='localdino:catalog:v1:';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const json=(s,v)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const uploadUrl='https://appsocial.localdino.com/api/internal/localdino/media-upload';
function validUpload(b){const max=['image/jpeg','image/png','image/webp'].includes(b.mime)&&b.kind==='photo'?25:['video/mp4','video/quicktime','video/webm'].includes(b.mime)&&b.kind==='broll'?100:['video/mp4','video/quicktime','video/webm'].includes(b.mime)&&b.kind==='recording'?200:['audio/mp4','audio/x-m4a','audio/m4a','audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/aac'].includes(b.mime)&&b.kind==='recording'?50:0;return max>0&&Number.isSafeInteger(b.size)&&b.size>0&&b.size<=max*1024*1024&&typeof b.fileName==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,139}$/.test(b.fileName)&&!b.fileName.includes('..')&&/^[a-f0-9]{64}$/.test(b.sha256||'')&&origins.has(b.origin)&&typeof b.service==='string'&&b.service.length<=100&&typeof b.noPeople==='boolean'&&typeof b.ownRecording==='boolean'&&(!b.ownRecording||b.kind==='recording'&&b.origin==='real')&&b.confirm===true;}
const origins=new Set(['real','stock','ai','unknown']);
const socialUrl=v=>{try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;if(u.hostname==='files.leadconnectorhq.com')return u.href;if(u.hostname==='appsocial.localdino.com'&&u.pathname==='/api/internal/localdino/media-preview'&&id(u.searchParams.get('businessId'))&&id(u.searchParams.get('assetId'))&&/^[a-f0-9]{64}$/.test(u.searchParams.get('sig')||''))return u.href;if(u.hostname==='drive.google.com'&&u.pathname==='/thumbnail'&&drive(u.searchParams.get('id')))return u.href;return null;}catch{return null;}};
const assetPattern=/^(review|social):[0-9a-f-]{36}$/i;
const assetId=v=>typeof v==='string'&&assetPattern.test(v)&&id(v.split(':')[1]);
const str=(s,n=200)=>typeof s==='string'?s.slice(0,n):'';
const photo=m=>['image/jpeg','image/png','image/webp','image/gif'].includes(m);
const drive=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(v)?v:null;
export function photoUrl(v){
 try{const u=new URL(v);return u.origin===ROOT&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.startsWith('/storage/v1/object/public/post-photos/')?u.href:null;}catch{return null;}
}
export function catalog(review,social,allowed,labels=[]){
 const indexed=new Map(labels.map(x=>[x.asset_ref,x]));
 const label=(row)=>{const x=indexed.get(row.id);if(x){if(origins.has(x.origin))row.origin=x.origin;if(Array.isArray(x.service_tags)&&x.service_tags.length)row.services=x.service_tags; }return row;};
 const result=[],byDrive=new Map();
 function add(row,driveId){
  row=label(row);
  const previous=driveId&&byDrive.get(driveId);
  if(previous){previous.libraries=[...new Set([...previous.libraries,...row.libraries])];previous.services=[...new Set([...previous.services,...row.services])];if(previous.origin==='unknown'&&row.origin!=='unknown')previous.origin=row.origin;return;}
  result.push(row);if(driveId)byDrive.set(driveId,row);
 }
 for(const r of review){
  const url=photoUrl(r.url), thumb=photoUrl(r.thumb_url)||url;
  if(!url)continue;
  add({id:'review:'+r.id,title:str(r.topic)||'Business photo',type:'photo',origin:'unknown',services:r.topic?[str(r.topic)]:[],libraries:['Review Dino'],preview:thumb,assetUrl:url,reviewReady:allowed.review,native:'review'},r.source==='drive'?drive(r.drive_file_id):null);
 }
 for(const r of social){
  const type=photo(r.mime_type)?'photo':String(r.mime_type||'').startsWith('video/')?'video':String(r.mime_type||'').startsWith('audio/')?'audio':'other';
  const key=r.provider==='google_drive'?drive(r.provider_file_id):null;
  // Social-only media is not exposed to Review-only subscriptions without independently verified reuse permission.
  const preview=socialUrl(r.preview),ready=type==='photo'&&r.reviewReady===true&&!!preview;
  if(!allowed.social&&!(allowed.review&&ready))continue;
  const services=[...new Set([str(r.service),...(Array.isArray(r.tags)?r.tags.filter(x=>typeof x==='string').map(x=>str(x)):[])].filter(Boolean))].slice(0,30);
  add({id:'social:'+r.id,title:str(r.title)||'Media asset',type,origin:origins.has(r.origin)?r.origin:'unknown',services,libraries:['Social Dino'],preview,assetUrl:preview,reviewReady:allowed.review&&ready,native:'social',status:str(r.review_status)},key);
 }
 return result;
}
async function readBody(req){const reader=req.body?.getReader();if(!reader)throw Error();let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>3000000){await reader.cancel();throw Error();}parts.push(value);}const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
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
   const op=b?.v===1?'list':b?.op;
   const keys=op==='list'?'businessId,exp,iat,jti,userId,v':op==='select'?'assetId,businessId,exp,iat,jti,op,userId,v':op==='label'?'assetId,businessId,exp,iat,jti,op,origin,services,userId,v':op==='upload'?'businessId,confirm,data,exp,iat,jti,op,origin,service,userId,v':op==='bytes'?'assetId,businessId,exp,iat,jti,op,userId,v':op==='upload_ticket'?'businessId,confirm,exp,fileName,iat,jti,kind,mime,noPeople,op,origin,ownRecording,service,sha256,size,userId,v':op==='label_batch'?'assetIds,businessId,exp,iat,jti,op,origin,userId,v':'';
   if(!b||!keys||Object.keys(b).sort().join(',')!==keys||![1,2].includes(b.v)||(b.v===1&&op!=='list')||(['select','label','bytes'].includes(op)&&!assetId(b.assetId))||!id(b.businessId)||!id(b.userId)||!id(b.jti)||!Number.isInteger(b.iat)||!Number.isInteger(b.exp)||b.iat>t+5||b.exp<=t||b.exp-b.iat!==30)return json(401,{error:'Unauthorized.'});
   const db=async(path,body)=>{const r=await fetcher(ROOT+path,{method:body?'POST':'GET',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();return r.json();};
   const rest=(p,b)=>db('/rest/v1/'+p,b);
   const write=async(path,body,options={})=>{const r=await fetcher(ROOT+path,{method:'POST',redirect:'error',cache:'no-store',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json',...options},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('write failed');return r;};
   const scope=await rest('rpc/ld_hub_read',{p_user:b.userId,p_business:b.businessId}),g=scope?.grant;
   if(!g||g.businessId!==b.businessId||!id(g.accountId)||!['owner','manager','member','staff'].includes(g.role)&&!(g.role==='super_admin'&&g.platformAdminVerified===true))return json(404,{error:'Business unavailable or setup incomplete.'});
   const row=scope?.row;
   if(row&&(row.businessId!==b.businessId||row.accountId!==g.accountId))return json(404,{error:'Business unavailable or setup incomplete.'});
   const profileReady=row?.ready===true;
   const user=await db('/auth/v1/admin/users/'+b.userId);
   if(user.id!==b.userId||!user.email_confirmed_at||typeof user.email!=='string')return json(403,{error:'Verified sign-in required.'});
   const e=await rest('rpc/localdino_resolve_entitlements',{p_user:b.userId,p_email:user.email,p_account:g.accountId});
   if(e?.verified!==true||e.account_id!==g.accountId||!['review_basic','review_pro','social','complete','review_social','agency'].includes(e.plan))return json(403,{error:'An active, verified subscription is required.'});
   const allowed={review:e.modules?.review===true,social:e.modules?.social===true,edit:profileReady&&e.modules?.social===true&&['owner','manager','super_admin'].includes(g.role)};
   // DD-24: Review Dino Pro (advanced) may upload photos too; classify/crop/B-roll/voice stay Social-editor only.
   allowed.upload=profileReady&&(e.modules?.social===true||e.modules?.advanced===true)&&['owner','manager','super_admin'].includes(g.role);
   if(!allowed.review&&!allowed.social)return json(403,{error:'Media access requires a subscription.'});
   if(!profileReady){
    if(!allowed.review)return json(404,{error:'Business unavailable or setup incomplete.'});
    if(!['list','select'].includes(op))return json(403,{error:'Social Dino editing unlocks after shared setup.'});
   }
   const mq=new URLSearchParams({select:'review_account_id,review_business_id,social_business_id',review_account_id:'eq.'+g.accountId,review_business_id:'eq.'+b.businessId,login_user_id:'eq.'+b.userId,status:'eq.applied',limit:'2'});
   const maps=await rest('local_dino_account_business?'+mq);
   if(!Array.isArray(maps)||maps.length>1)throw Error();
   const mapped=maps.length===1&&maps[0].review_account_id===g.accountId&&maps[0].review_business_id===b.businessId&&id(maps[0].social_business_id);
   if(['label','bytes','label_batch'].includes(op)&&!allowed.edit)return json(403,{error:'Social Dino and an editing role are required.'});
   if(op==='upload'&&!allowed.upload)return json(403,{error:'Photo uploads need Review Dino Pro, Social Dino or Local Dino Complete, and an owner or manager role.'});
   if(op==='upload_ticket'&&!allowed.edit)return json(403,{error:'Social Dino and an editing role are required.'});
   if(op==='upload_ticket'){
    if(!mapped)return json(409,{error:'Link this business to Social Dino before uploading.'});
    if(!validUpload(b))return json(400,{error:'Unsupported file, size, or missing permission confirmation.'});
    const iat=Math.floor(now()/1000),ticket={v:1,iat,exp:iat+120,jti:crypto.randomUUID(),businessId:maps[0].social_business_id,userId:b.userId,email:user.email.toLowerCase(),fileName:b.fileName,mime:b.mime,size:b.size,sha256:b.sha256,kind:b.kind,origin:b.origin,service:b.service,noPeople:b.noPeople,ownRecording:b.ownRecording};
    const payload=btoa(Array.from(enc.encode(JSON.stringify(ticket)),x=>String.fromCharCode(x)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    const sig=hex(await crypto.subtle.sign('HMAC',hmac,enc.encode('localdino:media-upload:v1:'+payload)));
    return json(200,{url:uploadUrl,token:payload+'.'+sig});
   }
   if(op==='upload'){
    if(mapped&&allowed.edit)return json(409,{error:'Use the native shared upload for this linked business.'});
    if(b.confirm!==true||!origins.has(b.origin)||typeof b.service!=='string'||b.service.length>200||typeof b.data!=='string'||b.data.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data))return json(400,{error:'Invalid image upload.'});
    let bytes;try{bytes=Uint8Array.from(atob(b.data),x=>x.charCodeAt(0));}catch{return json(400,{error:'Invalid image.'});}
    if(bytes.length<4||bytes.length>2000000||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return json(400,{error:'Upload a JPEG under 2 MB.'});
    const bs=await rest('businesses?'+new URLSearchParams({select:'owner_id',id:'eq.'+b.businessId,limit:'1'}));if(!id(bs?.[0]?.owner_id))throw Error('business owner unavailable');
    const asset=crypto.randomUUID(),path=bs[0].owner_id+'/'+b.businessId+'/shared-'+asset+'.jpg',url=ROOT+'/storage/v1/object/public/post-photos/'+path;
    const up=await fetcher(ROOT+'/storage/v1/object/post-photos/'+path,{method:'POST',redirect:'error',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'image/jpeg','x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(15000)});if(!up.ok)throw Error('upload failed');
    await write('/rest/v1/rpc/ld_media_register_upload',{p_user:b.userId,p_business:b.businessId,p_account:g.accountId,p_id:asset,p_owner:bs[0].owner_id,p_path:path,p_url:url,p_origin:b.origin,p_service:b.service.trim()});
    return json(200,{ok:true,assetId:'review:'+asset});
   }
   const review=[],social=[];const target=b.assetId?.split(':');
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
   const a=(!target||target[0]==='review')&&(allowed.review||allowed.social)?pages(review,async cursor=>{
    const q=new URLSearchParams({select:'id,business_id,source,topic,drive_file_id,url,thumb_url',business_id:'eq.'+b.businessId,order:'id.asc',limit:'200'});
    if(target)q.set('id','eq.'+target[1]);else if(cursor)q.set('id','gt.'+cursor);
    const rows=await rest('photo_library?'+q);return {rows,nextCursor:rows.length===200?rows.at(-1).id:null};
   },b.businessId):Promise.resolve();
   let socialError=false;
   const z=profileReady&&(allowed.social||allowed.review)&&mapped&&(!target||target[0]==='social')?pages(social,async cursor=>{
    const iat=Math.floor(now()/1000),body=JSON.stringify({v:2,iat,exp:iat+30,jti:crypto.randomUUID(),businessId:maps[0].social_business_id,cursor,limit:200,assetId:target?target[1]:null});
    const signature=hex(await crypto.subtle.sign('HMAC',hmac,enc.encode('localdino:media-source:social:v2:'+body)));
    const r=await fetcher(SOCIAL,{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':signature},body,signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error();return r.json();
   },maps[0].social_business_id).catch(()=>{socialError=true;social.length=0;}):Promise.resolve();
   await Promise.all([a,z]);
   const labelRows=[];for(let offset=0;offset<5000;offset+=1000){const q=new URLSearchParams({select:'asset_ref,origin,service_tags',business_id:'eq.'+b.businessId,account_id:'eq.'+g.accountId,order:'asset_ref.asc',limit:'1000',offset:String(offset)});if(b.assetId)q.set('asset_ref','eq.'+b.assetId);const rows=await rest('local_dino_media_labels?'+q);if(!Array.isArray(rows))throw Error();labelRows.push(...rows);if(rows.length<1000)break;}
   const assets=catalog(review,social,allowed,labelRows);
   if(op==='label_batch'){
    if(!Array.isArray(b.assetIds)||b.assetIds.length<1||b.assetIds.length>36||new Set(b.assetIds).size!==b.assetIds.length||b.assetIds.some(x=>!assetId(x))||!['real','stock','ai'].includes(b.origin))return json(400,{error:'Invalid batch classification.'});
    if(b.assetIds.some(x=>!assets.some(a=>a.id===x&&a.origin==='unknown')))return json(409,{error:'Some assets are unavailable or already classified. Refresh and select unknown assets.'});
    await write('/rest/v1/local_dino_media_labels?on_conflict=business_id,asset_ref',b.assetIds.map(x=>({business_id:b.businessId,account_id:g.accountId,asset_ref:x,origin:b.origin,service_tags:labelRows.find(r=>r.asset_ref===x)?.service_tags||[],updated_by:b.userId,updated_at:new Date().toISOString()})),{Prefer:'resolution=merge-duplicates'});
    return json(200,{ok:true,count:b.assetIds.length});
   }
   if(op!=='list'){
    const a=assets.find(x=>x.id===b.assetId);if(!a)return json(404,{error:'Asset unavailable.'});
    if(op==='select'){if(!allowed.review||!a.reviewReady||a.type!=='photo'||!a.assetUrl)return json(403,{error:'Photo is not cleared for Review Dino.'});return json(200,{asset:a});}
    if(op==='label'){if(!origins.has(b.origin)||!Array.isArray(b.services)||b.services.length>20||b.services.some(x=>typeof x!=='string'||x.length>100))return json(400,{error:'Invalid classification.'});await write('/rest/v1/local_dino_media_labels?on_conflict=business_id,asset_ref',{business_id:b.businessId,account_id:g.accountId,asset_ref:b.assetId,origin:b.origin,service_tags:[...new Set(b.services.map(x=>x.trim()).filter(Boolean))],updated_by:b.userId,updated_at:new Date().toISOString()},{Prefer:'resolution=merge-duplicates'});return json(200,{ok:true});}
    if(op==='bytes'){if(a.type!=='photo'||!a.assetUrl||(!photoUrl(a.assetUrl)&&!socialUrl(a.assetUrl)))return json(403,{error:'Image not available for editing.'});const r=await fetcher(a.assetUrl,{redirect:'error',signal:AbortSignal.timeout(12000)});if(!r.ok||!/^image\/(jpeg|png|webp)(?:;|$)/i.test(r.headers.get('content-type')||''))return json(400,{error:'Image cannot be edited.'});const reader=r.body.getReader();let size=0,parts=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2500000){await reader.cancel();return json(413,{error:'Image is too large for online resizing.'});}parts.push(value);}let binary='';for(const p of parts)for(let i=0;i<p.length;i+=8192)binary+=String.fromCharCode(...p.subarray(i,i+8192));return json(200,{data:btoa(binary),mime:r.headers.get('content-type').split(';')[0]});}
   }
   return json(200,{businessId:b.businessId,permissions:allowed,mapped,socialBusinessId:mapped&&allowed.edit?maps[0].social_business_id:null,socialError,assets,profileReady});
  }catch{return json(503,{error:'Media library temporarily unavailable.'});}
 };
}
