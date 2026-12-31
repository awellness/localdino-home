'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createPostgrestRepository}=require('../api/_lib/hub-postgrest');
const {IDs}=require('./hub-fixture');
const url='https://example.supabase.co',key='fictional-server-key';
test('RPC transport uses only fixed method and private configured URL, verified IDs and revision',async()=>{
 let call;const repo=createPostgrestRepository({url,key,fetcher:async(u,o)=>{call={u,o};return {ok:true,json:async()=>({grant:{},row:{}})};}});
 await repo.commitAuthorized({userId:IDs.owner,businessId:IDs.a,accountId:IDs.account,revision:'1',changes:{name:'Example'}});
 assert.equal(call.u,url+'/rest/v1/rpc/ld_hub_commit');assert.equal(call.o.redirect,'error');
 assert.deepEqual(JSON.parse(call.o.body),{p_user:IDs.owner,p_business:IDs.a,p_account:IDs.account,p_revision:'1',p_changes:{name:'Example'}});
});
test('transport never queries untrusted host or malformed IDs',async()=>{
 assert.throws(()=>createPostgrestRepository({url:'https://evil.test',key}));let calls=0;const repo=createPostgrestRepository({url,key,fetcher:async()=>{calls++;}});
 await assert.rejects(repo.listAuthorized('not-uuid'),{status:400});assert.equal(calls,0);
});
test('conflicts and database errors are mapped without exposing DB response details',async()=>{
 const repo=createPostgrestRepository({url,key,fetcher:async()=>({ok:true,json:async()=>({error:'sync_pending',private:'do not expose'})})});
 await assert.rejects(repo.readAuthorized({userId:IDs.owner,businessId:IDs.a}),{status:409,message:/previous product/});
 const unavailable=createPostgrestRepository({url,key,fetcher:async()=>({ok:false})});
 await assert.rejects(unavailable.listAuthorized(IDs.owner),{status:503});
});
test('setup and adopt RPCs use fixed names and verified IDs',async()=>{
 const calls=[];const repo=createPostgrestRepository({url,key,fetcher:async(u,o)=>{calls.push({u,o});return {ok:true,json:async()=>({state:'complete'})};}});
 await repo.setupState(IDs.owner);
 await repo.adoptExistingBusiness({userId:IDs.owner,businessId:IDs.a});
 assert.equal(calls[0].u,url+'/rest/v1/rpc/ld_hub_setup_state');
 assert.equal(calls[1].u,url+'/rest/v1/rpc/ld_hub_adopt_existing_business');
 assert.deepEqual(JSON.parse(calls[1].o.body),{p_user:IDs.owner,p_business:IDs.a});
});
