'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {createSourceRepository}=require('../api/_lib/shared-media-repository');
const {makeMedia}=require('../api/_lib/shared-media');
const uuid=n=>String(n).repeat(8)+'-1111-4111-8111-111111111111';
const userId=uuid(1),businessId=uuid(2),accountId=uuid(3),socialId=uuid(4),photoId=uuid(5),socialPhotoId=uuid(6);
const grant={businessId,accountId,role:'owner'},row={businessId,accountId,ready:true},mapping={applied:true,businessId,accountId,reviewBusinessId:businessId,socialBusinessId:socialId};
const secret='test-secret-only-0000000000000000000000000';
function fixture({plan='complete',change=false,wrongMapping=false,foreign=false}={}){
 let calls=[],checks=0;
 const repo=createSourceRepository({secret,hubRepository:{readAuthorized:async()=>({grant,row})},resolveEntitlement:async()=>({verified:true,accountId,plan:change&&++checks>2?'none':plan}),fetcher:async(url,opts)=>{
  const b=JSON.parse(opts.body);calls.push(b);
  assert.equal(opts.headers['x-localdino-media-signature'],createHmac('sha256',secret).update('localdino:media-gateway:v1:'+opts.body).digest('hex'));
  const isReview=b.source==='review';
  return Response.json({grant,mapping:wrongMapping&&!isReview?{...mapping,socialBusinessId:uuid(7)}:mapping,rows:[isReview?{id:photoId,business_id:foreign?socialId:businessId,source:'drive',drive_file_id:'same'}:{id:socialPhotoId,business_id:socialId,provider:'google_drive',provider_file_id:'same',mime_type:'image/jpeg',title:'Photo',review_status:'unreviewed',consent_status:'unknown'}],nextCursor:null});
 }});
 return {repo,calls,media:makeMedia(repo)};
}
test('full library reads both sources and dedupes; no source private IDs in client DTO',async()=>{const {media,calls}=fixture();const r=await media.list({userId,businessId});assert.equal(calls.length,2);assert.equal(r.assets.length,1);assert.equal(r.assets[0].reuseAllowed,false);assert.equal(JSON.stringify(r).includes('same'),false);});
test('review picker excludes unverified cross-product rights',async()=>{const {media}=fixture({plan:'review_basic'});assert.equal((await media.list({userId,businessId,product:'review'})).assets.length,0);});
test('no qualifying plan never requests source',async()=>{const {media,calls}=fixture({plan:'none'});await assert.rejects(media.list({userId,businessId}),{status:403});assert.equal(calls.length,0);});
test('entitlement revoked midread fails before response',async()=>{const {media}=fixture({change:true});await assert.rejects(media.list({userId,businessId}),{status:403});});
test('mapping changes and foreign rows fail closed',async()=>{for(const options of [{wrongMapping:true},{foreign:true}])await assert.rejects(fixture(options).media.list({userId,businessId}),{status:503});});
