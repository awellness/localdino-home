'use strict';

// Server-verified dashboard display contract. /api/auth/me returns signed-in user and entitlements.
// Account-scoped, server-verified entitlement response:
// entitlements: { verified: true, plan: 'review_basic' | 'review_pro' | 'social' | 'complete' | 'none',
//                 modules?: { review: boolean, advanced: boolean, social: boolean, blog: boolean } }
// handoffs: { review: true } only after the receiving Review Dino bridge is deployed and tested.
// This file never grants access; each product must enforce its own permissions on the server.
const PLAN_NAMES = {agency:'Agency',review_social:'Review Dino Basic + Social Dino',review_basic:'Review Dino Basic',review_pro:'Review Dino Pro',social:'Social Dino',complete:'Local Dino Complete',none:'No active subscription'};
const PLAN_MODULES = {agency:['review','advanced','social','blog'],review_social:['review','social','blog'],review_basic:['review'],review_pro:['review','advanced'],social:['social','blog'],complete:['review','advanced','social','blog'],none:[]};
// Internal module key `advanced` is the Review Dino Pro entitlement alias.
const MODULE_NAMES = {review:'Review Dino',advanced:'Review Dino Pro',social:'Social Dino',blog:'Blog Dino'};
const VIEWS = {overview:'Overview',settings:'Settings',business:'Business Setup',media:'Media Library',approvals:'Approvals',ask:'Ask Dino','locked-advanced':'Review Dino Pro','locked-social':'Social Dino','locked-blog':'Blog Dino'};

function accessFor(session, module) {
  const e = session && session.entitlements;
  if (!e || e.verified !== true || !Object.hasOwn(MODULE_NAMES,module)) return 'unknown';
  if (e.modules && Object.hasOwn(e.modules,module) && typeof e.modules[module] === 'boolean') return e.modules[module] ? 'open' : 'locked';
  if (typeof e.plan !== 'string' || !Object.hasOwn(PLAN_MODULES,e.plan)) return 'unknown';
  return PLAN_MODULES[e.plan].includes(module) ? 'open' : 'locked';
}
function planName(session) {
  const e=session && session.entitlements;
  return e && e.verified===true && typeof e.plan==='string' && Object.hasOwn(PLAN_NAMES,e.plan) ? PLAN_NAMES[e.plan] : 'Beta workspace';
}
const REVIEW_ROUTES={dashboard:'/app.html',reviews:'/google.html',posts:'/google.html#posts',visibility:'/visibility.html',requests:'/app.html#cSlug'};
const SOCIAL_VIEWS=['home','new','posts','autopilot','blog','research','media','setup','connections','approve','calendar'];
function selectedBusinessReady(session){
  const hub=session&&session.hub;
  const businesses=hub&&Array.isArray(hub.businesses)?hub.businesses.filter(b=>b&&typeof b.businessId==='string'):[];
  if(!businesses.length)return false;
  const selectedId=hub.setup&&typeof hub.setup.businessId==='string'?hub.setup.businessId:'';
  const selected=(selectedId&&businesses.find(b=>b.businessId===selectedId))||businesses[0];
  return selected.profileReady===true;
}
function productUrl(session,module,view){
  if(module==='review'||module==='advanced'){
    const safe=Object.hasOwn(REVIEW_ROUTES,view)?view:'dashboard';
    const central = selectedBusinessReady(session) && (safe === 'dashboard' || safe === 'requests') ? '&central=1' : '';
    if(session?.handoffs?.review===true)return '/api/auth/go?product=review'+(view?'&view='+safe:'')+central;
    const route=REVIEW_ROUTES[safe], hashAt=route.indexOf('#');
    if(!central)return 'https://review.localdino.com'+route;
    return 'https://review.localdino.com'+(hashAt<0?route+'?central=1':route.slice(0,hashAt)+'?central=1'+route.slice(hashAt));
  }
  return '/api/auth/go?product=social'+(SOCIAL_VIEWS.includes(view)?'&view='+view:'');
}
function requestedProduct(search){return search==='?open=review'?'review':search==='?open=social'?'social':null;}
function getView(hash){const key=String(hash||'').replace(/^#/,'');return Object.hasOwn(VIEWS,key)?key:'overview';}
const REVIEW_ITEMS=[['Dashboard','review','dashboard'],['Reviews','advanced','reviews'],['Review page & QR','review','requests'],['Google Posts','advanced','posts'],['Visibility','advanced','visibility']];
const SOCIAL_ITEMS=[['Dashboard','social','home'],['Create','social','new'],['Content','social','posts'],['Autopilot','social','autopilot'],['Blog','blog','blog'],['Research','social','research']];
function lockedPlanHref(module){return module==='blog'?'/dashboard#locked-blog':module==='social'?'/dashboard#locked-social':module==='advanced'?'/dashboard#locked-advanced':'/pricing';}
function destination(session,m,v){return accessFor(session,m)==='locked'?lockedPlanHref(m):productUrl(session,m,v);}
if(typeof module!=='undefined'&&module.exports)module.exports={accessFor,planName,productUrl,getView,destination,lockedPlanHref,REVIEW_ITEMS,SOCIAL_ITEMS,requestedProduct,selectedBusinessReady};
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 let session=null, disposeHub=null, lastView='overview';
 const state=m=>accessFor(session,m);
 const status=m=>state(m)==='locked'?'🔒 Not included':state(m)==='open'?'Included':'Beta · access pending';
 const link=(label,m,v,cls='secondary')=>`<a class="${cls}" href="${destination(session,m,v)}">${state(m)==='locked'?'🔒 ':''}${label}${cls==='product-action'?' <span aria-hidden="true">→</span>':''}</a>`;
 const navLink=(label,icon,v)=>`<a class="side-link" href="#${v}" data-view="${v}"><span aria-hidden="true">${icon}</span>${label}</a>`;
 const finishSetup=()=>session?.hub&&!selectedBusinessReady(session)?'<p class="note finish-setup">Finish shared setup <a class="text-link" href="/dashboard#business">Business Setup</a></p>':'';
 const group=(name,m,items,img)=>`<details class="product-group" open><summary><img src="${img}" alt=""> <span>${name}</span>${state(m)==='locked'?'<span class="lock" aria-label="Not included">🔒</span>':''}<span class="chevron" aria-hidden="true">›</span></summary><div class="children">${items.map(([label,mod,view])=>link(label,mod,view,'child-link')).join('')}${m==='review'?finishSetup():''}</div></details>`;
 function navigation(){ $('navigation').innerHTML=`<div class="nav-label">WORKSPACE</div>${navLink('Overview','⌂','overview')}${navLink('Approvals','▣','approvals')}<hr><div class="nav-label">MARKETING</div>${group('Review Dino','review',REVIEW_ITEMS,'/assets/dinos/review-dino-96.png')}${group('Social Dino','social',SOCIAL_ITEMS,'/assets/dinos/social-dino-96.png')}<hr><div class="nav-label">BUSINESS</div>${navLink('Business Setup','▤','business')}${navLink('Media Library','▧','media')}${navLink('Ask Dino','✦','ask')}${navLink('Settings','⚙','settings')}<div class="side-footer">${planName(session)}</div>`;}
 const head=(title,sub)=>`<section class="welcome"><div><h1>${title}</h1><p>${sub}</p></div></section>`;
 const card=(title,desc,items)=>`<section class="account-card shared-card"><h2>${title}</h2><p class="note">${desc}</p><div class="actions">${items.join('')}</div></section>`;
 const planLock=(module)=>{const name=MODULE_NAMES[module]||'This product';return head(name,name+" isn't on your plan yet.")+`<section class="account-card"><p class="note">You can add ${name} from the plans page.</p><div class="actions"><a class="primary" href="/pricing">See plans</a><a class="secondary" href="#overview">Back to overview</a></div></section>`;};
 const lockedCard=(m,n)=>state(m)==='locked'&&(m==='social'||m==='blog')?`<p class="note">${n} isn't on your plan yet.</p><a class="product-action" href="${lockedPlanHref(m)}">See plans <span aria-hidden="true">→</span></a>`:link(state(m)==='locked'?'View plans':'Open '+n,m,m==='review'?'dashboard':'home','product-action');
 const overview=()=>head('Your business workspace','Manage your reviews and marketing from one place.')+`<section><div class="section-heading"><h2>Your products</h2><a class="text-link" href="/pricing">Compare plans →</a></div><div class="product-grid">${[['review','Review Dino','Local reputation, Google reviews and visibility','review'],['social','Social Dino','Create, publish and automate marketing content','social']].map(([m,n,d,img])=>`<article class="product"><div class="compact-product"><img src="/assets/dinos/${img}-dino-96.png" alt="" width="56" height="56"><div><h2>${n}</h2><p class="note">${d}</p></div></div><span class="status ${state(m)}">${status(m)}</span>${lockedCard(m,n)}${m==='review'?finishSetup():''}</article>`).join('')}</div></section>
 <section class="overview-resources"><h2>Business workspace</h2><a href="#business"><strong>Business Setup</strong><span>Information, services and connections →</span></a><a href="#approvals"><strong>Approvals</strong><span>Review replies, social content and blog drafts →</span></a><a href="#media"><strong>Media Library</strong><span>Business assets and B-roll →</span></a></section>`;
 const pages={
 overview,
 settings:()=>head('Settings','Manage your Local Dino sign-in and plan.')+`<section class="account-card"><h2>Account details</h2><div class="account-field"><span>Signed in as</span><strong id="account-email"></strong></div><div class="account-field"><span>Current access</span><strong>${planName(session)}</strong></div><p class="note">${session?.entitlements?.verified===true?'Your subscription access is based on your account’s verified plan.':'Subscription access is not connected yet. Existing beta permissions still apply in each workspace.'}</p><div class="actions"><a class="primary" href="/pricing">View plans</a><a class="secondary" href="/api/auth/logout">Sign out</a></div></section>`,
 business:()=>head('Business Setup','Manage your business information once, for both Dino products.')+'<p class="note"><a class="text-link" href="/onboarding.html">First-time setup</a> · <a class="text-link" href="/onboarding.html?preview=1">Preview setup wizard</a></p><div id="business-hub" class="hub-root"></div>',
 media:()=>head('Media Library','One library for business photos, videos, recordings and B-roll.')+'<div id="media-catalog"></div>',
 approvals:()=>head('Approvals','Open the existing queues. A combined live queue is not connected yet.')+card('Review Dino','Google reviews and posts.',[link('Review replies','advanced','reviews'),link('Google Posts','advanced','posts')])+card('Social Dino','Review social content and blog drafts.',[link('Content approvals','social','approve'),link('Blog drafts','blog','blog')]),
 ask:()=>head('Ask Dino','A shared cross-product assistant is planned.')+card('Existing assistants','Use the assistant in your current product while we connect shared business data.',[link('Review Dino','review','dashboard'),link('Social Dino','social','home')]),
 'locked-advanced':()=>planLock('advanced'),
 'locked-social':()=>planLock('social'),
 'locked-blog':()=>planLock('blog')
 };
 function render(){if(!session)return;const view=getView(location.hash);if(disposeHub){if(view===lastView)return;if(!disposeHub.canLeave()){if(location.hash!=='#'+lastView)location.hash='#'+lastView;return;}disposeHub();disposeHub=null;}lastView=view;document.querySelectorAll('[data-view]').forEach(a=>{if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});$('main-content').innerHTML=pages[view]();if(view==='business'&&window.LocalDinoBusinessHub)disposeHub=window.LocalDinoBusinessHub.mount($('business-hub'),{adapter:window.LocalDinoBusinessHub.createHttpAdapter(fetch),linkFor:(m,v)=>destination(session,m,v)});if(view==='media'&&window.LocalDinoMediaCatalog){const q=new URLSearchParams(location.search);const initialBusinessId=q.get('mediaBusiness')||'',initialUpload=q.get('upload')==='1';if(initialBusinessId||initialUpload)history.replaceState(null,'','/dashboard#media');window.LocalDinoMediaCatalog.mount($('media-catalog'),{linkFor:(m,v)=>destination(session,m,v),reviewPro:accessFor(session,'advanced')==='open',initialBusinessId,initialUpload});}const email=typeof session.email==='string'?session.email:'';if(view==='settings')$('account-email').textContent=email||'Signed in';$('header-avatar').textContent=email?email.split('@')[0].slice(0,2).toUpperCase():'LD';}
 function setNavOpen(open){const toggle=$('nav-toggle'),nav=$('workspace-nav');if(!toggle||!nav)return;if(open)nav.classList.add('is-open');else nav.classList.remove('is-open');toggle.setAttribute('aria-expanded',open?'true':'false');toggle.setAttribute('aria-label',open?'Close menu':'Menu');}
 function bindMobileNav(){const toggle=$('nav-toggle'),nav=$('workspace-nav');if(!toggle||!nav||toggle.dataset.bound==='1')return;toggle.dataset.bound='1';setNavOpen(false);toggle.addEventListener('click',()=>setNavOpen(toggle.getAttribute('aria-expanded')!=='true'));nav.addEventListener('click',event=>{if(event.target&&event.target.closest&&event.target.closest('a'))setNavOpen(false);});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){setNavOpen(false);toggle.focus();}});window.addEventListener('resize',()=>{if(window.innerWidth>650)setNavOpen(false);});}
 function rememberMediaLaunch(){
  if(location.hash!=='#media'||typeof sessionStorage==='undefined')return;
  try{const q=new URLSearchParams(location.search),id=q.get('mediaBusiness');if(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id||'')) sessionStorage.setItem('ld.pendingMediaLaunch',JSON.stringify({id,upload:q.get('upload')==='1',at:Date.now()}));}catch{}
 }
 function restoreMediaLaunch(){
  if(typeof sessionStorage==='undefined')return;
  try{const raw=sessionStorage.getItem('ld.pendingMediaLaunch');sessionStorage.removeItem('ld.pendingMediaLaunch');if(!raw||location.search||location.hash)return;const x=JSON.parse(raw);if(Date.now()-x.at<600000&&Date.now()>=x.at&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x.id||''))history.replaceState(null,'','/dashboard?mediaBusiness='+encodeURIComponent(x.id)+(x.upload?'&upload=1':'')+'#media');}catch{}
 }
 async function start(){$('loading').hidden=false;$('auth-error').hidden=true;$('workspace').hidden=true;try{const res=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(res.status===401){rememberMediaLaunch();location.replace('/login');return;}if(!res.ok)throw Error('Session lookup failed');const data=await res.json();if(data.signedIn!==true){rememberMediaLaunch();location.replace('/login');return;}session=data;restoreMediaLaunch();try{const hubRes=await fetch('/api/business-hub/businesses',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(hubRes.ok){const hub=await hubRes.json();if(hub&&Array.isArray(hub.businesses))session.hub={businesses:hub.businesses,setup:hub.setup&&typeof hub.setup==='object'?hub.setup:null};}}catch{/* Review editing stays available until shared setup readiness is known. */}if(data.entitlements?.verified===true&&!data.entitlements.account_id&&!['none','agency'].includes(data.entitlements.plan)){try{const onboarding=await fetch('/api/onboarding',{credentials:'same-origin',cache:'no-store'});if(onboarding.ok&&(await onboarding.json()).state==='ready'){location.replace('/onboarding.html');return;}}catch{/* Existing workspace navigation remains available. */}}const product=requestedProduct(location.search);if(product){if(accessFor(session,product)==='locked'&&(product==='social'||product==='blog')){location.hash='#locked-'+product;}else{location.replace(destination(session,product,product==='review'?'dashboard':'home'));return;}}navigation();bindMobileNav();render();$('workspace').hidden=false;$('loading').hidden=true;}catch{$('loading').hidden=true;$('auth-error').hidden=false;}}
 window.addEventListener('hashchange',()=>{render();setNavOpen(false);$('main-content').focus({preventScroll:true});window.scrollTo(0,0);});$('retry').addEventListener('click',start);start();
}

