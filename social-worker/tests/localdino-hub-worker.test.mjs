import test from 'node:test';
import assert from 'node:assert/strict';
import {createHubWorker,startHubWorker} from '../localdino-hub-worker.mjs';
import {workerGateway} from '../../supabase/functions/localdino-hub-worker/worker-gateway.mjs';
const secret='fake-test-only-shared-secret-123456789';
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',lease='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',target='cccccccc-cccc-4ccc-cccc-cccccccccccc';
const patch={business_description:'updated'},claim={state:'claimed',jobId:id,lease,targetId:target,expected:{business_description:'old'},patch};
const time=()=>1700000000000;
function fixture({claimed=claim,valid=true,result={state:'synced',applied:patch},fail=false,tamper=false}={}){
 const calls=[];
 const gateway=workerGateway({secret,url:'https://eejhvgjkvtfoudyzdgzd.supabase.co',key:'fake-review-key',now:time,fetcher:async(url,o)=>{
  const rpc=url.split('/').at(-1),args=JSON.parse(o.body);calls.push({rpc,args});
  if(rpc==='ld_hub_next_review')return Response.json({state:'synced'});
  if(rpc==='ld_hub_claim_social')return Response.json(claimed);
  if(rpc==='ld_hub_verify_social_lease')return Response.json(valid);
  if(rpc==='ld_hub_finish_social')return Response.json({state:args.p_state});
  throw Error('Unexpected RPC');
 }});
 const worker=createHubWorker({secret,socialUrl:'https://txlnukbrksrqctydpawt.supabase.co',socialKey:'sb_secret_fake',now:time,fetcher:async(url,o)=>{
  if(url.includes('functions/v1/'))return gateway(new Request(url,tamper?{...o,body:o.body.replace('review','claim')}:o));
  assert.equal(url,'https://txlnukbrksrqctydpawt.supabase.co/rest/v1/rpc/ld_hub_social_cas');
  assert.equal(o.headers.apikey,'sb_secret_fake');assert.equal(o.headers.authorization,undefined);
  calls.push({rpc:'social_cas',args:JSON.parse(o.body)});
  if(fail)throw Error('network lost');return Response.json(result);
 }});
 return {worker,calls,gateway};
}
test('worker uses signed fixed gateway, verifies lease, applies exact target, finishes receipt',async()=>{const {worker,calls}=fixture();assert.deepEqual(await worker.tick(),{state:'synced'});assert.deepEqual(calls.map(x=>x.rpc),['ld_hub_next_review','ld_hub_claim_social','ld_hub_verify_social_lease','social_cas','ld_hub_finish_social']);assert.deepEqual(calls[3].args,{p_target:target,p_expected:claim.expected,p_patch:patch});assert.deepEqual(calls[4].args.p_applied,patch);});
test('idle does not touch Social',async()=>{const {worker,calls}=fixture({claimed:{state:'idle'}});assert.equal((await worker.tick()).state,'idle');assert.equal(calls.length,2);});
test('revoked or expired lease fails closed without Social write',async()=>{const {worker,calls}=fixture({valid:false});assert.equal((await worker.tick()).state,'lease_invalid');assert.equal(calls.length,3);});
test('wrong receipt treated as failed, not success',async()=>{const {worker,calls}=fixture({result:{state:'synced',applied:{}}});assert.equal((await worker.tick()).state,'failed');assert.equal(calls.at(-1).args.p_state,'failed');});
test('network loss is retryable',async()=>{const {worker,calls}=fixture({fail:true});assert.equal((await worker.tick()).state,'failed');assert.equal(calls.at(-1).args.p_state,'failed');});
test('actual native conflict preserved',async()=>{const {worker}=fixture({result:{state:'conflict'}});assert.equal((await worker.tick()).state,'conflict');});
test('unsigned and tampered requests denied',async()=>{const {gateway,worker,calls}=fixture({tamper:true});assert.equal((await gateway(new Request('https://example.test',{method:'POST',body:'{}'}))).status,401);await assert.rejects(worker.tick());assert.equal(calls.length,0);});
test('unsafe target shape refused',async()=>{const {worker,calls}=fixture({claimed:{...claim,patch:{automation:true},expected:{automation:false}}});await assert.rejects(worker.tick());assert.equal(calls.length,2);});
test('worker disabled by default',()=>{assert.equal(startHubWorker({}),null);});
