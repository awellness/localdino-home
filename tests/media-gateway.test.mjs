import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createMediaGateway} from '../supabase/functions/localdino-media/media-gateway.mjs';
const uuid=n=>String(n).repeat(8)+'-1111-4111-8111-111111111111';
const user=uuid(1),biz=uuid(2),account=uuid(3),social=uuid(4),asset=uuid(5);
const secret='test-secret-only-0000000000000000000000000',t=1700000000,root='https://eejhvgjkvtfoudyzdgzd.supabase.co';
const grant={businessId:biz,accountId:account,role:'owner'},row={businessId:biz,accountId:account,ready:true},mapping={review_business_id:biz,review_account_id:account,social_business_id:social};
const data={v:1,iat:t,exp:t+30,jti:asset,userId:user,businessId:biz,cursor:null,limit:1,source:'review'};
async function go({body=data,signature,scope={grant,row},maps=[mapping],nativeRows,sourceResponse}={}){
 let calls=[];
 const gateway=createMediaGateway({url:root,key:'test-key',secret,now:()=>t*1000,fetcher:async(url,opts)=>{
  calls.push({url,opts});
  if(url.includes('/rpc/ld_hub_read'))return Response.json(scope);
  if(url.includes('/local_dino_account_business?'))return Response.json(maps);
  if(url.includes('/photo_library?'))return Response.json(nativeRows??[{id:asset,business_id:biz,source:'drive',drive_file_id:'same-drive',url:'private'}]);
  if(url.startsWith('https://appsocial.localdino.com/'))return Response.json(sourceResponse??{rows:[{id:asset,business_id:social,provider:'google_drive',provider_file_id:'same-drive',web_url:'private'}],nextCursor:asset});
  throw Error('unexpected');
 }});
 const raw=JSON.stringify(body),sig=signature??createHmac('sha256',secret).update('localdino:media-gateway:v1:'+raw).digest('hex');
 const res=await gateway(new Request('https://test.invalid',{method:'POST',headers:{'content-type':'application/json','x-localdino-media-signature':sig},body:raw}));
 return {status:res.status,result:await res.json(),calls};
}
test('review reader checks live membership and exact crosswalk; no locators other than private dedup ID',async()=>{const r=await go();assert.equal(r.status,200);assert.equal(r.calls.length,3);assert.equal(JSON.parse(r.calls[0].opts.body).p_user,user);assert.equal(new URL(r.calls[1].url).searchParams.get('login_user_id'),'eq.'+user);assert.equal(new URL(r.calls[2].url).searchParams.get('business_id'),'eq.'+biz);assert.equal('url' in r.result.rows[0],false);});
test('social reader derives target from mapping and re-signs scoped request',async()=>{const r=await go({body:{...data,source:'social'}});const q=r.calls[2];assert.equal(JSON.parse(q.opts.body).businessId,social);assert.equal(q.opts.headers['x-localdino-media-signature'],createHmac('sha256',secret).update('localdino:media-source:social:v1:'+q.opts.body).digest('hex'));assert.equal(r.status,200);assert.equal('web_url' in r.result.rows[0],false);});
test('bad signature never reaches DB',async()=>{const r=await go({signature:'0'.repeat(64)});assert.equal(r.status,401);assert.equal(r.calls.length,0);});
test('expired request never reaches DB',async()=>{const r=await go({body:{...data,iat:t-30,exp:t}});assert.equal(r.status,401);assert.equal(r.calls.length,0);});
test('no verified live membership fails before mapping',async()=>{for(const scope of [null,{grant:{...grant,businessId:social},row},{grant,row:{...row,ready:false}}]){const r=await go({scope});assert.equal(r.status,404);assert.equal(r.calls.length,1);}});
test('unmapped or ambiguous account fails before native media',async()=>{for(const maps of [[],[mapping,mapping],[{...mapping,review_account_id:social}]]){const r=await go({maps});assert.equal(r.status,409);assert.equal(r.calls.length,2);}});
test('foreign native rows are rejected',async()=>{const r=await go({nativeRows:[{id:asset,business_id:social}]});assert.equal(r.status,503);});
test('foreign Social rows rejected',async()=>{const r=await go({body:{...data,source:'social'},sourceResponse:{rows:[{id:asset,business_id:biz}],nextCursor:asset}});assert.equal(r.status,503);});
