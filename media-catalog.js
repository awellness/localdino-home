'use strict';
(function(){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const option=(value,label)=>{const n=el('option',label);n.value=value;return n;};
 const select=(label)=>{const n=el('select');n.setAttribute('aria-label',label);return n;};
 const request=async(path,body)=>{const r=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed.');return d;};
 function mount(root,{linkFor}){
  let serial=0,assets=[],offset=0,canEdit=false;
  const toolbar=el('div',undefined,'media-toolbar'), business=select('Business'), type=select('Media type'), service=select('Service'), library=select('Source library'), origin=select('Asset origin'), search=el('input'), status=el('p','Loading businesses…','note'), links=el('div',undefined,'actions'), grid=el('div',undefined,'media-grid'), more=el('button','Show more','secondary');
  search.type='search';search.placeholder='Search assets';search.setAttribute('aria-label','Search assets');
  business.append(option('','Select business'));type.append(option('','All media'),option('photo','Photos'),option('video','Video / B-roll'),option('audio','Audio / voice'),option('other','Other'));service.append(option('','All services'));library.append(option('','Both products'),option('Review Dino','Review Dino'),option('Social Dino','Social Dino'));
  origin.append(option('','All origins'),option('real','Real business'),option('stock','Stock'),option('ai','AI-generated'),option('unknown','Not classified'));toolbar.append(business,search,type,service,library,origin);root.replaceChildren(toolbar,status,links,grid,more);more.hidden=true;
  function addLink(label,module,view){const a=el('a',label,'secondary');a.href=linkFor(module,view);links.append(a);}
  function render(reset=true){
   if(reset){offset=0;grid.replaceChildren();}
   const query=search.value.trim().toLowerCase();
   const filtered=assets.filter(a=>(!type.value||a.type===type.value)&&(!service.value||a.services.includes(service.value))&&(!library.value||a.libraries.includes(library.value))&&(!origin.value||a.origin===origin.value)&&(!query||[a.title,...a.services,...a.libraries,a.origin].join(' ').toLowerCase().includes(query)));
   for(const a of filtered.slice(offset,offset+36)){
    const card=el('article',undefined,'media-card'), preview=el('div',undefined,'media-preview');
    if(a.preview&&a.type==='photo'){
     const img=el('img');img.src=a.preview;img.loading='lazy';img.alt=a.title;img.referrerPolicy='no-referrer';img.onerror=()=>{preview.replaceChildren(el('span','Photo preview unavailable'));};preview.append(img);
    }else if(a.preview&&['video','audio'].includes(a.type)){
     const play=el('button',a.type==='video'?'▶ Play video':'▶ Play audio','secondary');play.onclick=()=>{const media=el(a.type);media.controls=true;media.preload='metadata';media.style.maxWidth='100%';media.style.maxHeight='100%';media.src=a.preview;preview.replaceChildren(media);media.play().catch(()=>{});};preview.append(play);
    }else preview.append(el('span',a.type==='video'?'▶ Video / B-roll':a.type==='audio'?'♫ Audio / voice':a.type==='photo'?'Photo · open in Social Dino':'Media'));
    const body=el('div',undefined,'media-card-body');
    body.append(el('strong',a.title),el('small',a.libraries.join(' + '),'media-source'),el('small','Origin: '+(a.origin==='unknown'?'Not classified':a.origin)),el('small',a.services.slice(0,5).join(' · ')||'No service tag'));
    if(a.status)body.append(el('small','Review: '+a.status.replaceAll('_',' ')));
    const link=el('a',a.native==='review'?'Open Review Dino':'Open Social Dino','text-link');link.href=linkFor(a.native,a.native==='review'?'posts':'media');body.append(link);
    if(canEdit){const classify=el('button','Classify / tag','secondary');classify.onclick=()=>editLabel(a);body.append(classify);if(a.type==='photo'&&a.assetUrl){const resize=el('button','Resize / crop','secondary');resize.onclick=()=>editPhoto(a);body.append(resize);}}
    card.append(preview,body);grid.append(card);
   }
   offset=Math.min(offset+36,filtered.length);more.hidden=offset>=filtered.length;
   grid.setAttribute('aria-label',filtered.length+' matching assets');
   if(!filtered.length)grid.append(el('p','No matching assets.','note'));
  }
  for(const field of [type,service,library,origin])field.addEventListener('change',()=>render());search.addEventListener('input',()=>render());more.addEventListener('click',()=>render(false));
  async function load(){
   const token=++serial;assets=[];grid.replaceChildren();links.replaceChildren();more.hidden=true;status.textContent='Loading media…';service.replaceChildren(option('','All services'));type.value='';library.value='';origin.value='';search.value='';canEdit=false;
   const chosen=business.value;if(!chosen){status.textContent='Select a business.';return;}
   try{
    const data=await request('/api/media-catalog?businessId='+encodeURIComponent(chosen));
    if(token!==serial||!root.isConnected)return;
    if(data.businessId!==chosen||!Array.isArray(data.assets))throw Error('Media response did not match your business.');
    assets=data.assets;canEdit=data.permissions.edit===true;
    for(const name of [...new Set(assets.flatMap(a=>a.services))].sort())service.append(option(name,name));
    const counts=[assets.filter(a=>a.type==='photo').length+' photos',assets.filter(a=>a.type==='video').length+' videos',assets.filter(a=>a.type==='audio').length+' audio'];
    status.textContent=assets.length+' unique assets · '+counts.join(' · ')+(data.socialError?' · Social source unavailable, showing Review photos only.':!data.mapped?' · No Social Dino workspace linked for this business.':'');
    if(canEdit){const upload=el('button','Upload photo','primary');upload.onclick=()=>uploadPhoto();links.append(upload);}if(data.permissions.review)addLink('Use photos in Review Dino','review','posts');
    if(data.permissions.social&&data.mapped)addLink('Open Social Dino media / editing','social','media');
    if(!data.permissions.social){const a=el('a','🔒 Video editing, B-roll & voice tools','secondary');a.href='/pricing';links.append(a);}
    else if(!data.permissions.edit)links.append(el('span','Editing requires an owner or manager role.','note'));
    render();
   }catch(e){if(token===serial)status.textContent=e.message;}
  }
 
 function dialog(title){const d=el('dialog');d.style.cssText='width:min(92vw,640px);border:1px solid #ccd5d2;border-radius:14px;padding:20px;max-height:90vh;overflow:auto';const h=el('h2',title),close=el('button','Close','secondary'),msg=el('p','','note');close.onclick=()=>d.close();d.append(h,close,msg);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return {d,msg};}
 const action=(body)=>request('/api/media-catalog',{...body,businessId:business.value});
 const originSelect=value=>{const s=select('Image origin');for(const [k,v] of [['unknown','Not classified'],['real','Real business'],['stock','Stock'],['ai','AI-generated']])s.append(option(k,v));s.value=value||'unknown';return s;};
 const field=(d,label,node)=>{const l=el('label',label);l.style.cssText='display:grid;gap:8px;margin:14px 0';l.append(node);d.append(l);return node;};
 function editLabel(a){const {d,msg}=dialog('Classify media'),o=field(d,'Origin',originSelect(a.origin)),tags=field(d,'Service tags (separate with commas)',el('input'));tags.value=a.services.join(', ');const save=el('button','Save classification','primary');d.append(save);const chosen=business.value;save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');await action({op:'label',assetId:a.id,origin:o.value,services:tags.value.split(',').map(x=>x.trim()).filter(Boolean)});d.close();load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}
 async function imageFromBlob(blob){const u=URL.createObjectURL(blob);try{const img=new Image();img.src=u;await img.decode();if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>50000000)throw Error('Image dimensions are too large.');return img;}finally{URL.revokeObjectURL(u);}}
 function renderCanvas(img,w,h,mode){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);const scale=(mode==='fit'?Math.min:Math.max)(w/img.naturalWidth,h/img.naturalHeight),dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;ctx.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);return canvas;}
 function jpeg(canvas){for(const q of [.86,.72,.58,.42]){const data=canvas.toDataURL('image/jpeg',q).split(',')[1];if(data&&data.length<=2660000)return data;}throw Error('Image is too large. Try a smaller file.');}
 function consent(d){const c=el('input');c.type='checkbox';const l=el('label',' I own or have the necessary permission to use this image publicly for business marketing.');l.prepend(c);l.style.display='block';d.append(l);return c;}
 async function saveCanvas(canvas,o,service,c){if(!c.checked)throw Error('Confirm that this image may be used publicly.');return action({op:'upload',data:jpeg(canvas),origin:o,service,confirm:true});}
 function uploadPhoto(){const {d,msg}=dialog('Upload a marketing photo'),f=field(d,'Photo (JPG, PNG, WebP)',el('input'));f.type='file';f.accept='image/jpeg,image/png,image/webp';const o=field(d,'Origin',originSelect('unknown')),s=field(d,'Service',el('input')),c=consent(d),save=el('button','Upload to shared library','primary');d.append(save);const chosen=business.value;
 save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');if(!c.checked)throw Error('Confirm public marketing permission.');const file=f.files[0];if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>25000000)throw Error('Choose a supported image under 25 MB.');const img=await imageFromBlob(file),scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));const canvas=renderCanvas(img,Math.max(1,Math.round(img.naturalWidth*scale)),Math.max(1,Math.round(img.naturalHeight*scale)),'fit');await saveCanvas(canvas,o.value,s.value.trim(),c);d.close();load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}
 async function editPhoto(a){const {d,msg}=dialog('Platform image sizes'),chosen=business.value;msg.textContent='Loading original…';try{const x=await action({op:'bytes',assetId:a.id});const img=await imageFromBlob(new Blob([Uint8Array.from(atob(x.data),v=>v.charCodeAt(0))],{type:x.mime}));if(!d.isConnected)return;msg.textContent='Choose a format. The original will not change.';
 const presets={'Facebook landscape 1200 × 630':[1200,630],'Facebook square 1080 × 1080':[1080,1080],'Instagram portrait 1080 × 1350':[1080,1350],'Instagram square 1080 × 1080':[1080,1080],'Instagram Reels / TikTok 1080 × 1920':[1080,1920],'Google landscape 1200 × 900':[1200,900],'Google square 1080 × 1080':[1080,1080]};
 const p=field(d,'Platform format',select('Platform format'));for(const k of Object.keys(presets))p.append(option(k,k));const mode=field(d,'Fit / crop',select('Fit or crop'));mode.append(option('crop','Fill (center crop)'),option('fit','Fit (white padding)'));const area=el('div');d.append(area);let canvas;const draw=()=>{canvas=renderCanvas(img,...presets[p.value],mode.value);canvas.style.cssText='max-width:100%;max-height:340px;object-fit:contain;display:block;margin:auto';area.replaceChildren(canvas);};p.onchange=mode.onchange=draw;draw();
 const download=el('button','Download JPEG','secondary');download.onclick=()=>{const link=el('a');link.download=p.value.replace(/[^a-z0-9]+/gi,'-')+'.jpg';link.href='data:image/jpeg;base64,'+jpeg(canvas);link.click();};d.append(download);const c=consent(d),save=el('button','Save resized copy to library','primary');d.append(save);save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');await saveCanvas(canvas,a.origin,a.services[0]||'',c);d.close();load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}catch(e){msg.textContent=e.message;}}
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
