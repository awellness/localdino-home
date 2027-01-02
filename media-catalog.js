'use strict';
(function(){
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const option=(value,label)=>{const n=el('option',label);n.value=value;return n;};
 const select=(label)=>{const n=el('select');n.setAttribute('aria-label',label);return n;};
 const request=async(path,body)=>{const r=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed.');return d;};
 function reviewProFromSession(session){
  const e=session&&session.entitlements;
  if(!e||e.verified!==true)return false;
  if(e.modules&&typeof e.modules.advanced==='boolean')return e.modules.advanced;
  return ['review_pro','complete','agency'].includes(e.plan);
 }
 function mount(root,{linkFor,reviewPro,initialBusinessId='',initialUpload=false,launchNative=(href)=>window.location.replace(href)}={}){
  let uploadRequested=initialUpload===true;
  let serial=0,assets=[],offset=0,canEdit=false,canUpload=false,nativeUploadPath=false,mapped=false,selected=new Set(),batchButton,hasReview=false,reviewProPlan=reviewPro===true,planReady=typeof reviewPro==='boolean'?Promise.resolve(reviewPro===true):null;
  const toolbar=el('div',undefined,'media-toolbar'), business=select('Business'), type=select('Media type'), service=select('Service'), library=select('Source library'), origin=select('Asset origin'), search=el('input'), status=el('p','Loading businesses…','note'), links=el('div',undefined,'actions'), grid=el('div',undefined,'media-grid'), more=el('button','Show more','secondary');
  const libraryFiltered=()=>!!(search.value.trim()||type.value||service.value||library.value||origin.value);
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
    if(canEdit&&a.origin==='unknown'){const check=el('input');check.type='checkbox';check.checked=selected.has(a.id);check.onchange=()=>{if(check.checked&&selected.size>=36){check.checked=false;return;}check.checked?selected.add(a.id):selected.delete(a.id);updateBatch();};const label=el('label',' Select for classification');label.prepend(check);body.append(label);}
    if(canEdit){const classify=el('button','Classify / tag','secondary');classify.onclick=()=>editLabel(a);body.append(classify);if(a.type==='photo'&&a.assetUrl){const resize=el('button','Resize / crop','secondary');resize.onclick=()=>editPhoto(a);body.append(resize);}}
    card.append(preview,body);grid.append(card);
   }
   offset=Math.min(offset+36,filtered.length);more.hidden=offset>=filtered.length;
   grid.setAttribute('aria-label',filtered.length+' matching assets');
   if(!filtered.length){
    if(!assets.length&&!libraryFiltered()){
     const empty=el('div',undefined,'note media-empty');
     empty.append(el('p','No photos yet. Photos you add for this business will appear here.'));
     if(canUpload)empty.append(el('p',nativeUploadPath?'Use Upload media above to add assets to this library.':'Use Upload photo above to add photos to this library.'));else if(reviewProPlan===true){const add=el('a','Finish Business Setup to enable uploads','text-link');add.href='/dashboard#business';empty.append(add);}
     else if(hasReview){empty.append(el('p','Photo uploads are included with Review Dino Pro','media-empty-upgrade'));const plans=el('a','View plans','text-link media-empty-upgrade media-plans-link');plans.href='/pricing';empty.append(plans);}
     grid.append(empty);
    }else grid.append(el('p','No matching assets.','note'));
   }
  }
  for(const field of [type,service,library,origin])field.addEventListener('change',()=>render());search.addEventListener('input',()=>render());more.addEventListener('click',()=>render(false));
  function updateBatch(){if(batchButton){batchButton.disabled=!selected.size;batchButton.textContent='Classify selected ('+selected.size+')';}}
  async function load(){
   const token=++serial;assets=[];grid.replaceChildren();links.replaceChildren();more.hidden=true;status.textContent='Loading media…';service.replaceChildren(option('','All services'));type.value='';library.value='';origin.value='';search.value='';canEdit=false;canUpload=false;nativeUploadPath=false;mapped=false;selected.clear();batchButton=null;
   const chosen=business.value;if(!chosen){status.textContent='Select a business.';return;}
   try{
    const data=await request('/api/media-catalog?businessId='+encodeURIComponent(chosen));
    if(token!==serial||!root.isConnected)return;
    if(data.businessId!==chosen||!Array.isArray(data.assets))throw Error('Media response did not match your business.');
    assets=data.assets;canEdit=data.permissions.edit===true;canUpload=data.permissions.upload===true||canEdit;mapped=data.mapped===true;nativeUploadPath=mapped&&canEdit;hasReview=data.permissions.review===true;reviewProPlan=await planReady;
    if(token!==serial||!root.isConnected)return;
    for(const name of [...new Set(assets.flatMap(a=>a.services))].sort())service.append(option(name,name));
    const counts=[assets.filter(a=>a.type==='photo').length+' photos',assets.filter(a=>a.type==='video').length+' videos',assets.filter(a=>a.type==='audio').length+' audio'];
    status.textContent=assets.length+' unique assets · '+counts.join(' · ')+(data.socialError?' · Social source unavailable, showing Review photos only.':!data.mapped?' · No Social Dino workspace linked for this business.':'');
    const nativeId=nativeUploadPath&&typeof data.socialBusinessId==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.socialBusinessId)?data.socialBusinessId:null;
    const nativeHref=nativeId?'/api/auth/go?product=social&view=mediaupload&businessId='+encodeURIComponent(nativeId):null;
    if(canUpload){
     if(nativeUploadPath){
      if(nativeHref){const upload=el('a','Upload media','primary');upload.href=nativeHref;links.append(upload);}
      else links.append(el('p','Shared upload is temporarily unavailable. Reopen the library after the workspace link is ready.','note'));
     }else{const upload=el('button','Upload photo','primary');upload.onclick=()=>uploadPhoto();links.append(upload);}
    }
    if(canEdit){if(nativeHref){const b=el('button','Record voice','secondary');b.onclick=()=>uploadMedia('recording');links.append(b);}batchButton=el('button','Classify selected (0)','secondary');batchButton.onclick=()=>batchClassify();links.append(batchButton);updateBatch();}if(data.permissions.review&&reviewProPlan===true)addLink('Use photos in Review Dino','review','posts');else if(data.permissions.review){const note=el('p','Photo uploads are included with Review Dino Pro. ','note media-upgrade-note');const plans=el('a','View plans','text-link media-plans-link');plans.href='/pricing';note.append(plans);links.append(note);}
    if(data.profileReady!==false&&data.permissions.social&&data.mapped)addLink('Open Social Dino media / editing','social','media');
    if(data.profileReady===false){const note=el('p','Social Dino editing unlocks after shared setup. ','note');const setup=el('a','Finish shared setup','text-link');setup.href='/dashboard#business';note.append(setup);links.append(note);}
    else if(!data.permissions.social){const note=el('p',"Social Dino isn't on your plan yet. ",'note media-plan-note');const plans=el('a','See plans','text-link media-plans-link');plans.href='/pricing';note.append(plans);links.append(note);}
    else if(!data.permissions.edit)links.append(el('span','Editing requires an owner or manager role.','note'));
    render();
    if(uploadRequested){uploadRequested=false;if(canUpload&&nativeHref)launchNative(nativeHref);else if(canUpload&&!nativeUploadPath)uploadPhoto();}
   }catch(e){if(token===serial){status.textContent=e.message;if(/setup incomplete|shared setup/i.test(e.message)){const setup=el('a','Finish shared setup','text-link');setup.href='/dashboard#business';links.append(setup);}}}
  }
 
 function dialog(title){const d=el('dialog');d.style.cssText='width:min(92vw,640px);border:1px solid #ccd5d2;border-radius:14px;padding:20px;max-height:90vh;overflow:auto';const h=el('h2',title),close=el('button','Close','secondary'),msg=el('p','','note');close.onclick=()=>d.close();d.append(h,close,msg);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();return {d,msg};}
 const action=(body)=>request('/api/media-catalog',{...body,businessId:business.value});
 const originSelect=value=>{const s=select('Media origin');for(const [k,v] of [['unknown','Not classified'],['real','Real business'],['stock','Stock'],['ai','AI-generated']])s.append(option(k,v));s.value=value||'unknown';return s;};
 const field=(d,label,node)=>{const l=el('label',label);l.style.cssText='display:grid;gap:8px;margin:14px 0';l.append(node);d.append(l);return node;};
 function batchClassify(){const {d,msg}=dialog('Classify selected unknown media'),o=field(d,'Origin',originSelect('unknown')),save=el('button','Save classification','primary'),chosen=business.value,ids=[...selected];d.append(el('p','Only classify assets whose actual origin you know. This does not grant permission to publish them.'),save);save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value||o.value==='unknown')throw Error('Choose a known origin for the selected assets.');await action({op:'label_batch',assetIds:ids,origin:o.value});d.close();load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}
 function editLabel(a){const {d,msg}=dialog('Classify media'),o=field(d,'Origin',originSelect(a.origin)),tags=field(d,'Service tags (separate with commas)',el('input'));tags.value=a.services.join(', ');const save=el('button','Save classification','primary');d.append(save);const chosen=business.value;save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');await action({op:'label',assetId:a.id,origin:o.value,services:tags.value.split(',').map(x=>x.trim()).filter(Boolean)});d.close();load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}
 async function imageFromBlob(blob){const u=URL.createObjectURL(blob);try{const img=new Image();img.src=u;await img.decode();if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>50000000)throw Error('Image dimensions are too large.');return img;}finally{URL.revokeObjectURL(u);}}
 function renderCanvas(img,w,h,mode){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);const scale=(mode==='fit'?Math.min:Math.max)(w/img.naturalWidth,h/img.naturalHeight),dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;ctx.drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh);return canvas;}
 function jpeg(canvas){for(const q of [.86,.72,.58,.42]){const data=canvas.toDataURL('image/jpeg',q).split(',')[1];if(data&&data.length<=2660000)return data;}throw Error('Image is too large. Try a smaller file.');}
 function consent(d){const c=el('input');c.type='checkbox';const l=el('label',' I own or have the necessary permission to use this media publicly for business marketing.');l.prepend(c);l.style.display='block';d.append(l);return c;}
 function checkBox(d,label){const c=el('input');c.type='checkbox';const l=el('label',' '+label);l.prepend(c);l.style.cssText='display:block;margin:12px 0';d.append(l);return c;}
 async function nativeUpload(file,kind,o,service,noPeople,ownRecording,chosen){
  if(chosen!==business.value)throw Error('Business changed.');
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  const fileName=(file.name||'Shared-photo.jpg').replace(/[^a-zA-Z0-9 ._-]/g,'-').replace(/^[^a-zA-Z0-9]+/,'').replace(/\.{2,}/g,'.').slice(0,140)||'Shared-media';
  if(chosen!==business.value)throw Error('Business changed.');
  const t=await action({op:'upload_ticket',fileName,mime:file.type,size:file.size,sha256,kind,origin:o,service:service.slice(0,100),confirm:true,noPeople,ownRecording});
  if(t.url!=='https://appsocial.localdino.com/api/internal/localdino/media-upload'||typeof t.token!=='string')throw Error('Invalid upload authorization.');
  const r=await fetch(t.url,{method:'POST',headers:{Authorization:'Bearer '+t.token,'Content-Type':file.type},body:file,credentials:'omit',redirect:'error'}),v=await r.json();if(!r.ok)throw Error(v.error||'Upload failed.');if(!v.indexed)return v.message||'File saved; indexing pending. Do not re-upload.';return v.approved?'Saved to native Social Dino library and ready for use.':'Saved to native library. Review before publishing.';
 }
 async function saveCanvas(canvas,o,service,c,n,chosen,name){if(!c.checked)throw Error('Confirm that this image may be used publicly.');if(nativeUploadPath){const bytes=Uint8Array.from(atob(jpeg(canvas)),x=>x.charCodeAt(0));return nativeUpload(new File([bytes],name||'Shared-photo-'+Date.now()+'.jpg',{type:'image/jpeg'}),'photo',o,service,!!n?.checked,false,chosen);}await action({op:'upload',data:jpeg(canvas),origin:o,service,confirm:true});return 'Saved to shared library.';}
 function uploadMedia(kind){
  const {d,msg}=dialog(kind==='broll'?'Upload B-roll or video':'Upload your recording or voice-over'),chosen=business.value,f=field(d,'Choose file',el('input'));f.type='file';f.accept=kind==='broll'?'video/mp4,video/quicktime,video/webm':'video/mp4,video/quicktime,video/webm,audio/mp4,audio/x-m4a,audio/m4a,audio/mpeg,audio/wav,audio/x-wav,audio/aac,.m4a,.mp3,.wav';const o=field(d,'Origin',originSelect('unknown')),s=field(d,'Service',el('input')),c=consent(d),n=checkBox(d,'There are no identifiable people or third-party voices in this file.'),own=kind==='recording'?checkBox(d,'This is my own authorized recording; no other identifiable people or voices.'):null;
  let recorded=null,stopRecording=null,stream=null;
  if(kind==='recording'){
   const start=el('button','Record my voice','secondary'),stop=el('button','Stop recording','secondary'),preview=el('audio');preview.controls=true;preview.hidden=true;stop.disabled=true;d.append(start,stop,preview);
   let audioUrl=null;d.addEventListener('close',()=>{if(stopRecording)stopRecording();stream?.getTracks().forEach(t=>t.stop());if(audioUrl)URL.revokeObjectURL(audioUrl);});
   start.onclick=async()=>{start.disabled=true;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!d.isConnected){stream.getTracks().forEach(t=>t.stop());return;}const ctx=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();const input=ctx.createMediaStreamSource(stream),processor=ctx.createScriptProcessor(4096,1,1),gain=ctx.createGain();gain.gain.value=0;input.connect(processor);processor.connect(gain);gain.connect(ctx.destination);const chunks=[];let samples=0;const cap=ctx.sampleRate*300;processor.onaudioprocess=e=>{const x=e.inputBuffer.getChannelData(0),take=Math.min(x.length,cap-samples);if(take>0){chunks.push(new Float32Array(x.subarray(0,take)));samples+=take;}if(samples>=cap)stopRecording?.();};stopRecording=()=>{if(!stopRecording)return;stopRecording=null;processor.disconnect();input.disconnect();stream.getTracks().forEach(t=>t.stop());ctx.close().catch(()=>{});const wav=new ArrayBuffer(44+samples*2),v=new DataView(wav);const word=(p,t)=>{for(let i=0;i<t.length;i++)v.setUint8(p+i,t.charCodeAt(i));};word(0,'RIFF');v.setUint32(4,36+samples*2,true);word(8,'WAVE');word(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,ctx.sampleRate,true);v.setUint32(28,ctx.sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);word(36,'data');v.setUint32(40,samples*2,true);let p=44;for(const ch of chunks)for(const x of ch){v.setInt16(p,Math.max(-1,Math.min(1,x))*32767,true);p+=2;}recorded=new File([wav],'Voice-over-'+Date.now()+'.wav',{type:'audio/wav'});if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(recorded);preview.src=audioUrl;preview.hidden=false;start.disabled=false;stop.disabled=true;msg.textContent='Recording ready. Review and upload when ready.';};stop.disabled=false;msg.textContent='Recording (up to 5 minutes)…';}catch(e){stream?.getTracks().forEach(t=>t.stop());msg.textContent='Microphone unavailable. You can upload a voice memo instead.';start.disabled=false;}};
   stop.onclick=()=>stopRecording?.();f.onchange=()=>{recorded=null;preview.hidden=true;};
  }
  const save=el('button','Upload to shared library','primary');d.append(save);save.onclick=async()=>{save.disabled=true;try{if(stopRecording)throw Error('Stop recording first.');if(!c.checked)throw Error('Confirm marketing permission.');const file=recorded||f.files[0];if(!file||!file.size)throw Error('Choose or record a file.');if(own?.checked&&o.value!=='real')throw Error('Choose Real business for your own recording.');msg.textContent='Uploading…';const result=await nativeUpload(file,kind,o.value,s.value.trim(),n.checked,!!own?.checked,chosen);msg.textContent=result;save.disabled=true;load();}catch(e){msg.textContent=e.message;save.disabled=false;}};
 }
 function uploadPhoto(){const {d,msg}=dialog('Upload a marketing photo'),f=field(d,'Photo (JPG, PNG, WebP)',el('input'));f.type='file';f.accept='image/jpeg,image/png,image/webp';const o=field(d,'Origin',originSelect('unknown')),s=field(d,'Service',el('input')),c=consent(d),n=checkBox(d,'No identifiable people are shown (ready for creative use).'),save=el('button','Upload to shared library','primary');d.append(save);const chosen=business.value;
 save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');if(!c.checked)throw Error('Confirm public marketing permission.');const file=f.files[0];if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>25000000)throw Error('Choose a supported image under 25 MB.');const img=await imageFromBlob(file),scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));const canvas=renderCanvas(img,Math.max(1,Math.round(img.naturalWidth*scale)),Math.max(1,Math.round(img.naturalHeight*scale)),'fit');const result=await saveCanvas(canvas,o.value,s.value.trim(),c,n,chosen,file.name.replace(/\.[^/.]+$/, '')+'-'+Date.now()+'.jpg');msg.textContent=result;load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}
 async function editPhoto(a){const {d,msg}=dialog('Platform image sizes'),chosen=business.value;msg.textContent='Loading original…';try{const x=await action({op:'bytes',assetId:a.id});const img=await imageFromBlob(new Blob([Uint8Array.from(atob(x.data),v=>v.charCodeAt(0))],{type:x.mime}));if(!d.isConnected)return;msg.textContent='Choose a format. The original will not change.';
 const presets={'Facebook landscape 1200 × 630':[1200,630],'Facebook square 1080 × 1080':[1080,1080],'Instagram portrait 1080 × 1350':[1080,1350],'Instagram square 1080 × 1080':[1080,1080],'Instagram Reels / TikTok 1080 × 1920':[1080,1920],'Google landscape 1200 × 900':[1200,900],'Google square 1080 × 1080':[1080,1080]};
 const p=field(d,'Platform format',select('Platform format'));for(const k of Object.keys(presets))p.append(option(k,k));const mode=field(d,'Fit / crop',select('Fit or crop'));mode.append(option('crop','Fill (center crop)'),option('fit','Fit (white padding)'));const area=el('div');d.append(area);let canvas;const draw=()=>{canvas=renderCanvas(img,...presets[p.value],mode.value);canvas.style.cssText='max-width:100%;max-height:340px;object-fit:contain;display:block;margin:auto';area.replaceChildren(canvas);};p.onchange=mode.onchange=draw;draw();
 const download=el('button','Download JPEG','secondary');download.onclick=()=>{const link=el('a');link.download=p.value.replace(/[^a-z0-9]+/gi,'-')+'.jpg';link.href='data:image/jpeg;base64,'+jpeg(canvas);link.click();};d.append(download);const c=consent(d),n=checkBox(d,'No identifiable people are shown (ready for creative use).'),save=el('button','Save resized copy to library','primary');d.append(save);save.onclick=async()=>{save.disabled=true;try{if(chosen!==business.value)throw Error('Business changed.');const result=await saveCanvas(canvas,a.origin,a.services[0]||'',c,n,chosen,'Resized-'+Date.now()+'.jpg');msg.textContent=result;load();}catch(e){msg.textContent=e.message;save.disabled=false;}};}catch(e){msg.textContent=e.message;}}
 business.addEventListener('change',()=>{uploadRequested=false;load();});
  if(!planReady)planReady=request('/api/auth/me').then(reviewProFromSession).catch(()=>false);
  request('/api/business-hub/businesses').then(d=>{
   if(!root.isConnected)return;
   const choices=(d.businesses||[]).filter(b=>b&&typeof b.businessId==='string'&&typeof b.name==='string');
   for(const b of choices)business.append(option(b.businessId,b.name));
   if(choices.length){
    if(initialBusinessId&&!choices.some(b=>b.businessId===initialBusinessId)){uploadRequested=false;business.value='';status.textContent='This business is not available in your Local Dino account. Choose a business to continue.';return;}
    business.value=initialBusinessId||(choices.find(b=>b.profileReady===true&&b.socialLinked)||choices.find(b=>b.profileReady===true)||choices[0]).businessId;load();
   }
   else{status.textContent='Finish Business Setup before opening the library.';const setup=el('a','Finish shared setup','text-link');setup.href='/dashboard#business';links.append(setup);}
  }).catch(e=>{status.textContent=e.message;});
 }
 window.LocalDinoMediaCatalog={mount};
})();
