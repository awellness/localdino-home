'use strict';
const {createHash}=require('node:crypto');
const {UUID,HubError}=require('./hub-domain');
const isId=v=>typeof v==='string'&&UUID.test(v);
function makeId(account,business,key){
 const bytes=createHash('sha256').update(JSON.stringify(['localdino-media-v1',account,business,key])).digest().subarray(0,16);
 bytes[6]=(bytes[6]&15)|128; bytes[8]=(bytes[8]&63)|128;
 const s=bytes.toString('hex');return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-');
}
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const safeMime=v=>typeof v==='string'&&/^(image|video|audio)\/[a-z0-9.+-]+$/i.test(v)?v.toLowerCase():null;
const strings=values=>[...new Set(values.filter(nonempty).map(v=>v.trim()))];
function sourceKey(product,row){
 if(product==='review'&&row.source==='drive'&&nonempty(row.drive_file_id))return ['drive',row.drive_file_id];
 if(product==='social'&&row.provider==='google_drive'&&nonempty(row.provider_file_id))return ['drive',row.provider_file_id];
 // Native UUIDs remain stable; never infer identity from filenames or descriptions.
 return [product,row.id];
}
function normalized(product,row){
 const social=product==='social';
 return {
  product,nativeId:row.id,
  title:social&&nonempty(row.title)?row.title:null,
  mimeType:social?safeMime(row.mime_type):safeMime(row.verifiedMimeType),
  serviceTags:strings(social?[row.service,...(Array.isArray(row.tags)?row.tags:[])]:[row.topic]),
  // A trusted adapter must provide fresh native permission + cross-product reuse clearance.
  reuseAllowed:row.sharedReuseVerified===true&&(!social||(row.review_status==='approved'&&['verified','not_applicable'].includes(row.consent_status))),
  reviewStatus:social?row.review_status:null, consentStatus:social?row.consent_status:null
 };
}
// Internal-only reference inventory. Caller must retrieve active crosswalk and
// authorized source records server-side; rows from other businesses are discarded.
function indexNativeMedia({mapping,reviewRows=[],socialRows=[]}){
 if(!mapping||mapping.applied!==true||
 ![mapping.accountId,mapping.businessId,mapping.reviewBusinessId,mapping.socialBusinessId].every(isId))
  throw new HubError(409,'Active business mapping required.');
 const index=new Map();
 for(const [product,rows,business] of [['review',reviewRows,mapping.reviewBusinessId],['social',socialRows,mapping.socialBusinessId]]){
  if(!Array.isArray(rows))throw new HubError(503,'Native media inventory unavailable.');
  const seen=new Set();
  for(const row of rows){
   if(!row||row.business_id!==business||!isId(row.id)||seen.has(row.id))continue;
   seen.add(row.id);
   const id=makeId(mapping.accountId,mapping.businessId,sourceKey(product,row));
   const item=index.get(id)||{id,accountId:mapping.accountId,businessId:mapping.businessId,status:'active',sources:[]};
   item.sources.push(normalized(product,row));index.set(id,item);
  }
 }
 return [...index.values()].map(item=>{
  const types=strings(item.sources.map(s=>s.mimeType));
  const titles=strings(item.sources.map(s=>s.title));
  return {...item,title:titles[0]||'Photo or media asset',
   mimeType:types.length===1?types[0]:null,provenance:'unknown',
   serviceTags:strings(item.sources.flatMap(s=>s.serviceTags)),
   // Conflicting or unverified source rights cannot be promoted by deduplication.
   reuseAllowed:types.length===1&&item.sources.every(s=>s.reuseAllowed)
  };
 });
}
module.exports={indexNativeMedia};
