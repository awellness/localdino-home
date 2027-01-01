'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');

const source=fs.readFileSync(path.join(__dirname,'../media-catalog.js'),'utf8');
const pendingId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function node(tag){
  const n={
    tag, children:[], attrs:{}, style:{}, className:'', textContent:'', href:'', value:'', type:'', hidden:false, disabled:false,
    setAttribute(k,v){this.attrs[k]=v;},
    append(...items){for(const item of items){if(item==null)continue;this.children.push(item);if(item.tag==='option'&&!this.value)this.value=item.value;}},
    replaceChildren(...items){this.children=[];this.append(...items);},
    addEventListener(event,fn){this['on'+event]=fn;},
    querySelector(){return null;}
  };
  return n;
}

function textOf(n){
  if(n==null)return '';
  if(typeof n==='string')return n;
  return [n.textContent,n.href,...(n.children||[]).map(textOf)].join(' ');
}

async function mountCatalog({businesses,catalog,reviewPro,session}={}){
  const root=node('div');
  root.isConnected=true;
  const document={
    createElement:node,
    body:{append(){}},
    getElementById(){return null;}
  };
  const window={LocalDinoMediaCatalog:null};
  const fetch=async url=>{
    if(String(url).includes('/api/business-hub/businesses'))return {ok:true,json:async()=>({businesses})};
    if(String(url).includes('/api/media-catalog'))return catalog;
    if(String(url).includes('/api/auth/me'))return {ok:true,json:async()=>session||{signedIn:true,entitlements:{verified:true,plan:reviewPro?'review_pro':'review_basic',modules:{review:true,advanced:!!reviewPro}}}};
    throw Error('unexpected '+url);
  };
  vm.runInNewContext(source,{document,window,fetch,console,URL,crypto:{subtle:{digest:async()=>new ArrayBuffer(32)}}});
  const options={linkFor:()=>'/review'};
  if(typeof reviewPro==='boolean')options.reviewPro=reviewPro;
  window.LocalDinoMediaCatalog.mount(root,options);
  for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r));
  return root;
}

function find(root,pred){
  if(pred(root))return root;
  for(const child of root.children||[]){const hit=find(child,pred);if(hit)return hit;}
  return null;
}

test('media library lists a granted not-ready business and keeps Social editing locked',async()=>{
  const root=await mountCatalog({
    businesses:[{businessId:pendingId,name:'Maple',profileReady:false,socialLinked:false}],
    catalog:{ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false},mapped:false,profileReady:false,assets:[{id:'review:eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',title:'Storefront',type:'photo',origin:'unknown',services:[],libraries:['Review Dino'],preview:null,native:'review'}]})}
  });
  const text=textOf(root);
  assert.match(text,/Maple/);
  assert.match(text,/Storefront/);
  assert.match(text,/Social Dino editing unlocks after shared setup/);
  assert.match(text,/\/dashboard#business/);
  assert.doesNotMatch(text,/Upload photo/);
  assert.doesNotMatch(text,/Tidecast|Tidy/);
});

test('media library still asks to finish setup when no business grant exists',async()=>{
  const root=await mountCatalog({businesses:[],catalog:{ok:false,json:async()=>({error:'Business unavailable or setup incomplete.'})}});
  const text=textOf(root);
  assert.match(text,/Finish Business Setup before opening the library/);
  assert.match(text,/\/dashboard#business/);
});

const emptyCatalog=plan=>({ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false},mapped:false,profileReady:true,assets:[]})});
const readyBusiness=[{businessId:pendingId,name:'Maple',profileReady:true,socialLinked:false}];

test('empty media library shows a first-photo message and plan-specific next step',async()=>{
  const pro=await mountCatalog({businesses:readyBusiness,catalog:emptyCatalog(),reviewPro:true});
  const proText=textOf(pro);
  assert.match(proText,/No photos yet\. Photos you add for this business will appear here\./);
  assert.match(proText,/Add photos in Review Dino/);
  assert.match(proText,/https:\/\/review\.localdino\.com\/google\.html/);
  assert.match(proText,/Use photos in Review Dino/);
  assert.doesNotMatch(proText,/No matching assets/);
  assert.doesNotMatch(proText,/Photo uploads are included with Review Dino Pro/);

  const basic=await mountCatalog({businesses:readyBusiness,catalog:emptyCatalog(),reviewPro:false});
  const basicText=textOf(basic);
  assert.match(basicText,/No photos yet\. Photos you add for this business will appear here\./);
  assert.match(basicText,/Photo uploads are included with Review Dino Pro/);
  assert.match(basicText,/\/pricing/);
  assert.doesNotMatch(basicText,/google\.html/);
  assert.doesNotMatch(basicText,/Add photos in Review Dino/);
  assert.doesNotMatch(basicText,/Use photos in Review Dino/);
  assert.doesNotMatch(basicText,/Tidecast|Tidy/);
});

test('empty search or filter results keep the matching-assets message',async()=>{
  const root=await mountCatalog({
    businesses:readyBusiness,
    reviewPro:true,
    catalog:{ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false},mapped:false,profileReady:true,assets:[{id:'review:eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',title:'Storefront',type:'photo',origin:'unknown',services:[],libraries:['Review Dino'],preview:null,native:'review'}]})}
  });
  const search=find(root,n=>n.attrs&&n.attrs['aria-label']==='Search assets');
  assert.ok(search);
  search.value='no-such-photo';
  search.oninput();
  const text=textOf(root);
  assert.match(text,/No matching assets/);
  assert.doesNotMatch(text,/No photos yet/);
});
