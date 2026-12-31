'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../onboarding.js'),'utf8');

function harness(state){
 const elements=new Map();
 const el=id=>{
  if(!elements.has(id))elements.set(id,{hidden:id!=='loading',textContent:'',href:'',value:'',elements:{},append(){},replaceChildren(){},querySelector(){return {value:'',textContent:''};},querySelectorAll(){return [];},addEventListener(){},focus(){},onclick:null,onchange:null});
  return elements.get(id);
 };
 const location={search:'',replace:target=>{location.redirect=target;}};
 const document={getElementById:el,createElement:()=>({value:'',textContent:'',append(){}})};
 vm.runInNewContext(source,{document,location,URLSearchParams,fetch:async()=>({ok:true,status:200,json:async()=>({state})}),console});
 return {el,location};
}

test('existing business or account is sent to Business Setup without the subscription gate',async()=>{
 for(const state of ['existing_business','existing_account']){
  const h=harness(state);
  await new Promise(r=>setImmediate(r));
  assert.equal(h.location.redirect,'/dashboard#business');
  assert.doesNotMatch(h.el('gate-message').textContent,/Once your subscription is verified/);
 }
});

test('plan_required still asks the owner to choose a plan',async()=>{
 const h=harness('plan_required');
 await new Promise(r=>setImmediate(r));
 assert.equal(h.location.redirect,undefined);
 assert.equal(h.el('gate').hidden,false);
 assert.match(h.el('gate-message').textContent,/Once your subscription is verified/);
});
