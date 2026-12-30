'use strict';
(function(){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const option=(value,label)=>{const n=el('option',label);n.value=value;return n;};
 const select=(label)=>{const n=el('select');n.setAttribute('aria-label',label);return n;};
 const request=async(path)=>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed.');return d;};
 function mount(root,{linkFor}){
  let serial=0,assets=[],offset=0;
  const toolbar=el('div',undefined,'media-toolbar'), business=select('Business'), type=select('Media type'), service=select('Service'), library=select('Source library'), search=el('input'), status=el('p','Loading businesses…','note'), links=el('div',undefined,'actions'), grid=el('div',undefined,'media-grid'), more=el('button','Show more','secondary');
  search.type='search';search.placeholder='Search assets';search.setAttribute('aria-label','Search assets');
  business.append(option('','Select business'));type.append(option('','All media'),option('photo','Photos'),option('video','Video / B-roll'),option('audio','Audio / voice'),option('other','Other'));service.append(option('','All services'));library.append(option('','Both products'),option('Review Dino','Review Dino'),option('Social Dino','Social Dino'));
  toolbar.append(business,search,type,service,library);root.replaceChildren(toolbar,status,links,grid,more);more.hidden=true;
  function addLink(label,module,view){const a=el('a',label,'secondary');a.href=linkFor(module,view);links.append(a);}
  function render(reset=true){
   if(reset){offset=0;grid.replaceChildren();}
   const query=search.value.trim().toLowerCase();
   const filtered=assets.filter(a=>(!type.value||a.type===type.value)&&(!service.value||a.services.includes(service.value))&&(!library.value||a.libraries.includes(library.value))&&(!query||[a.title,...a.services,...a.libraries,a.origin].join(' ').toLowerCase().includes(query)));
   for(const a of filtered.slice(offset,offset+36)){
    const card=el('article',undefined,'media-card'), preview=el('div',undefined,'media-preview');
    if(a.preview&&a.type==='photo'){
     const img=el('img');img.src=a.preview;img.loading='lazy';img.alt=a.title;img.referrerPolicy='no-referrer';img.onerror=()=>{preview.replaceChildren(el('span','Photo preview unavailable'));};preview.append(img);
    }else preview.append(el('span',a.type==='video'?'▶ Video / B-roll':a.type==='audio'?'♫ Audio / voice':a.type==='photo'?'Photo · open in Social Dino':'Media'));
    const body=el('div',undefined,'media-card-body');
    body.append(el('strong',a.title),el('small',a.libraries.join(' + '),'media-source'),el('small','Origin: '+(a.origin==='unknown'?'Not classified':a.origin)),el('small',a.services.slice(0,5).join(' · ')||'No service tag'));
    if(a.status)body.append(el('small','Review: '+a.status.replaceAll('_',' ')));
    const link=el('a',a.native==='review'?'Open Review Dino':'Open Social Dino','text-link');link.href=linkFor(a.native,a.native==='review'?'posts':'media');body.append(link);
    card.append(preview,body);grid.append(card);
   }
   offset=Math.min(offset+36,filtered.length);more.hidden=offset>=filtered.length;
   grid.setAttribute('aria-label',filtered.length+' matching assets');
   if(!filtered.length)grid.append(el('p','No matching assets.','note'));
  }
  for(const field of [type,service,library])field.addEventListener('change',()=>render());search.addEventListener('input',()=>render());more.addEventListener('click',()=>render(false));
  async function load(){
   const token=++serial;assets=[];grid.replaceChildren();links.replaceChildren();more.hidden=true;status.textContent='Loading media…';service.replaceChildren(option('','All services'));type.value='';library.value='';search.value='';
   const chosen=business.value;if(!chosen){status.textContent='Select a business.';return;}
   try{
    const data=await request('/api/media-catalog?businessId='+encodeURIComponent(chosen));
    if(token!==serial||!root.isConnected)return;
    if(data.businessId!==chosen||!Array.isArray(data.assets))throw Error('Media response did not match your business.');
    assets=data.assets;
    for(const name of [...new Set(assets.flatMap(a=>a.services))].sort())service.append(option(name,name));
    const counts=[assets.filter(a=>a.type==='photo').length+' photos',assets.filter(a=>a.type==='video').length+' videos',assets.filter(a=>a.type==='audio').length+' audio'];
    status.textContent=assets.length+' unique assets · '+counts.join(' · ')+(data.socialError?' · Social source unavailable, showing Review photos only.':!data.mapped?' · No Social Dino workspace linked for this business.':'');
    if(data.permissions.review)addLink('Use photos in Review Dino','review','posts');
    if(data.permissions.social&&data.mapped)addLink('Open Social Dino media / editing','social','media');
    if(!data.permissions.social){const a=el('a','🔒 Video editing, B-roll & voice tools','secondary');a.href='/pricing';links.append(a);}
    else if(!data.permissions.edit)links.append(el('span','Editing requires an owner or manager role.','note'));
    render();
   }catch(e){if(token===serial)status.textContent=e.message;}
  }
  business.addEventListener('change',load);
  request('/api/business-hub/businesses').then(d=>{
   if(!root.isConnected)return;
   const choices=(d.businesses||[]).filter(b=>b.profileReady===true);
   for(const b of choices)business.append(option(b.businessId,b.name));
   if(choices.length){business.value=(choices.find(b=>b.socialLinked)||choices[0]).businessId;load();}
   else status.textContent='Finish Business Setup before opening the library.';
  }).catch(e=>{status.textContent=e.message;});
 }
 window.LocalDinoMediaCatalog={mount};
})();
