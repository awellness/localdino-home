'use strict';
// UI contract only. The authenticated API adapter must be supplied after its
// schema and account scoping have been agreed. Never persist profile data locally.
(function (global) {
  const SECTIONS = [
    ['info','Business info','Name, contact and location'],
    ['services','Services','What your business offers'],
    ['brand','Brand identity','Logo, voice and audience'],
    ['media','Media','Photos, video and B-roll'],
    ['connections','Connections','Google, social and website'],
    ['automation','Automation','Posting and approvals']
  ];
  const FIELDS = {
    info: [
      ['name','Business name','text'], ['industry','Industry','text'],
      ['website','Website','url'], ['phone','Public phone','tel'],
      ['contact_email','Public contact email','email'], ['location','Location / service area','text'],
      ['description','Business description','textarea']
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
    return {accountId:snapshot.accountId,businessId:snapshot.businessId,revision:snapshot.revision,canEdit:snapshot.canEdit===true,profile,logoLabel:string(snapshot.logoLabel),connections:Array.isArray(snapshot.connections)?snapshot.connections.filter(x=>x&&typeof x.label==='string'&&typeof x.status==='string').map(x=>({label:x.label,status:x.status})):[],syncStatus:string(snapshot.syncStatus)};
  }
  function patchFor(original,draft) {
    const patch={};
    for(const key of [...keys,'services']) if(JSON.stringify(original[key])!==JSON.stringify(draft[key])) patch[key]=clone(draft[key]);
    return patch;
  }
  function validate(patch) {
    if (Object.hasOwn(patch,'name') && !patch.name.trim()) return 'Enter a business name.';
    if (patch.website) {
      try { const u=new URL(patch.website); if(!['https:','http:'].includes(u.protocol)||u.username||u.password) throw Error(); } catch { return 'Enter a valid website URL starting with https:// or http://.'; }
    }
    if(patch.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.contact_email)) return 'Enter a valid public contact email.';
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
  function mount(root,{adapter=null,linkFor}={}) {
    const doc=root.ownerDocument;
    let selected='info',notice='',failed=false,loading=!!adapter,disposed=false;
    const ctl=adapter?createController(adapter):null;
    const el=(tag,cls,txt)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
    const add=(parent,tag,cls,txt)=>{const n=el(tag,cls,txt);parent.append(n);return n;};
    const action=(parent,label,fn,cls='secondary')=>{const b=add(parent,'button',cls,label);b.type='button';b.addEventListener('click',fn);return b;};
    const link=(parent,label,module,view)=>{const a=add(parent,'a','secondary',label);a.href=linkFor(module,view);return a;};
    function draw(){
      if(disposed||!root.isConnected)return;
      root.replaceChildren();
      const editable=!!ctl?.snapshot?.canEdit&&!ctl.busy;
      const profile=ctl?.draft||{};
      const banner=add(root,'div','hub-banner');banner.setAttribute('role','status');
      add(banner,'strong','',loading?'Loading business profile…':ctl?.snapshot ? (editable?'Shared business profile':'Read-only business profile') : 'Shared setup is not connected yet');
      add(banner,'p','note',notice||(!ctl?.snapshot?'Your existing business records are unchanged. Use the current product setup links until shared saving is available.':ctl.snapshot.syncStatus||'Changes update the canonical profile. Product synchronization status is reported separately.'));
      if(failed)action(banner,'Retry loading',load);
      if(ctl?.snapshot) add(banner,'p','hub-context',profile.name||'Selected business');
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
          const input=add(wrap,type==='textarea'?'textarea':'input');
          if(type!=='textarea')input.type=type;else input.rows=3;
          input.disabled=!editable;input.value=profile[key]||'';
          input.addEventListener('input',()=>{profile[key]=input.value;refreshSave();});
        }
        if(selected==='brand'){
          const logo=add(panel,'div','hub-block');
          add(logo,'strong','','Business logo');
          add(logo,'p','note',ctl?.snapshot?.logoLabel||'Use the existing logo until shared asset references are connected.');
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
        link(panel,'Open existing media library','social','media');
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
        try{const saved=await promise;notice=saved.syncStatus||'Shared profile saved. Product sync has not been confirmed.';}
        catch(e){notice=e.status===409?'Someone updated this profile. Your edits are retained; reload and reconcile before saving.':e.message||'Could not save the shared profile.';}
        draw();
      },'primary');
      function refreshSave(){saveButton.disabled=!editable||!ctl?.dirty;saveMessage.textContent=editable?(ctl.dirty?'Unsaved changes':'No unsaved changes'):'Shared saving unavailable';}
      refreshSave();
      const existing=add(root,'div','hub-native');add(existing,'p','note','Existing product tools');const nativeActions=add(existing,'div','actions');
      link(nativeActions,'Review Dino setup','review','dashboard');link(nativeActions,'Social Dino setup','social','setup');
    }
    async function load(){loading=true;failed=false;notice='';draw();try{await ctl.load();}catch{notice='Unable to read the shared profile. Existing setup is still available.';failed=true;}finally{loading=false;draw();}}
    draw();if(adapter)load();
    return ()=>{disposed=true;};
  }
  const api={SECTIONS,normalize,patchFor,validate,createController,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else global.LocalDinoBusinessHub=api;
})(typeof window==='undefined'?globalThis:window);
