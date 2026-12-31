'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const emailCode=require('./api/auth/email-code');

function response(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(s){this.code=s;return this},json(b){this.body=b;return this},end(){}}}

function jsonResponse(status,body){
  return {ok:status>=200&&status<300,status,json:async()=>body};
}

async function invoke(fetchImpl,{email='user@example.com',logs}={}){
  const priorFetch=global.fetch;
  const priorUrl=process.env.SUPABASE_AUTH_URL;
  const priorKey=process.env.SUPABASE_AUTH_PUBLISHABLE_KEY;
  const priorError=console.error;
  process.env.SUPABASE_AUTH_URL='https://auth.example.test';
  process.env.SUPABASE_AUTH_PUBLISHABLE_KEY='test-publishable-key';
  global.fetch=fetchImpl;
  console.error=(...args)=>{if(logs)logs.push(args.map(String).join(' '));};
  const r=response();
  try{
    await emailCode({method:'POST',body:{email}},r);
    return r;
  }finally{
    global.fetch=priorFetch;
    console.error=priorError;
    if(priorUrl===undefined)delete process.env.SUPABASE_AUTH_URL;else process.env.SUPABASE_AUTH_URL=priorUrl;
    if(priorKey===undefined)delete process.env.SUPABASE_AUTH_PUBLISHABLE_KEY;else process.env.SUPABASE_AUTH_PUBLISHABLE_KEY=priorKey;
  }
}

function assertNeutral(r){
  assert.equal(r.code,200);
  assert.deepEqual(r.body,{ok:true});
}

test('OTP 200 returns the same neutral success body',async()=>{
  const r=await invoke(async()=>jsonResponse(200,{}));
  assertNeutral(r);
});

test('OTP 422 signup_disabled returns the same neutral success body',async()=>{
  const r=await invoke(async()=>jsonResponse(422,{code:422,error_code:'signup_disabled',msg:'Signups not allowed for otp'}));
  assertNeutral(r);
});

test('OTP 422 otp_disabled returns the same neutral success body',async()=>{
  const r=await invoke(async()=>jsonResponse(422,{code:422,error_code:'otp_disabled',msg:'OTP is disabled'}));
  assertNeutral(r);
});

test('other OTP 422 returns the same neutral success body',async()=>{
  const r=await invoke(async()=>jsonResponse(422,{code:422,error_code:'validation_failed',msg:'Unable to process'}));
  assertNeutral(r);
});

test('OTP 429 keeps the existing rate-limit status and message',async()=>{
  const r=await invoke(async()=>jsonResponse(429,{error_code:'over_request_rate_limit',msg:'Too many requests'}));
  assert.equal(r.code,429);
  assert.deepEqual(r.body,{error:'Could not send a code. Please try again shortly.'});
});

test('OTP 500 returns the same neutral success body',async()=>{
  const r=await invoke(async()=>jsonResponse(500,{msg:'upstream unavailable'}));
  assertNeutral(r);
});

test('OTP network failure returns the same neutral success body',async()=>{
  const r=await invoke(async()=>{throw Error('fetch failed')});
  assertNeutral(r);
});

test('OTP logs record sanitized upstream status and code without email, tokens, keys, or body',async()=>{
  const logs=[];
  const email='secret.user@example.com';
  const token='secret-access-token-value';
  const key='test-publishable-key';
  const body={code:422,error_code:'signup_disabled',msg:'Signups not allowed for otp '+email,access_token:token,apikey:key};
  const r=await invoke(async(url,opts)=>{
    assert.equal(String(url),'https://auth.example.test/auth/v1/otp');
    assert.equal(JSON.parse(opts.body).email,email);
    return jsonResponse(422,body);
  },{email,logs});
  assertNeutral(r);
  const text=logs.join('\n');
  assert.match(text,/email-code upstream status=422 code=signup_disabled/);
  assert.equal(text.includes(email),false);
  assert.equal(text.includes(token),false);
  assert.equal(text.includes(key),false);
  assert.equal(text.includes('Signups not allowed'),false);
  assert.equal(text.includes(JSON.stringify(body)),false);
});
