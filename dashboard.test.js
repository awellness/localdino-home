'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {accessFor,planName,productUrl,getView}=require('./dashboard.js');
const verified=plan=>({signedIn:true,entitlements:{verified:true,plan}});
test('current beta response is unknown, not falsely subscribed or locked',()=>{let s={signedIn:true,email:'demo@example.test'};for(const m of ['review','advanced','social','blog'])assert.equal(accessFor(s,m),'unknown');assert.equal(planName(s),'Beta workspace');});
test('all four plan sets and no subscription map to locks correctly',()=>{for(const [plan,allowed] of Object.entries({review_basic:['review'],review_advanced:['review','advanced'],social:['social','blog'],complete:['review','advanced','social','blog'],none:[]})){for(const m of ['review','advanced','social','blog'])assert.equal(accessFor(verified(plan),m),allowed.includes(m)?'open':'locked');}});
test('unverified claims and legacy plans do not implicitly grant permissions',()=>{assert.equal(accessFor({entitlements:{verified:false,plan:'complete'}},'social'),'unknown');assert.equal(accessFor(verified('agency'),'advanced'),'unknown');assert.equal(accessFor(verified('pro'),'social'),'unknown');assert.equal(accessFor(verified('__proto__'),'review'),'unknown');});
test('verified module-specific decisions take precedence',()=>{let s={entitlements:{verified:true,plan:'complete',modules:{blog:false}}};assert.equal(accessFor(s,'blog'),'locked');assert.equal(accessFor(s,'social'),'open');});
test('review launch keeps existing app reachable until receiver is ready',()=>{assert.equal(productUrl({},'review'),'https://review.localdino.com/app.html');assert.equal(productUrl({handoffs:{review:true}},'advanced'),'/api/auth/go?product=review');assert.equal(productUrl({},'social'),'/api/auth/go?product=social');});
test('hash routes are allowlisted',()=>{assert.equal(getView('#research'),'research');assert.equal(getView('#__proto__'),'overview');assert.equal(getView('#<script>'),'overview');});
const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'dashboard.js'),'utf8');
function harness(response){
  const elements=new Map(), handlers={};
  function el(id){if(!elements.has(id)){const attrs={};const classes=new Set();elements.set(id,{hidden:false,textContent:'',innerHTML:'',dataset:{},classList:{remove:k=>classes.delete(k),toggle:k=>classes.has(k)?(classes.delete(k),false):(classes.add(k),true)},setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k],addEventListener:()=>{},focus:()=>{},querySelector:()=>null});}return elements.get(id);}
  const location={hash:'#overview',replace:target=>{location.redirect=target;}};
  const document={getElementById:el,querySelectorAll:()=>[],addEventListener:()=>{}};
  const window={addEventListener:(event,fn)=>handlers[event]=fn,scrollTo:()=>{}};
  vm.runInNewContext(source,{document,window,location,fetch:async()=>response,console});
  return {el,location,handlers};
}
test('authenticated overview renders real workspace links and pending entitlement state',async()=>{const h=harness({status:200,ok:true,json:async()=>({signedIn:true,email:'demo@example.test'})});await new Promise(setImmediate);assert.equal(h.el('workspace').hidden,false);assert.match(h.el('main-content').innerHTML,/Your marketing workspace/);assert.match(h.el('main-content').innerHTML,/Subscription access is not connected yet/);assert.match(h.el('main-content').innerHTML,/https:\/\/review\.localdino\.com\/app\.html/);assert.match(h.el('main-content').innerHTML,/\/api\/auth\/go\?product=social/);h.location.hash='#research';h.handlers.hashchange();assert.match(h.el('main-content').innerHTML,/Research Library/);});
test('verified review-only plan shows a locked Social Dino view without launch link',async()=>{const h=harness({status:200,ok:true,json:async()=>verified('review_basic')});await new Promise(setImmediate);h.location.hash='#social';h.handlers.hashchange();assert.match(h.el('main-content').innerHTML,/Not included in your plan/);assert.doesNotMatch(h.el('main-content').innerHTML,/api\/auth\/go\?product=social/);});
test('unauthenticated and failed requests do not expose the workspace',async()=>{const u=harness({status:401,ok:false});await new Promise(setImmediate);assert.equal(u.location.redirect,'/login');assert.equal(u.el('workspace').hidden,true);const f=harness({status:500,ok:false});await new Promise(setImmediate);assert.equal(f.el('workspace').hidden,true);assert.equal(f.el('auth-error').hidden,false);});
