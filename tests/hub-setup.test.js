'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeHub,setupCodeFor}=require('../api/_lib/hub-domain');
const {makeHandler}=require('../api/_lib/hub-http');
const {normalizeSetup,statusFor,friendlyFor,codeFromError}=require('../api/_lib/hub-setup');
const {fixture,IDs}=require('./hub-fixture');
const {setupView,codeFromFailure,mount,createHttpAdapter}=require('../business-hub');

function call(handler,req){const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(b){this.body=b;return this;}};return Promise.resolve(handler(req,response)).then(()=>response);}
const req=(over={})=>({method:'GET',query:{businessId:IDs.a},headers:{origin:'https://localdino.com','content-type':'application/json'},session:{sub:IDs.owner},...over});

test('setup state mapping uses stable machine codes and HTTP statuses',()=>{
 assert.equal(statusFor('not_signed_in'),401);
 assert.equal(statusFor('hub_unavailable'),503);
 assert.equal(statusFor('business_not_created'),409);
 assert.equal(statusFor('profile_missing'),409);
 assert.equal(statusFor('owner_approval_required'),409);
 assert.equal(statusFor('complete'),200);
 assert.equal(normalizeSetup({state:'complete',businessId:IDs.a,businessName:'Maple',social_mapping_missing:true}).social_mapping_missing,true);
 assert.equal(normalizeSetup({state:'nope'}).state,'hub_unavailable');
 assert.equal(setupCodeFor({role:'owner'},null),'profile_missing');
 assert.equal(setupCodeFor({role:'staff'},null),'owner_approval_required');
 assert.equal(setupCodeFor({role:'owner'},{ready:true}),'complete');
 assert.equal(codeFromError({status:401}),'not_signed_in');
 assert.match(friendlyFor('hub_unavailable'),/Temporarily unavailable, try again/);
});

test('owner auto-adopt creates a ready profile and is idempotent',async()=>{
 const f=fixture(),hub=makeHub(f.repo);
 f.rows.delete(IDs.b);
 f.grants.get(IDs.owner+':'+IDs.b).profileReady=false;
 const first=await hub.get(IDs.owner,IDs.b);
 assert.equal(first.profile.name,'Business 12');
 assert.equal(f.rows.get(IDs.b).ready,true);
 assert.equal(f.rows.get(IDs.b).setup_source,'adopt_existing_business');
 const second=await hub.adopt(IDs.owner,IDs.b);
 assert.equal(f.rows.get(IDs.b).revision,'1');
 assert.equal(second.state,'complete');
 const again=await hub.get(IDs.owner,IDs.b);
 assert.equal(again.revision,first.revision);
});

test('non-owner cannot adopt and sees owner approval instead of a dead end',async()=>{
 const f=fixture(),hub=makeHub(f.repo);
 f.rows.delete(IDs.a);
 f.grant(IDs.staff,IDs.a,IDs.account,'staff',{profileReady:false});
 await assert.rejects(hub.adopt(IDs.staff,IDs.a),{status:403});
 await assert.rejects(hub.get(IDs.staff,IDs.a),{status:409,code:'owner_approval_required'});
 assert.equal(f.rows.has(IDs.a),false);
});

test('HTTP handler returns distinct setup codes for signed-out, unavailable, missing profile and complete',async()=>{
 const f=fixture();
 const list=makeHandler({kind:'list',repository:f.repo,readSession:r=>r.session});
 const profile=makeHandler({kind:'profile',repository:f.repo,readSession:r=>r.session});
 assert.equal((await call(list,req({session:null}))).body.code,'not_signed_in');
 assert.equal((await call(makeHandler({kind:'list',repository:null,readSession:r=>r.session}),req())).body.code,'hub_unavailable');
 const listed=await call(list,req());
 assert.equal(listed.code,200);
 assert.equal(listed.body.setup.state,'complete');
 f.rows.delete(IDs.b);
 f.grants.get(IDs.owner+':'+IDs.b).profileReady=false;
 const adopted=await call(profile,req({query:{businessId:IDs.b}}));
 assert.equal(adopted.code,200);
 assert.equal(adopted.body.businessId,IDs.b);
 f.rows.delete(IDs.a);
 const staff=await call(profile,req({session:{sub:IDs.staff},query:{businessId:IDs.a}}));
 assert.equal(staff.code,409);
 assert.equal(staff.body.code,'owner_approval_required');
 assert.doesNotMatch(staff.body.error,/owner-approved setup before editing|not_ready|SQL|stack/i);
});

test('empty authorized list maps to business_not_created',async()=>{
 const f=fixture();
 f.repo.listAuthorized=async()=>[];
 f.repo.setupState=async()=>({state:'business_not_created'});
 const listed=await call(makeHandler({kind:'list',repository:f.repo,readSession:r=>r.session}),req());
 assert.equal(listed.body.setup.state,'business_not_created');
});

test('UI copy is friendly for every setup state and never exposes raw errors',()=>{
 assert.equal(setupView('business_not_created').action,'onboarding');
 assert.equal(setupView('profile_missing').title,'Setting up your shared profile');
 assert.equal(setupView('owner_approval_required').title,'Ask the business owner to finish setup');
 assert.equal(setupView('hub_unavailable').title,'Temporarily unavailable, try again');
 assert.equal(setupView('not_signed_in').action,'login');
 assert.equal(setupView('complete').title,'Shared business profile');
 assert.equal(codeFromFailure({status:401}),'not_signed_in');
 assert.equal(codeFromFailure({status:503,code:'hub_unavailable'}),'hub_unavailable');
 assert.doesNotMatch(JSON.stringify(setupView('profile_missing')),/Tidecast|Tidy|not_ready|409/);
});

function fakeRoot(){
 const nodes=[];
 const make=tag=>{
  const n={tag,className:'',textContent:'',href:'',children:[],attrs:{},style:{},
   setAttribute(k,v){this.attrs[k]=v;},
   append(c){this.children.push(c);nodes.push(c);},
   replaceChildren(){this.children=[];},
   addEventListener(){},
   querySelector(){return null;}};
  nodes.push(n);return n;
 };
 const root=make('div');root.isConnected=true;root.ownerDocument={createElement:make};
 root.text=()=>JSON.stringify(root, (k,v)=>k==='ownerDocument'?undefined:v);
 return root;
}

test('mounted UI shows each setup state without raw errors',async()=>{
 const cases=[
  [{status:401,code:'not_signed_in'},'Log in'],
  [{status:503,code:'hub_unavailable'},'Temporarily unavailable, try again'],
  [{businesses:[],setup:{state:'business_not_created'}},'Start business setup'],
  [{businesses:[{businessId:IDs.a,accountId:IDs.account,name:'Maple',role:'staff',isOwner:false,profileReady:false}],setup:{state:'owner_approval_required'}},'Ask the business owner to finish setup']
 ];
 for(const [payload,expected] of cases){
  const root=fakeRoot();
  const adapter=createHttpAdapter(async url=>({ok:!payload.status,status:payload.status||200,json:async()=>payload.status?{error:'raw db exploded',code:payload.code}:url.includes('profile')?{error:'Ask the business owner to finish setup.',code:'owner_approval_required'}:payload}));
  const dispose=mount(root,{adapter,linkFor:()=>'#'});
  try{
   await new Promise(r=>setImmediate(r));
   await new Promise(r=>setImmediate(r));
   await new Promise(r=>setImmediate(r));
   assert.match(root.text(),new RegExp(expected));
   assert.doesNotMatch(root.text(),/raw db exploded|Shared setup is not connected yet|owner-approved setup before editing/);
  }finally{dispose();}
 }
});

test('owner profile_missing shows the setup spinner then the form after auto-adopt',async()=>{
 const f=fixture();
 f.rows.delete(IDs.a);
 const root=fakeRoot();
 let loads=0;
 const adapter={
  setup:{state:'profile_missing'},
  async list(){return [{businessId:IDs.a,accountId:IDs.account,name:'Maple',role:'owner',isOwner:true,profileReady:false,socialLinked:false}];},
  select(){},
  async load(){loads++;const hub=makeHub(f.repo);return hub.get(IDs.owner,IDs.a);}
 };
 const dispose=mount(root,{adapter,linkFor:()=>'#'});
 try{
  await new Promise(r=>setImmediate(r));
  await new Promise(r=>setImmediate(r));
  await new Promise(r=>setImmediate(r));
  assert.equal(loads,1);
  assert.equal(f.rows.get(IDs.a).ready,true);
  assert.match(root.text(),/Shared business profile|Business name/);
 }finally{dispose();}
});
