'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalize,patchFor,validate,createController,SECTIONS,INDUSTRY_LABELS,industryChoices,industryLabel}=require('./business-hub');
const fs=require('node:fs');
const path=require('node:path');
const fixture=()=>({accountId:'account-test',businessId:'business-test',revision:'r1',canEdit:true,profile:{name:'Maple Plumbing',website:'https://example.test',services:[{id:'s1',name:'Drain cleaning',description:'Existing description'},{id:'s2',name:'Drain Cleaning',description:'Intentional distinct name'}],posting_schedule:{do_not_copy:true}},connections:[{label:'Google',status:'Connected',token:'secret-fixture'}]});
test('six sections and allowed fields only; service IDs and exact names preserved',()=>{
 const s=normalize(fixture());assert.equal(SECTIONS.length,6);assert.equal(s.profile.services[1].name,'Drain Cleaning');assert.equal(s.profile.services[0].id,'s1');assert.equal(s.profile.posting_schedule,undefined);assert.equal(s.connections[0].token,undefined);
});
test('missing mapping/revision or malformed services refuses editing',()=>{
 for(const data of [{...fixture(),accountId:''},{...fixture(),revision:null},{...fixture(),profile:{services:['bad']}}])assert.throws(()=>normalize(data));
});
test('only changed shared fields are sent and omitted fields are untouched',()=>{
 const old=normalize(fixture()).profile;const draft=structuredClone(old);draft.website='https://new.example.test';draft.unknown='ignored';assert.deepEqual(patchFor(old,draft),{website:'https://new.example.test'});
});
test('input validation permits intentional name variants and rejects bad input',()=>{
 assert.equal(validate({website:'javascript:alert(1)'}).length>0,true);assert.match(validate({contact_email:'bad'}),/email/);assert.match(validate({brand_color:'red'}),/hex/);assert.match(validate({services:[{name:' ' }]}),/name/);assert.equal(validate({services:fixture().profile.services}),'');
});
test('save uses revision and patch, does not send account or login identifiers',async()=>{
 let request;const c=createController({load:async()=>fixture(),save:async r=>{request=r;return {...fixture(),revision:'r2',profile:{...fixture().profile,...r.patch},syncStatus:'Social sync pending'};}});
 await c.load();c.draft.name='Maple Services';assert.equal(c.dirty,true);await c.save();assert.deepEqual(request,{revision:'r1',patch:{name:'Maple Services'}});assert.equal(c.dirty,false);assert.equal(c.snapshot.syncStatus,'Social sync pending');
});
test('read-only profile cannot save and unchanged profile does not write',async()=>{
 let calls=0;const adapter={load:async()=>({...fixture(),canEdit:false}),save:async()=>{calls++;}};
 const c=createController(adapter);await c.load();c.draft.name='Changed';await assert.rejects(c.save(),/Editing/);assert.equal(calls,0);
 const d=createController({...adapter,load:async()=>fixture()});await d.load();await d.save();assert.equal(calls,0);
});
test('conflict preserves unsaved changes and original revision',async()=>{
 const c=createController({load:async()=>fixture(),save:async()=>{throw Object.assign(Error('Conflict'),{status:409});}});await c.load();c.draft.name='Draft';await assert.rejects(c.save(),/Conflict/);assert.equal(c.draft.name,'Draft');assert.equal(c.snapshot.revision,'r1');assert.equal(c.dirty,true);
});
test('unexpected response for different account cannot replace the visible business',async()=>{
 const c=createController({load:async()=>fixture(),save:async()=>({...fixture(),accountId:'different'})});await c.load();c.draft.name='Draft';await assert.rejects(c.save(),/Business changed/);assert.equal(c.snapshot.accountId,'account-test');
});
const {createHttpAdapter}=require('./business-hub');
test('HTTP adapter lists businesses then uses explicit selection, never sends user or account claims',async()=>{
 const requests=[];const f=fixture();const adapter=createHttpAdapter(async(url,opts)=>{requests.push({url,opts});return {ok:true,json:async()=>url.includes('businesses')?{businesses:[{businessId:f.businessId,accountId:f.accountId,name:'Maple',socialLinked:false,profileReady:true}]}:f};});
 const list=await adapter.list();await assert.rejects(adapter.load(),/Select/);adapter.select(list[0]);await adapter.load();await adapter.save({revision:'r1',patch:{name:'Changed'}});assert.equal(requests[1].url,'/api/account/profile?businessId=business-test');assert.equal(requests[2].opts.method,'PATCH');assert.deepEqual(JSON.parse(requests[2].opts.body),{revision:'r1',patch:{name:'Changed'}});
});
test('HTTP adapter rejects response for wrong selected business and reports unavailable API',async()=>{
 const f=fixture();const adapter=createHttpAdapter(async()=>({ok:true,json:async()=>f}));adapter.select({businessId:'other',accountId:f.accountId});await assert.rejects(adapter.load(),/did not match/);
 const disabled=createHttpAdapter(async()=>({ok:false,status:503,json:async()=>({error:'Not connected'})}));await assert.rejects(disabled.list(),{status:503});
});
test('industry labels match onboarding and preserve custom stored values',()=>{
 const source=fs.readFileSync(path.join(__dirname,'onboarding.js'),'utf8');
 const presets=source.match(/const presets=(\{.*?\});/s);
 assert.ok(presets);
 const parsed=Function('return ('+presets[1]+')')();
 for(const [key,entry] of Object.entries(parsed))assert.equal(INDUSTRY_LABELS[key],entry.label,key);
 assert.equal(industryLabel('home'),'Home services / contractor');
 assert.equal(industryLabel('Wellness studio'),'Wellness studio');
 assert.deepEqual(industryChoices('home').find(([value])=>value==='home'),['home','Home services / contractor']);
 assert.deepEqual(industryChoices('Wellness studio').at(-1),['Wellness studio','Wellness studio']);
 assert.equal(industryChoices('home').some(([value])=>value==='Wellness studio'),false);
});

