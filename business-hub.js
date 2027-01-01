'use strict';
// Shared profile UI. No browser-local profile data or identity fallback.
(function (global) {
  const SECTIONS = [
    ['info','Business info','Name, contact and location'],
    ['services','Services','What your business offers'],
    ['brand','Brand identity','Logo, voice and audience'],
    ['media','Media','Photos, video and B-roll'],
    ['connections','Connections','Google, social and website'],
    ['automation','Automation','Posting and approvals']
  ];
  const INDUSTRY_LABELS = {
    medical:'Medical / wellness clinic', medspa:'Med spa / aesthetics', dental:'Dental office',
    chiro:'Chiropractic / physical therapy', salon:'Salon / barber / beauty', restaurant:'Restaurant / cafe',
    plumbing:'Plumbing', roofing:'Roofing', hvac:'Heating & air conditioning (HVAC)', electrical:'Electrician',
    landscaping:'Landscaping & lawn care', home:'Home services / contractor', auto:'Auto service / dealership',
    fitness:'Gym / fitness / yoga', advertising:'Marketing / advertising agency',
    professional:'Legal / financial / professional', realestate:'Real estate', retail:'Retail / shop', other:'Other'
  };
  function industryChoices(current) {
    const value = string(current);
    const choices = Object.entries(INDUSTRY_LABELS);
    if (value && !Object.hasOwn(INDUSTRY_LABELS, value)) choices.push([value, value]);
    return choices;
  }
  function industryLabel(value) {
    const key = string(value);
    return Object.hasOwn(INDUSTRY_LABELS, key) ? INDUSTRY_LABELS[key] : key;
  }
  const FIELDS = {
    info: [
      ['name','Business name','text'], ['industry','Industry','select'],
      ['website','Website','url'], ['phone','Public phone','tel'],
      ['contact_email','Public contact email','email'], ['location','Location / service area','text'],
      ['description','Business description','textarea'], ['specialty','Specialty','text']
    ],
    brand: [
      ['brand_color','Brand color (hex)','text'], ['brand_voice','Brand voice','textarea'],
      ['audience','Target audience','textarea'], ['differentiators','What makes your business different?','textarea']
    ]
  };
  const keys = [...FIELDS.info,...FIELDS.brand].map(f=>f[0]);
  const clone = value => JSON.parse(JSON.stringify(value));
  const string = v => typeof v === 'string' ? v : '';
  function normalize(snapshot) {
    if (!snapshot || typeof snapshot.businessId !== 'string' || !snapshot.businessId ||
        typeof snapshot.accountId !== 'string' || !snapshot.accountId ||
        typeof snapshot.revision !== 'string' || !snapshot.revision ||
        !snapshot.profile || typeof snapshot.profile !== 'object' || Array.isArray(snapshot.profile)) throw Error('Invalid profile response');
    const profile = {};
    for (const key of keys) profile[key] = string(snapshot.profile[key]);
    const raw = snapshot.profile.services;
    if (!Array.isArray(raw) || raw.some(s=>!s || typeof s.name !== 'string' || !s.name.trim() || typeof s.description !== 'string' || (s.id!==undefined && typeof s.id!=='string'))) throw Error('Invalid service list');
    profile.services = raw.map(s=>({...(s.id ? {id:s.id}:{}),name:s.name,description:s.description}));
    profile.logoAssetId=typeof snapshot.profile.logoAssetId==='string'?snapshot.profile.logoAssetId:null;
    return {accountId:snapshot.accountId,businessId:snapshot.businessId,revision:snapshot.revision,canEdit:snapshot.canEdit===true,profile,logoLabel:string(snapshot.logoLabel),logoOptions:Array.isArray(snapshot.logoOptions)?snapshot.logoOptions.filter(a=>a&&typeof a.id==='string'&&typeof a.label==='string').map(a=>({id:a.id,label:a.label})):[],sync:snapshot.sync&&typeof snapshot.sync==='object'?{review:string(snapshot.sync.review),social:string(snapshot.sync.social)}:null,connections:Array.isArray(snapshot.connections)?snapshot.connections.filter(x=>x&&typeof x.label==='string'&&typeof x.status==='string').map(x=>({label:x.label,status:x.status})):[],syncStatus:string(snapshot.syncStatus)};
  }
  function patchFor(original,draft) {
    const patch={};
    for(const key of [...keys,'services','logoAssetId']) if(JSON.stringify(original[key])!==JSON.stringify(draft[key])) patch[key]=clone(draft[key]);
    return patch;
  }
  function validate(patch) {
    if (Object.hasOwn(patch,'name') && !patch.name.trim()) return 'Enter a business name.';
    if (patch.website) {
      try { const u=new URL(patch.website); if(!['https:','http:'].includes(u.protocol)||u.username||u.password) throw Error(); } catch { return 'Enter a valid website URL starting with https:// or http://.'; }
    }
    if(patch.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.contact_email)) return 'Enter a valid public contact email.';
    if(patch.specialty && patch.specialty.length>120) return 'Specialty must be 120 characters or fewer.';
    if(patch.brand_color && !/^#[0-9a-f]{6}$/i.test(patch.brand_color)) return 'Use a six-digit hex color, such as #117567.';
    if(patch.services && patch.services.some(s=>!s.name.trim())) return 'Give each service a name.';
    if(patch.services && new Set(patch.services.map(s=>s.name.trim())).size!==patch.services.length) return 'Service names must be distinct. Review duplicate entries.';
    return '';
  }
  function createController(adapter) {
    let snapshot=null,draft=null,busy=false;
    return {
      get snapshot(){return snapshot;},get draft(){return draft;},get busy(){return busy;},
      get dirty(){return !!snapshot&&Object.keys(patchFor(snapshot.profile,draft)).length>0;},
      async load(){if(busy)throw Error('Operation in progress');busy=true;try{const next=normalize(await adapter.load());snapshot=next;draft=clone(next.profile);return next;}finally{busy=false;}},
      async save(){
        if(!snapshot?.canEdit||busy)throw Error('Editing is not available.');
        const patch=patchFor(snapshot.profile,draft);
        const problem=validate(patch);if(problem)throw Error(problem);
        if(!Object.keys(patch).length)return snapshot;
        busy=true;
        try{
          const next=normalize(await adapter.save({revision:snapshot.revision,patch}));
          if(next.accountId!==snapshot.accountId||next.businessId!==snapshot.businessId)throw Error('Business changed. Reload before editing again.');
          snapshot=next;draft=clone(next.profile);return next;
        }finally{busy=false;}
      }
    };
  }
  const SETUP_COPY = {
    not_signed_in: {title:'Sign in to continue', note:'Sign in to Local Dino to open Business Setup.', action:'login'},
    hub_unavailable: {title:'Temporarily unavailable, try again', note:'Shared business setup could not be loaded.', action:'retry'},
    business_not_created: {title:'Create your business first', note:'Start first-time setup to create your shared business profile.', action:'onboarding'},
    profile_missing: {title:'Setting up your shared profile', note:'Local Dino is connecting this business to the shared profile.', action:null},
    owner_approval_required: {title:'Ask the business owner to finish setup', note:'This business is not ready for shared editing yet.', action:null},
    complete: {title:'Shared business profile', note:'Changes update your business profile. Review Dino and Social Dino may take a moment to show the update.', action:null}
  };
  function setupView(code) {
    return SETUP_COPY[code] || SETUP_COPY.hub_unavailable;
  }
  function codeFromFailure(error) {
    if (error?.code && SETUP_COPY[error.code]) return error.code;
    if (error?.status===401) return 'not_signed_in';
    if (error?.status===503) return 'hub_unavailable';
    if (error?.status===409) return 'profile_missing';
    return 'hub_unavailable';
  }
  function createHttpAdapter(fetcher) {
    let active=null;
    const adapter={setup:null};
    const request=async(path,options={})=>{
      const res=await fetcher(path,{credentials:'same-origin',cache:'no-store',...options,headers:{Accept:'application/json',...options.headers}});
      let data;try{data=await res.json();}catch{throw Object.assign(Error('Invalid shared profile response.'),{status:res.status||503,code:'hub_unavailable'});}
      if(!res.ok)throw Object.assign(Error(typeof data?.error==='string'?data.error:'Shared request failed.'),{status:res.status,code:data?.code||data?.state});
      return data;
    };
    adapter.list=async()=>{const r=await request('/api/business-hub/businesses');if(!Array.isArray(r.businesses))throw Error('Invalid business list.');adapter.setup=r.setup&&typeof r.setup==='object'?r.setup:null;return r.businesses.filter(b=>b&&typeof b.businessId==='string'&&typeof b.accountId==='string'&&typeof b.name==='string').map(b=>({businessId:b.businessId,accountId:b.accountId,name:b.name,role:typeof b.role==='string'?b.role:'',isOwner:b.isOwner===true||b.role==='owner',socialLinked:b.socialLinked===true,profileReady:b.profileReady===true}));};
    adapter.select=business=>{active=business||null;};
    adapter.load=async()=>{if(!active)throw Error('Select a business.');const chosen=active;const result=await request('/api/account/profile?businessId='+encodeURIComponent(chosen.businessId));if(result.businessId!==chosen.businessId||result.accountId!==chosen.accountId)throw Error('Business response did not match your selection.');return result;};
    adapter.save=async body=>{if(!active)throw Error('Select a business.');const chosen=active;return request('/api/account/profile?businessId='+encodeURIComponent(chosen.businessId),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});};
    return adapter;
  }
  function mount(root,{adapter=null,linkFor}={}) {
    const doc=root.ownerDocument;
    let selected='info',notice='',failed=false,loading=!!adapter,disposed=false,businesses=[],active=null,setup=null,setupCode=null;
    let ctl=adapter&&!adapter.list?createController(adapter):null;
    const el=(tag,cls,txt)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
    const add=(parent,tag,cls,txt)=>{const n=el(tag,cls,txt);parent.append(n);return n;};
    const action=(parent,label,fn,cls='secondary')=>{const b=add(parent,'button',cls,label);b.type='button';b.addEventListener('click',fn);return b;};
    const link=(parent,label,module,view)=>{const a=add(parent,'a','secondary',label);a.href=linkFor(module,view);return a;};
    function draw(){
      if(disposed||!root.isConnected)return;
      root.replaceChildren();
      const syncBlocked=Object.values(ctl?.snapshot?.sync||{}).some(v=>['pending','conflict','failed','partial'].includes(v));
      const editable=!!ctl?.snapshot?.canEdit&&!ctl.busy&&!syncBlocked;
      const profile=ctl?.draft||{};
      const banner=add(root,'div','hub-banner');banner.setAttribute('role','status');
      const view=setupCode?setupView(setupCode):null;
      const adopting=setupCode==='profile_missing'||(loading&&active&&active.profileReady===false&&active.isOwner);
      add(banner,'strong','',adopting?'Setting up your shared profile':loading?'Loading business profile…':view?view.title:ctl?.snapshot ? (editable?'Shared business profile':'Read-only business profile') : 'Shared business profile');
      if(adopting)add(banner,'div','hub-spinner','');
      add(banner,'p','note',notice||(view?view.note:ctl?.snapshot?(ctl.snapshot.syncStatus||'Changes update your business profile. Review Dino and Social Dino may take a moment to show the update.'):'Choose a business to open its shared profile.'));
      if(setupCode==='not_signed_in'){const a=add(banner,'a','primary','Log in');a.href='/login';}
      if(setupCode==='business_not_created'){const a=add(banner,'a','primary','Start business setup');a.href='/onboarding.html';}
      if(failed||setupCode==='hub_unavailable')action(banner,'Retry',()=>{if(ctl?.dirty&&!global.confirm('Discard unsaved edits and reload?'))return;active?load():loadBusinesses();});
      if(ctl?.snapshot) add(banner,'p','hub-context',profile.name||'Selected business');
      if(adapter?.list&&businesses.length){
        const chooser=add(root,'div','hub-chooser');const label=add(chooser,'label','hub-field');add(label,'span','','Active business');
        const select=add(label,'select');const placeholder=add(select,'option','','Choose a business');placeholder.value='';
        for(const b of businesses){const o=add(select,'option','',b.name+(b.socialLinked?' · Social Dino linked':''));o.value=b.businessId;}
        select.value=active?.businessId||'';select.disabled=loading||!!ctl?.busy||!businesses.length;
        select.addEventListener('change',()=>{if(ctl?.dirty&&!global.confirm('Discard unsaved changes and switch business?')){select.value=active?.businessId||'';return;}selectBusiness(businesses.find(b=>b.businessId===select.value)||null);});
        if(active&&!active.socialLinked)add(chooser,'p','note','Social Dino is not linked for this business. Linking requires a verified workspace and your approval.');
      }
      if(setupCode&&setupCode!=='complete'&&!ctl?.snapshot)return;
      if(ctl?.snapshot?.sync){
        const status=add(root,'div','hub-sync');
        const labels={pending:'Updating',synced:'Up to date',conflict:'Needs review',failed:'Could not update',not_connected:'Not connected',not_required:'Not on this plan',partial:'Partly updated'};
        for(const [key,name] of [['review','Review Dino'],['social','Social Dino']])add(status,'span','',name+': '+(labels[ctl.snapshot.sync[key]]||'Not confirmed'));
        action(status,'Refresh status',()=>{if(!ctl?.busy&&!ctl?.dirty)load();}).disabled=loading||!!ctl?.busy||!!ctl?.dirty;
      }
      const layout=add(root,'div','hub-layout');
      const steps=add(layout,'nav','hub-steps');steps.setAttribute('aria-label','Business setup sections');
      for(const [id,title,desc] of SECTIONS){
        const b=action(steps,'',()=>{selected=id;draw();},'hub-step');
        if(id===selected)b.setAttribute('aria-current','step');
        add(b,'strong','',title);add(b,'span','',desc);
      }
      const panel=add(layout,'section','hub-panel');
      add(panel,'h2','',SECTIONS.find(s=>s[0]===selected)[1]);
      if(FIELDS[selected]){
        const grid=add(panel,'div','hub-fields');
        for(const [key,label,type] of FIELDS[selected]){
          const wrap=add(grid,'label',type==='textarea'?'hub-field wide':'hub-field');
          add(wrap,'span','',label);
          if(key==='industry'){
            const input=add(wrap,'select');
            const blank=add(input,'option','','Choose an industry');blank.value='';
            for(const [value,text] of industryChoices(profile[key])){const option=add(input,'option','',text);option.value=value;}
            input.disabled=!editable;input.value=profile[key]||'';
            input.addEventListener('change',()=>{profile[key]=input.value;refreshSave();});
          }else{
            const input=add(wrap,type==='textarea'?'textarea':'input');
            if(type!=='textarea')input.type=type;else input.rows=3;
            input.disabled=!editable;input.value=profile[key]||'';
            input.addEventListener('input',()=>{profile[key]=input.value;refreshSave();});
          }
        }
        if(selected==='brand'){
          const logo=add(panel,'div','hub-block');
          add(logo,'strong','','Business logo');
          add(logo,'p','note',ctl?.snapshot?.logoLabel||'Your existing product logos are preserved. Shared logo replacement is not enabled yet.');
          if(ctl?.snapshot?.logoOptions.length){
            const logoSelect=add(logo,'select','hub-logo-select');logoSelect.setAttribute('aria-label','Business logo');
            const none=add(logoSelect,'option','','No shared logo selected');none.value='';
            for(const asset of ctl.snapshot.logoOptions){const o=add(logoSelect,'option','',asset.label);o.value=asset.id;}
            logoSelect.value=profile.logoAssetId||'';logoSelect.disabled=true;
            logoSelect.addEventListener('change',()=>{profile.logoAssetId=logoSelect.value||null;refreshSave();});
          }
          link(logo,'Manage existing logo','social','setup');
        }
      }else if(selected==='services'){
        add(panel,'p','note','Keep service names and descriptions consistent across both products.');
        for(const [i,service] of (profile.services||[]).entries()){
          const row=add(panel,'div','hub-service');
          for(const [key,label] of [['name','Service name'],['description','Description']]){
            const labelEl=add(row,'label','hub-field');add(labelEl,'span','',label);
            const input=add(labelEl,key==='description'?'textarea':'input');input.value=service[key];input.disabled=!editable;
            input.addEventListener('input',()=>{service[key]=input.value;refreshSave();});
          }
          const remove=action(row,'Remove service',()=>{if(global.confirm('Remove this service from the shared profile?')){profile.services.splice(i,1);draw();}});
          remove.disabled=!editable;
        }
        if(!profile.services?.length)add(panel,'p','note',ctl?.snapshot?'No services listed.':'Your service list will appear here when connected.');
        action(panel,'+ Add service',()=>{profile.services.push({name:'',description:''});draw();}).disabled=!editable;
      }else if(selected==='media'){
        add(panel,'p','note','Keep real business assets, AI-generated media and stock separate, with service tags and usage rights.');
        const list=add(panel,'div','hub-resource-list');
        for(const label of ['Business photos & video','B-roll & recordings','Stock & AI-generated assets'])add(list,'div','hub-resource',label);
        const library=add(panel,'a','secondary','Open Media Library');library.href='/dashboard#media';
      }else if(selected==='connections'){
        add(panel,'p','note','Connect accounts from their existing secure setup screens. No credentials are displayed here.');
        for(const c of ctl?.snapshot?.connections||[]){const row=add(panel,'div','account-field');add(row,'span','',c.label);add(row,'strong','',c.status);}
        const actions=add(panel,'div','actions');link(actions,'Google Business Profile','advanced','reviews');link(actions,'Social / WordPress / Drive','social','connections');
      }else{
        add(panel,'p','note','Keep current posting schedules and approval rules. Shared automation settings are not connected yet.');
        link(panel,'Open existing Autopilot','social','autopilot');
      }
      const saveBar=add(panel,'div','hub-save');
      const saveMessage=add(saveBar,'span','note');
      const saveButton=action(saveBar,'Save shared changes',async()=>{
        notice='';const promise=ctl.save();draw();
        try{const saved=await promise;notice=saved.syncStatus||'Business profile saved. Review Dino and Social Dino will pick up the changes shortly.';}
        catch(e){if(e.status===409)failed=true;notice=setupView(codeFromFailure(e)).note;}
        draw();
      },'primary');
      function refreshSave(){saveButton.disabled=!editable||!ctl?.dirty;saveMessage.textContent=editable?(ctl.dirty?'Unsaved changes':'No unsaved changes'):(syncBlocked?'Wait until Review Dino and Social Dino finish updating':'Shared saving unavailable');}
      refreshSave();
      const existing=add(root,'div','hub-native');add(existing,'p','note','Open product setup directly');const nativeActions=add(existing,'div','actions');
      link(nativeActions,'Review Dino setup','review','dashboard');link(nativeActions,'Social Dino setup','social','setup');
    }
    async function load(){if(!ctl)return;if(active&&!active.profileReady&&!active.isOwner){loading=false;failed=false;setupCode='owner_approval_required';notice=setupView(setupCode).note;draw();return;}loading=true;failed=false;notice='';if(active&&!active.profileReady)setupCode='profile_missing';draw();try{await ctl.load();setupCode='complete';if(active)active.profileReady=true;}catch(e){setupCode=codeFromFailure(e);notice=setupView(setupCode).note;failed=setupCode==='hub_unavailable';}finally{loading=false;draw();}}
    async function selectBusiness(b){active=b;adapter.select(b);ctl=b?createController(adapter):null;notice='';failed=false;setupCode=b&&!b.profileReady?(b.isOwner?'profile_missing':'owner_approval_required'):null;draw();if(b)await load();}
    async function loadBusinesses(){if(!adapter?.list)return;loading=true;failed=false;notice='';setupCode=null;draw();try{businesses=await adapter.list();setup=adapter.setup||null;if(setup?.state&&setup.state!=='complete'&&!businesses.length){setupCode=setup.state;return;}if(!businesses.length){setupCode=setup?.state||'business_not_created';return;}const ready=businesses.filter(b=>b.profileReady);if(ready.length===1)await selectBusiness(ready[0]);else if(businesses.length===1)await selectBusiness(businesses[0]);else if(setup?.state&&setup.state!=='complete')setupCode=setup.state;}catch(e){setupCode=codeFromFailure(e);notice=setupView(setupCode).note;failed=setupCode==='hub_unavailable';}finally{loading=false;draw();}}
    const beforeUnload=e=>{if(ctl?.dirty||ctl?.busy){e.preventDefault();e.returnValue='';}};
    global.addEventListener?.('beforeunload',beforeUnload);
    draw();if(adapter?.list)loadBusinesses();else if(adapter)load();
    const timer=global.setInterval?.(()=>{if(!disposed&&!loading&&ctl?.snapshot&&!ctl.busy&&!ctl.dirty&&Object.values(ctl.snapshot.sync||{}).includes('pending'))load();},10000);
    const dispose=()=>{disposed=true;if(timer)global.clearInterval?.(timer);global.removeEventListener?.('beforeunload',beforeUnload);};
    dispose.canLeave=()=>!ctl?.busy&&(!ctl?.dirty||global.confirm('Discard unsaved business changes?'));
    return dispose;
  }
  const api={SECTIONS,INDUSTRY_LABELS,industryChoices,industryLabel,normalize,patchFor,validate,createController,createHttpAdapter,mount,setupView,codeFromFailure};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else global.LocalDinoBusinessHub=api;
})(typeof window==='undefined'?globalThis:window);
