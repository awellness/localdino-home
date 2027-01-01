'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'onboarding.js'),'utf8');
const html=fs.readFileSync(path.join(root,'onboarding.html'),'utf8');
const css=fs.readFileSync(path.join(root,'onboarding.css'),'utf8');

function node(tag,id){
  const classes=new Set();
  const n={
    tag,id:id||'',children:[],attrs:{},dataset:{},style:{},className:'',textContent:'',href:'',value:'',type:'',hidden:false,disabled:false,required:false,name:'',
    classList:{
      add:k=>classes.add(k),
      remove:k=>classes.delete(k),
      toggle:(k,on)=>{if(on===undefined)on=!classes.has(k);if(on)classes.add(k);else classes.delete(k);return !!on;},
      contains:k=>classes.has(k)
    },
    setAttribute(k,v){this.attrs[k]=v;if(k==='data-step')this.dataset.step=v;},
    getAttribute(k){return this.attrs[k];},
    removeAttribute(k){delete this.attrs[k];},
    append(...items){for(const item of items){if(item==null)continue;this.children.push(item);}},
    appendChild(item){this.append(item);return item;},
    replaceChildren(...items){this.children=[];this.append(...items);},
    addEventListener(event,fn){this['on'+event]=fn;},
    querySelector(sel){
      const step=String(sel).match(/^\[data-step="(\d+)"\]$/);
      if(step)return find(this,n=>n.dataset&&n.dataset.step===step[1]);
      if(sel==='input')return find(this,n=>n.tag==='input');
      if(sel==='textarea')return find(this,n=>n.tag==='textarea');
      if(sel==='button')return find(this,n=>n.tag==='button');
      return null;
    },
    querySelectorAll(sel){
      if(sel==='[data-step]')return collect(this,n=>n.dataset&&n.dataset.step!==undefined);
      if(sel==='input,textarea,select')return collect(this,n=>['input','textarea','select'].includes(n.tag));
      if(sel==='input[type=checkbox]')return collect(this,n=>n.tag==='input'&&n.type==='checkbox');
      return [];
    },
    focus(){this.focused=true;},
    remove(){},
    checkValidity(){return true;},
    reportValidity(){},
    closest(){return null;}
  };
  return n;
}

function find(n,pred){
  if(pred(n))return n;
  for(const child of n.children||[]){const hit=find(child,pred);if(hit)return hit;}
  return null;
}
function collect(n,pred,out=[]){
  if(pred(n))out.push(n);
  for(const child of n.children||[])collect(child,pred,out);
  return out;
}

function harness(preview=true){
  const ids=['wizard-form','progress','step-count','step-title','step-description','back','next','error','summary','finished','finish-title','finish-message','content','loading','gate','gate-title','gate-message','gate-link','preview','services','suggestions','suggest-status','suggest','describe','show-presets','add-service','logo-file','logo-img','logo-preview','logo-status','remove-logo'];
  const elements=new Map(ids.map(id=>[id,node(id==='wizard-form'?'form':'div',id)]));
  const form=elements.get('wizard-form');
  form.elements={};
  for(const name of ['name','industry','specialty','website','phone','contact_email','location','description','brand_color','brand_voice','audience','differentiators']){
    const field=node(name==='industry'?'select':name==='description'||name.includes('brand')||name==='audience'||name==='differentiators'?'textarea':'input');
    field.name=name;field.value=name==='brand_color'?'#059669':'';
    if(['name','industry'].includes(name))field.required=true;
    form.elements[name]=field;
    form.append(field);
  }
  form.elements.industry.append=function(option){this.children.push(option);};
  const progress=elements.get('progress');
  for(const label of ['Business information','Services','Brand & audience','Review & finish'])progress.append(node('li'));
  const steps=[0,1,2,3].map(i=>{const panel=node('div');panel.dataset.step=String(i);form.append(panel);return panel;});
  const services=elements.get('services');
  services.appendChild=item=>{services.children.push(item);return item;};
  const document={
    getElementById:id=>elements.get(id)||null,
    createElement:tag=>{
      const n=node(tag);
      if(tag==='div'){
        n.querySelector=sel=>{
          if(sel==='input')return n._input||(n._input=Object.assign(node('input'),{value:''}));
          if(sel==='textarea')return n._desc||(n._desc=Object.assign(node('textarea'),{value:''}));
          if(sel==='button')return n._btn||(n._btn=node('button'));
          return null;
        };
      }
      return n;
    }
  };
  const location={search:preview?'?preview=1':'',replace(){}};
  vm.runInNewContext(source,{document,location,URLSearchParams,fetch:async(url,opts)=>({ok:true,status:200,json:async()=>opts&&opts.method==='POST'?{state:'created'}:{state:'ready'}}),console,createImageBitmap:async()=>({width:1,height:1,close(){}})});
  return {el:id=>elements.get(id),form,steps};
}

test('onboarding required labels keep the asterisk with the field name',()=>{
  assert.match(html,/class="req-label">Business name <span>\*<\/span>/);
  assert.match(html,/class="req-label">Industry <span>\*<\/span>/);
  assert.match(source,/class="req-label">Service name <span>\*<\/span>/);
  assert.match(css,/#step-title:focus\{outline:none\}/);
  assert.match(css,/\.wizard-fields input:focus/);
  assert.match(html,/Your business information will be saved and used by Review Dino\. If your plan includes Social Dino, you can connect it later from Business Setup\./);
  assert.doesNotMatch(html,/Next: connect your products/);
  assert.doesNotMatch(html,/Tidecast|Tidy/);
});

async function completeWizard(h){
  await new Promise(r=>setImmediate(r));
  await new Promise(r=>setImmediate(r));
  h.form.elements.name.value='Maple Plumbing';
  h.form.elements.industry.value='home';
  const service=h.el('services').children[0];
  service.querySelector('input').value='Drain cleaning';
  for(let i=0;i<3;i++)await h.form.onsubmit({preventDefault(){}});
  assert.equal(h.el('step-title').textContent,'Review & finish');
  assert.equal(h.el('progress').children[3].classList.contains('done'),false);
  await h.form.onsubmit({preventDefault(){}});
}

test('saving onboarding marks every progress step including step 4 as done',async()=>{
  const preview=harness(true);
  await completeWizard(preview);
  assert.equal(preview.el('finished').hidden,false);
  for(const item of preview.el('progress').children)assert.equal(item.classList.contains('done'),true);

  const saved=harness(false);
  await completeWizard(saved);
  assert.equal(saved.el('finished').hidden,false);
  for(const item of saved.el('progress').children)assert.equal(item.classList.contains('done'),true);
  assert.equal(saved.el('finish-title').textContent,'Your business profile is saved');
  assert.match(saved.el('finish-message').textContent,/Review Dino can use these details now/);
  assert.match(saved.el('finish-message').textContent,/connect it later from Business Setup/);
  assert.doesNotMatch(saved.el('finish-message').textContent,/Your information and services are now in Business Setup/);
  assert.doesNotMatch(saved.el('finish-message').textContent,/Your business information is saved/);
  assert.doesNotMatch(saved.el('finish-message').textContent,/Connect your product workspaces when ready/);
});
