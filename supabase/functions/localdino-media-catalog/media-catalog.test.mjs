import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCatalog,catalog,photoUrl} from './media-catalog.mjs';
const root='https://eejhvgjkvtfoudyzdgzd.supabase.co';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', acct='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', user='cccccccc-cccc-cccc-cccc-cccccccccccc', socialId='dddddddd-dddd-dddd-dddd-dddddddddddd', row='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', row2='ffffffff-ffff-ffff-ffff-ffffffffffff';
const secret='x'.repeat(40), now=()=>1700000000000;
const review=[{id:row,business_id:id,source:'drive',drive_file_id:'ABCDEFGHIJK',url:root+'/storage/v1/object/public/post-photos/example.jpg',topic:'Service'}];
const social=[{id:row2,business_id:socialId,provider:'google_drive',provider_file_id:'ABCDEFGHIJK',title:'Same photo',mime_type:'image/jpeg',service:'Service'}];
test('same Drive file deduplicated, original remains, unverified provenance',()=>{const a=catalog(review,social,{review:true,social:true});assert.equal(a.length,1);assert.equal(a[0].preview,review[0].url);assert.deepEqual(a[0].libraries,['Review Dino','Social Dino']);assert.equal(a[0].origin,'unknown');});
test('invalid preview excluded; no arbitrary URL',()=>{for(const u of ['https://evil.example/a','https://eejhvgjkvtfoudyzdgzd.supabase.co.evil.test/storage/v1/object/public/post-photos/a',root+'/storage/v1/object/public/other/a'])assert.equal(photoUrl(u),null);assert.equal(catalog([{...review[0],url:'https://evil.example'}],[],{review:true}).length,0);});
test('Review-only excludes Social videos and uncleared photos',()=>{assert.equal(catalog(review,[...social,{...social[0],mime_type:'video/mp4'}],{review:true,social:false}).length,1);});
async function request({signed=true,plan='agency',mapped=true,forbidden=false,socialFail=false,role='owner',operation=null,ready=true,rowMissing=false}={}){
 let socialCalls=0,photoCalls=0,writes=0;
 const fetcher=async(url,opts)=>{
  const u=new URL(url);let payload;
  if(u.pathname.endsWith('ld_hub_read'))payload=forbidden?{}:{grant:{businessId:id,accountId:acct,role},row:rowMissing?null:{ready,businessId:id,accountId:acct}};
  else if(u.pathname.endsWith('/users/'+user))payload={id:user,email:'verified@example.test',email_confirmed_at:'2026'};
  else if(u.pathname.endsWith('localdino_resolve_entitlements')){assert.equal(JSON.parse(opts.body).p_account,acct);payload={verified:true,plan,account_id:acct,modules:{review:plan!=='social'&&plan!=='none',advanced:['review_pro','complete','agency'].includes(plan),social:plan==='agency'||plan==='social'||plan==='complete'}};}
  else if(u.pathname.endsWith('local_dino_account_business')){assert.equal(u.searchParams.get('login_user_id'),'eq.'+user);payload=mapped?[{review_account_id:acct,review_business_id:id,social_business_id:socialId}]:[];}
  else if(u.pathname.endsWith('local_dino_media_labels')){if(opts.method==='POST'){writes++;assert.equal(JSON.parse(opts.body).business_id,id);}payload=[];}
  else if(u.pathname.endsWith('/businesses'))payload=[{owner_id:user}];
  else if(u.pathname.includes('/storage/v1/object/post-photos/')){writes++;assert.ok(u.pathname.includes('/'+id+'/shared-'));payload={};}
  else if(u.pathname.endsWith('ld_media_register_upload')){writes++;const b=JSON.parse(opts.body);assert.equal(b.p_account,acct);assert.equal(b.p_business,id);payload={};}
  else if(u.pathname.endsWith('photo_library')){photoCalls++;assert.equal(u.searchParams.get('business_id'),'eq.'+id);payload=review;}
  else if(u.pathname.endsWith('media-source')){socialCalls++;assert.equal(JSON.parse(opts.body).businessId,socialId);if(socialFail)return new Response('',{status:503});payload={rows:social,nextCursor:null};}
  else throw Error('unexpected URL');
  return new Response(JSON.stringify(payload));
 };
 const body=JSON.stringify({v:operation?2:1,iat:1700000000,exp:1700000030,jti:row,userId:user,businessId:id,...operation});
 const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode('localdino:catalog:v1:'+body))).toString('hex');
 const r=await createCatalog({url:root,key:'service',secret,fetcher,now})(new Request('https://example.test',{method:'POST',headers:{'x-localdino-media-signature':signed?signature:'0'.repeat(64)},body}));
 return {status:r.status,body:await r.json(),socialCalls,photoCalls,writes};
}
test('invalid HMAC and membership denied before accessing media',async()=>{for(const opts of [{signed:false},{forbidden:true}]){const r=await request(opts);assert.ok([401,404].includes(r.status));assert.equal(r.socialCalls+r.photoCalls,0);}});
test('unsubscribed denied, Review-only returns only eligible photos',async()=>{const r=await request({plan:'none'});assert.equal(r.status,403);assert.equal(r.photoCalls,0);const p=await request({plan:'review_basic'});assert.equal(p.status,200);assert.equal(p.socialCalls,1);assert.equal(p.body.permissions.edit,false);});
test('unmapped business remains separate; linked agency deduplicates',async()=>{const unmapped=await request({mapped:false});assert.equal(unmapped.body.mapped,false);assert.equal(unmapped.socialCalls,0);const r=await request();assert.equal(r.status,200);assert.equal(r.socialCalls,1);assert.equal(r.body.assets.length,1);});
test('Social failure reported, Review source remains',async()=>{const r=await request({socialFail:true});assert.equal(r.body.socialError,true);assert.equal(r.body.assets.length,1);});

test('Social public preview and strict photo clearance; origin labels override without changing rights',()=>{const safe={...social[0],provider:'ghl_media',preview:'https://files.leadconnectorhq.com/safe.jpg',reviewReady:true,origin:'stock'};const a=catalog([], [safe,{...safe,id:row,preview:'https://evil.test/a'}], {review:true,social:false},[{asset_ref:'social:'+row2,origin:'real',service_tags:['Plumbing']}]);assert.equal(a.length,1);assert.equal(a[0].origin,'real');assert.equal(a[0].reviewReady,true);assert.equal(a[0].preview,safe.preview);});
test('classification writes only with Social edit role and exact scoped asset',async()=>{const operation={op:'label',assetId:'review:'+row,origin:'ai',services:['Service']};for(const x of [{plan:'review_pro'},{role:'member'}]){const r=await request({...x,operation});assert.equal(r.status,403);assert.equal(r.writes,0);}const r=await request({operation});assert.equal(r.status,200);assert.equal(r.writes,1);const bad=await request({operation:{...operation,assetId:'review:'+row2}});assert.equal(bad.status,404);assert.equal(bad.writes,0);});
test('upload blocks missing consent, Basic, non-JPEG; authorized write uses exact business',async()=>{const op={op:'upload',origin:'real',service:'Service',data:Buffer.from([255,216,255,217]).toString('base64'),confirm:true};for(const [o,p] of [[{...op,confirm:false},'agency'],[op,'review_basic'],[{...op,data:'YWJjZA=='},'agency']]){const r=await request({plan:p,mapped:false,operation:o});assert.ok([400,403].includes(r.status));assert.equal(r.writes,0);}const r=await request({mapped:false,operation:op});assert.equal(r.status,200);assert.equal(r.writes,2);const linked=await request({operation:op});assert.equal(linked.status,409);assert.equal(linked.writes,0);});
test('exact selection of native Review photo and rejection of Social without clearance',async()=>{const r=await request({operation:{op:'select',assetId:'review:'+row}});assert.equal(r.status,200);assert.equal(r.body.asset.id,'review:'+row);const q=await request({operation:{op:'select',assetId:'social:'+row2}});assert.equal(q.status,403);});
test('Review-entitled users can browse and select photos before shared setup is ready',async()=>{for(const opts of [{ready:false,mapped:false,plan:'review_basic'},{rowMissing:true,mapped:true,plan:'review_pro'}]){const listed=await request(opts);assert.equal(listed.status,200);assert.equal(listed.body.profileReady,false);assert.equal(listed.body.permissions.edit,false);assert.equal(listed.body.assets.length,1);assert.equal(listed.photoCalls,1);assert.equal(listed.socialCalls,0);const selected=await request({...opts,operation:{op:'select',assetId:'review:'+row}});assert.equal(selected.status,200);assert.equal(selected.body.asset.id,'review:'+row);}});
test('writes stay blocked and Social-only or ungranted users cannot read a not-ready catalog',async()=>{const write=await request({ready:false,mapped:false,operation:{op:'upload',origin:'real',service:'Service',data:Buffer.from([255,216,255,217]).toString('base64'),confirm:true}});assert.equal(write.status,403);assert.equal(write.writes,0);const label=await request({ready:false,operation:{op:'label',assetId:'review:'+row,origin:'ai',services:['Service']}});assert.equal(label.status,403);assert.equal(label.writes,0);const socialOnly=await request({ready:false,plan:'social'});assert.equal(socialOnly.status,404);assert.equal(socialOnly.photoCalls,0);const ungranted=await request({ready:false,forbidden:true,plan:'review_basic'});assert.equal(ungranted.status,404);assert.equal(ungranted.photoCalls,0);});
test('ready Social businesses keep the existing catalog permissions',async()=>{const r=await request();assert.equal(r.status,200);assert.equal(r.body.profileReady,true);assert.equal(r.body.permissions.edit,true);assert.equal(r.socialCalls,1);});
const jpegOp={op:'upload',origin:'real',service:'Service',data:Buffer.from([255,216,255,217]).toString('base64'),confirm:true};
test('DD-24: Review Pro can upload photos; Basic cannot; classify and crop stay Social-only',async()=>{
 for(const mapped of [false,true]){
  const pro=await request({plan:'review_pro',mapped,operation:jpegOp});assert.equal(pro.status,200);assert.equal(pro.writes,2);
  const basic=await request({plan:'review_basic',mapped,operation:jpegOp});assert.equal(basic.status,403);assert.equal(basic.writes,0);
 }
 const complete=await request({plan:'complete',mapped:false,operation:jpegOp});assert.equal(complete.status,200);
 const member=await request({plan:'review_pro',role:'member',mapped:false,operation:jpegOp});assert.equal(member.status,403);assert.equal(member.writes,0);
 const notReady=await request({plan:'review_pro',ready:false,mapped:false,operation:jpegOp});assert.equal(notReady.status,403);assert.equal(notReady.writes,0);
 const linkedSocial=await request({plan:'agency',mapped:true,operation:jpegOp});assert.equal(linkedSocial.status,409);
 for(const operation of [{op:'label',assetId:'review:'+row,origin:'ai',services:['Service']},{op:'bytes',assetId:'review:'+row}]){const r=await request({plan:'review_pro',mapped:false,operation});assert.equal(r.status,403);assert.equal(r.writes,0);}
 const list=await request({plan:'review_pro',mapped:false});assert.equal(list.body.permissions.upload,true);assert.equal(list.body.permissions.edit,false);
 const basicList=await request({plan:'review_basic',mapped:false});assert.equal(basicList.body.permissions.upload,false);
 const socialList=await request({plan:'agency'});assert.equal(socialList.body.permissions.upload,true);assert.equal(socialList.body.permissions.edit,true);
});

test('only linked editors receive the scoped native uploader destination',async()=>{const a=await request();assert.equal(a.body.socialBusinessId,socialId);for(const opts of [{plan:'review_pro'},{mapped:false},{role:'member'},{ready:false}]){const r=await request(opts);assert.equal(r.body.socialBusinessId,null);}});
