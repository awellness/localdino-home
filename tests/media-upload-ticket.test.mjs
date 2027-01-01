import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac} from 'node:crypto';
import {createCatalog} from '../supabase/functions/localdino-media-catalog/media-catalog.mjs';
const root='https://eejhvgjkvtfoudyzdgzd.supabase.co',id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',acct='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',user='cccccccc-cccc-cccc-cccc-cccccccccccc',social='dddddddd-dddd-dddd-dddd-dddddddddddd',row='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',secret='x'.repeat(40);
const upload={op:'upload_ticket',fileName:'photo.jpg',mime:'image/jpeg',size:100,sha256:'a'.repeat(64),kind:'photo',origin:'real',service:'Service',confirm:true,noPeople:true,ownRecording:false};
async function run(op,{mapped=true,plan='agency',role='owner',already=false}={}){
 let writes=0;
 const fetcher=async(url,opts)=>{const u=new URL(url);let data;
 if(u.pathname.endsWith('ld_hub_read'))data={grant:{businessId:id,accountId:acct,role},row:{ready:true,businessId:id,accountId:acct}};
 else if(u.pathname.endsWith('/users/'+user))data={id:user,email:'owner@example.test',email_confirmed_at:'yes'};
 else if(u.pathname.endsWith('localdino_resolve_entitlements'))data={verified:true,plan,account_id:acct,modules:{review:true,social:plan==='agency'}};
 else if(u.pathname.endsWith('local_dino_account_business'))data=mapped?[{review_account_id:acct,review_business_id:id,social_business_id:social}]:[];
 else if(u.pathname.endsWith('photo_library'))data=[{id:row,business_id:id,url:root+'/storage/v1/object/public/post-photos/test.jpg',topic:'Service'}];
 else if(u.pathname.endsWith('media-source'))data={rows:[],nextCursor:null};
 else if(u.pathname.endsWith('local_dino_media_labels')){if(opts.method==='POST'){writes++;assert.equal(JSON.parse(opts.body)[0].business_id,id);data=[];}else data=already?[{asset_ref:'review:'+row,origin:'ai',service_tags:[]}]:[];}
 else throw Error(u.pathname);return new Response(JSON.stringify(data));};
 const body=JSON.stringify({v:2,iat:1700000000,exp:1700000030,jti:row,userId:user,businessId:id,...op}),sig=createHmac('sha256',secret).update('localdino:catalog:v1:'+body).digest('hex');
 const r=await createCatalog({url:root,key:'test',secret,fetcher,now:()=>1700000000000})(new Request('https://example.test',{method:'POST',headers:{'x-localdino-media-signature':sig},body}));return {status:r.status,data:await r.json(),writes};
}
test('ticket binds exact native business, canonical identity, SHA, short expiry',async()=>{const r=await run(upload);assert.equal(r.status,200);const [p,s]=r.data.token.split('.'),b=JSON.parse(Buffer.from(p,'base64url'));assert.equal(b.businessId,social);assert.equal(b.userId,user);assert.equal(b.sha256,upload.sha256);assert.equal(b.exp-b.iat,120);assert.equal(s,createHmac('sha256',secret).update('localdino:media-upload:v1:'+p).digest('hex'));});
test('ticket denied for unlinked business, Basic, member, invalid file, missing consent',async()=>{for(const [op,opts,status] of [[upload,{mapped:false},409],[upload,{plan:'review_basic'},403],[upload,{role:'member'},403],[{...upload,mime:'text/html'},{},400],[{...upload,confirm:false},{},400]])assert.equal((await run(op,opts)).status,status);});
test('batch labels only unknown exact scoped assets, no consent change',async()=>{const op={op:'label_batch',assetIds:['review:'+row],origin:'ai'};const r=await run(op);assert.equal(r.status,200);assert.equal(r.writes,1);assert.equal((await run(op,{already:true})).status,409);assert.equal((await run({...op,assetIds:['review:'+id]})).status,409);assert.equal((await run(op,{plan:'review_basic'})).status,403);});
test('DD-24: Review Pro cannot get a native Social upload ticket (native endpoint needs Social)',async()=>{assert.equal((await run(upload,{plan:'review_pro'})).status,403);});
