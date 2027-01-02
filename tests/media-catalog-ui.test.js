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

async function mountCatalog({businesses,catalog,reviewPro,session,initialBusinessId,initialUpload,launchNative}={}){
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
  const options={linkFor:()=>'/review',initialBusinessId,initialUpload,launchNative};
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

function findAll(root,pred,out=[]){
  if(pred(root))out.push(root);
  for(const child of root.children||[])findAll(child,pred,out);
  return out;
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
  assert.match(proText,/Finish Business Setup to enable uploads/);
  assert.match(proText,/\/dashboard#business/);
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

test('DD-24: Pro with upload permission sees Upload photo and Basic still sees the Pro upgrade note',async()=>{
  const pro=await mountCatalog({businesses:readyBusiness,reviewPro:true,catalog:{ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false,upload:true},mapped:true,profileReady:true,assets:[]})}});
  const proText=textOf(pro);
  assert.match(proText,/Upload photo/);
  assert.match(proText,/Use Upload photo above to add photos to this library\./);
  assert.doesNotMatch(proText,/Add photos in Review Dino/);
  assert.doesNotMatch(proText,/Upload B-roll/);
  assert.doesNotMatch(proText,/Classify selected/);

  const basic=await mountCatalog({businesses:readyBusiness,reviewPro:false,catalog:{ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false,upload:false},mapped:false,profileReady:true,assets:[]})}});
  const basicText=textOf(basic);
  assert.doesNotMatch(basicText,/Upload photo/);
  assert.match(basicText,/Photo uploads are included with Review Dino Pro/);
  assert.match(basicText,/\/pricing/);
});

test('Media Library polish keeps one Basic upgrade note, full-width empty state, wrapping filters, and main focus without a heavy outline',async()=>{
  const basic=await mountCatalog({businesses:readyBusiness,reviewPro:false,catalog:{ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:false,edit:false,upload:false},mapped:false,profileReady:true,assets:[]})}});
  const upgradeNotes=findAll(basic,n=>/Photo uploads are included with Review Dino Pro/.test(n.textContent||''));
  assert.equal(upgradeNotes.length,2);
  assert.ok(upgradeNotes.some(n=>String(n.className).includes('media-upgrade-note')));
  assert.ok(upgradeNotes.some(n=>String(n.className).includes('media-empty-upgrade')));

  const css=fs.readFileSync(path.join(__dirname,'../dashboard.css'),'utf8');
  const html=fs.readFileSync(path.join(__dirname,'../dashboard.html'),'utf8');
  assert.match(css,/\.media-empty,\.media-grid>\.note\{grid-column:1\/-1;width:100%;max-width:none\}/);
  assert.match(css,/\.media-empty-upgrade\{display:none\}/);
  assert.match(css,/@media\(max-width:390px\)\{\.media-toolbar select,\.media-toolbar input\{flex:1 1 100%;min-width:0;width:100%\}\}/);
  assert.match(css,/#main-content:focus\{outline:none\}/);
  assert.match(css,/a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible\{outline:3px solid #42a99b;outline-offset:4px\}/);
  assert.match(html,/id="main-content"[^>]*tabindex="-1"/);
  assert.match(html,/dashboard\.css\?v=12/);
  assert.match(html,/media-catalog\.js\?v=8/);
  assert.match(css,/\.media-plans-link\{white-space:nowrap/);
  assert.match(css,/#media-catalog>\.note\{margin:0 0 12px\}/);
});

test('upload deep link selects only the requested authorized business and opens the native form',async()=>{const social='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',other='cccccccc-cccc-cccc-cccc-cccccccccccc';let launched='';const businesses=[{businessId:other,name:'Other',profileReady:true,socialLinked:true},...readyBusiness];const catalog={ok:true,json:async()=>({businessId:pendingId,permissions:{review:true,social:true,edit:true,upload:true},mapped:true,socialBusinessId:social,profileReady:true,assets:[]})};const root=await mountCatalog({businesses,catalog,reviewPro:true,initialBusinessId:pendingId,initialUpload:true,launchNative:x=>launched=x});assert.equal(launched,'/api/auth/go?product=social&view=mediaupload&businessId='+social);assert.match(textOf(root),/Upload media/);launched='';const mismatch=await mountCatalog({businesses,catalog,reviewPro:true,initialBusinessId:'dddddddd-dddd-dddd-dddd-dddddddddddd',initialUpload:true,launchNative:x=>launched=x});assert.equal(launched,'');assert.match(textOf(mismatch),/not available in your Local Dino account/);});
