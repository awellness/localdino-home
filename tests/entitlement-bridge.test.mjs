import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {createBridge} from '../supabase/functions/localdino-hub/bridge.mjs';
const secret='fixture-secret-'.repeat(4),url='https://eejhvgjkvtfoudyzdgzd.supabase.co',user=randomUUID(),clock=Date.now();
let calls=[],mode='valid';
const bridge=createBridge({secret,url,key:'fixture-service-key',now:()=>clock,fetcher:async (path,init)=>{
 calls.push([path,init]);
 if(path.includes('/auth/v1/admin/users/'))return Response.json({id:mode==='wrong'?randomUUID():user,email:'Fixture@Example.invalid',email_confirmed_at:mode==='unconfirmed'?null:'2026-01-01'});
 return Response.json({verified:true,plan:'review_pro',modules:{review:true,advanced:true,social:false,blog:false}});
}});
function request({bad=false,operation='entitlements',args={p_user:user}}={}){
 const iat=Math.floor(clock/1000),raw=JSON.stringify({v:1,iat,exp:iat+30,jti:randomUUID(),operation,args});
 const signature=bad?'0'.repeat(64):createHmac('sha256',secret).update('localdino:hub:v1:'+raw).digest('hex');
 return new Request(url,{method:'POST',headers:{'content-type':'application/json','x-localdino-hub-signature':signature},body:raw});
}
let r=await bridge(request());assert.equal(r.status,200);assert.equal((await r.json()).plan,'review_pro');assert.equal(calls.length,2);assert.equal(JSON.parse(calls[1][1].body).p_email,'fixture@example.invalid');
calls=[];r=await bridge(request({bad:true}));assert.equal(r.status,401);assert.equal(calls.length,0);
calls=[];mode='wrong';r=await bridge(request());assert.equal(r.status,403);assert.equal(calls.length,1);
calls=[];mode='unconfirmed';r=await bridge(request());assert.equal(r.status,403);assert.equal(calls.length,1);
calls=[];mode='valid';r=await bridge(request({args:{p_user:user,p_email:'other@example.invalid'}}));assert.equal(r.status,400);assert.equal(calls.length,0);
calls=[];r=await bridge(request({operation:'list'}));assert.equal(r.status,200);assert.ok(calls[0][0].endsWith('/rpc/ld_hub_list'));
console.log('PASS: signed account entitlement gateway, identity binding, spoofed identity, unconfirmed, unauthorized and existing list route');
