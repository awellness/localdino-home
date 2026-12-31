'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {createBridgeRepository}=require('../api/_lib/hub-bridge');
const secret='test-only-not-production-secret-123456789';
const user='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',business='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const time=()=>1700000000000;
async function fixture(writeEnabled=false,transform=x=>x){
 const {createBridge}=await import('../supabase/functions/localdino-hub/bridge.mjs');
 const calls=[];
 const handler=createBridge({secret,url:'https://eejhvgjkvtfoudyzdgzd.supabase.co',key:'fake-key',now:time,writeEnabled,fetcher:async(url,opts)=>{calls.push({url,...opts});return Response.json(url.endsWith('ld_hub_list')?[]:{grant:{}});}});
 const repo=createBridgeRepository({secret,now:time,fetcher:(url,opts)=>handler(new Request(url,transform(opts)))});
 return {repo,calls,handler};
}
const commit={userId:user,businessId:business,accountId:user,revision:'1',changes:{name:'New'}};
test('signed session-derived list calls only fixed RPC',async()=>{const {repo,calls}=await fixture();assert.deepEqual(await repo.listAuthorized(user),[]);assert.equal(calls.length,1);assert.deepEqual(JSON.parse(calls[0].body),{p_user:user});assert.match(calls[0].url,/ld_hub_list$/);});
test('signed read binds user and selected business',async()=>{const {repo,calls}=await fixture();await repo.readAuthorized({userId:user,businessId:business});assert.deepEqual(JSON.parse(calls[0].body),{p_user:user,p_business:business});});
test('tampering rejected before RPC',async()=>{const {repo,calls}=await fixture(false,o=>({...o,body:o.body.replace(business,user)}));await assert.rejects(repo.readAuthorized({userId:user,businessId:business}));assert.equal(calls.length,0);});
test('unsigned request rejected',async()=>{const {handler,calls}=await fixture();const r=await handler(new Request('https://example.com',{method:'POST',body:'{}'}));assert.equal(r.status,401);assert.equal(calls.length,0);});
test('expired signed request rejected',async()=>{const {handler,calls}=await fixture();const repo=createBridgeRepository({secret,now:()=>time()-31000,fetcher:(u,o)=>handler(new Request(u,o))});await assert.rejects(repo.listAuthorized(user));assert.equal(calls.length,0);});
test('arbitrary RPC name rejected even when signed',async()=>{const {handler,calls}=await fixture();const body=JSON.stringify({v:1,iat:1700000000,exp:1700000030,jti:user,operation:'delete_all',args:{p_user:user}});const signature=createHmac('sha256',secret).update('localdino:hub:v1:'+body).digest('hex');const r=await handler(new Request('https://example.com',{method:'POST',headers:{'content-type':'application/json','x-localdino-hub-signature':signature},body}));assert.equal(r.status,400);assert.equal(calls.length,0);});
test('write gate rejects valid commit before RPC',async()=>{const {repo,calls}=await fixture();await assert.rejects(repo.commitAuthorized(commit));assert.equal(calls.length,0);});
test('explicit write enable only calls revision-bound commit',async()=>{const {repo,calls}=await fixture(true);await repo.commitAuthorized(commit);assert.equal(calls.length,1);assert.match(calls[0].url,/ld_hub_commit$/);assert.equal(JSON.parse(calls[0].body).p_revision,'1');});
test('invalid login ID rejected by client before transport',async()=>{const {repo,calls}=await fixture();await assert.rejects(repo.listAuthorized('bad'));assert.equal(calls.length,0);});
test('setup state is a signed read and adopt is write-gated',async()=>{
 const read=await fixture();
 await read.repo.setupState(user);
 assert.match(read.calls[0].url,/ld_hub_setup_state$/);
 const blocked=await fixture();
 await assert.rejects(blocked.repo.adoptExistingBusiness({userId:user,businessId:business}));
 assert.equal(blocked.calls.length,0);
 const open=await fixture(true);
 await open.repo.adoptExistingBusiness({userId:user,businessId:business});
 assert.match(open.calls[0].url,/ld_hub_adopt_existing_business$/);
});
test('live pilot signed gateway blocks logo replacement',async()=>{const {repo,calls}=await fixture(true);await assert.rejects(repo.commitAuthorized({...commit,changes:{logoAssetId:null}}),{status:403});assert.equal(calls.length,0);});
