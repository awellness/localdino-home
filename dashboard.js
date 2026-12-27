'use strict';

// Display contract only. /api/auth/me currently returns signedIn and email.
// A future account-scoped, server-verified entitlement response can add:
// entitlements: { verified: true, plan: 'review_basic' | 'review_advanced' | 'social' | 'complete' | 'none',
//                 modules?: { review: boolean, advanced: boolean, social: boolean, blog: boolean } }
// handoffs: { review: true } only after the receiving Review Dino bridge is deployed and tested.
// This file never grants access; each product must enforce its own permissions on the server.
const PLAN_NAMES = {review_basic:'Review Dino Basic',review_advanced:'Review Dino Advanced',social:'Social Dino',complete:'Local Dino Complete',none:'No active subscription'};
const PLAN_MODULES = {review_basic:['review'],review_advanced:['review','advanced'],social:['social','blog'],complete:['review','advanced','social','blog'],none:[]};
const MODULE_NAMES = {review:'Review Dino',advanced:'Review Dino Advanced',social:'Social Dino',blog:'Blog Dino'};
const VIEWS = {overview:'Overview',create:'Create',approvals:'Approvals',calendar:'Calendar',review:'Review Dino',social:'Social Dino',content:'Content',video:'Video Editor',autopilot:'Autopilot',blog:'Blog Dino',research:'Research',media:'Media Library',settings:'Settings',ask:'Ask Dino'};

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
function productUrl(session, module) {
  if (module === 'review' || module === 'advanced') {
    // The parent has a review handoff target, but the receiving page is not yet on Review Dino main.
    // Keep the existing workspace reachable until the verified handoff capability is supplied.
    return session && session.handoffs && session.handoffs.review === true ? '/api/auth/go?product=review' : 'https://review.localdino.com/app.html';
  }
  return '/api/auth/go?product=social';
}
function getView(hash) { const key=String(hash||'').replace(/^#/,''); return Object.hasOwn(VIEWS,key) ? key : 'overview'; }
if (typeof module !== 'undefined' && module.exports) module.exports={accessFor,planName,productUrl,getView};

if (typeof document !== 'undefined') {
  const $=id=>document.getElementById(id);
  let session=null;
  const labels={open:'Included',locked:'Locked',unknown:'Beta · access pending'};
  const state=m=>accessFor(session,m);
  const badge=m=>`<span class="status ${state(m)}">${state(m)==='locked'?'🔒 ':''}${labels[state(m)]}</span>`;
  const action=(m,label,kind='primary')=>state(m)==='locked'?`<a class="secondary" href="/pricing">🔒 View plans</a>`:`<a class="${kind}" href="${productUrl(session,m)}">${label||'Open '+MODULE_NAMES[m]} <span aria-hidden="true">↗</span></a>`;
  const heading=(title,sub)=>`<div class="heading"><div><h1>${title}</h1><p>${sub}</p></div><span class="status ${planName(session)==='Beta workspace'?'unknown':''}">${planName(session)}</span></div>`;
  const notice=()=>session?.entitlements?.verified===true?'':`<div class="plan-notice"><div><strong>Beta workspace</strong><p>Subscription access is not connected yet. Your existing workspaces are still available according to their own beta permissions; no subscription is assumed.</p></div><a class="text-link" href="/pricing">View planned pricing →</a></div>`;
  const engine=(m,title,sub,desc,items,img)=>`<article class="card engine"><div class="engine-top">${img?`<img src="${img}" alt="">`:`<span class="engine-logo" aria-hidden="true">✎</span>`}<div class="engine-name"><h2>${title}</h2><small>${sub}</small></div>${badge(m)}</div><p>${desc}</p><ul>${items.map(s=>`<li>${s}</li>`).join('')}</ul><div class="actions">${action(m,'Open '+title)}<a class="text-link" href="#${m==='advanced'?'review':m}">Explore tools →</a></div></article>`;
  const row=(ico,title,sub,m,cta,cls='')=>`<div class="list-row"><span class="row-icon ${cls}" aria-hidden="true">${ico}</span><div class="row-main"><strong>${title}</strong><small>${sub}</small></div>${action(m,cta,'secondary')}</div>`;
  const list=(title,rows)=>`<section class="card list-card"><div class="list-head"><h2>${title}</h2></div>${rows}</section>`;
  const detail=(ico,title,desc,m,cta)=>`<article class="card detail-card"><span class="row-icon" aria-hidden="true">${ico}</span><h3>${title}</h3><p>${desc}</p>${action(m,cta,'secondary')}</article>`;
  const locked=(m)=>`<section class="card locked-panel"><span class="status locked">🔒 Not included in your plan</span><h2>Unlock ${MODULE_NAMES[m]}</h2><p>Compare Local Dino plans to add this product to your workspace.</p><a class="primary" href="/pricing">Explore plans</a></section>`;
  const reviewNotice=()=>session?.handoffs?.review===true?'':`<p class="note">Review Dino opens its existing workspace. You may need to sign in there until its Local Dino handoff is ready.</p>`;
  const socialTools=[['＋','Create Studio','Record, upload clips, assemble B-roll, or make graphics and carousels.','Open Social Dino'],['▦','Content','Open the full content, drafts and approval workspace.','Open Social Dino'],['▶','Video Editor','Use the existing editing, recording and video production tools.','Open Social Dino'],['✦','Autopilot','Manage your content schedule and automated production.','Open Social Dino'],['⌕','Research','Find service research, saved ideas and content hooks.','Open Social Dino'],['▧','Media Library','Find or upload approved media and service-specific B-roll.','Open Social Dino']];
  const pages={
    overview:()=>heading('Your marketing workspace','Manage your marketing products and the work that needs your attention.')+notice()+`<section class="section"><div class="section-title"><h2>Your marketing engines</h2><a class="text-link" href="/pricing">Compare plans →</a></div><div class="grid">${engine('review','Review Dino','Reputation & local visibility','Manage reviews and your Google Business Profile.',['Review page & QR code','AI-assisted replies and Google posts','Local ranking and competitor tools'],'/assets/dinos/review-dino-96.png')}${engine('social','Social Dino','Content & social automation','Create, edit, research and schedule content for your business.',['Manual Create Studio & video editor','Service research and media library','Social posts and autopilot'],'/assets/dinos/social-dino-96.png')}</div></section>`+list('Needs your attention',row('★','Review replies & Google posts','Open Review Dino to view its actual approval queue.','review','Review workspace')+row('▣','Social content & video','Open Social Dino to check drafts, approvals and scheduled posts.','social','Social workspace','amber')+row('✎','Blog drafts','Review articles in the existing Blog Dino editor.','blog','Blog workspace','blue'))+reviewNotice()+`<section class="section"><div class="section-title"><h2>Shared resources</h2></div><div class="grid">${detail('⌕','Research Library','Service research, saved hooks and ideas. Opens the full Social Dino workspace.','social','Open research workspace')}${detail('▧','Media Library','Business assets, B-roll and content media. Opens your existing media workspace.','social','Open media workspace')}</div></section>`,
    review:()=>heading('Review Dino','Reputation, reviews and local search visibility.')+(state('review')==='locked'?locked('review'):engine('review','Review tools','Review Dino Basic','Manage your review page, QR code and customer review requests.',['Branded review experience','Review writing assistant','Business review settings'],'/assets/dinos/review-dino-96.png')+`<section class="section"><div class="section-title"><h2>Advanced tools</h2>${badge('advanced')}</div>${state('advanced')==='locked'?locked('advanced'):`<div class="detail-grid">${detail('★','Google reviews & posts','Manage replies, Google Business Profile and approvals.','advanced','Open Review Dino')}${detail('⌖','Local SEO & rankings','Ranking heat map, competitor insights and AI visibility.','advanced','Open Review Dino')}</div>`}</section>`+reviewNotice()),
    social:()=>heading('Social Dino','The full content creation, research and editing workspace.')+(state('social')==='locked'?locked('social'):`<div class="detail-grid">${socialTools.map(t=>detail(t[0],t[1],t[2],'social',t[3])).join('')}</div><p class="note">These shortcuts open the existing Social Dino workspace. Select the named tool in its navigation.</p>`),
    create:()=>heading('Create Studio','Choose a production workflow in your existing workspace.')+(state('social')==='locked'?locked('social'):`<div class="detail-grid">${[['▶','Record a video','Record yourself using the existing camera workflow.'],['⇧','Upload & edit video','Work with source clips and the existing editor.'],['♫','Voiceover video','Open the existing voiceover and recording tools.'],['▧','Images & carousels','Create graphics and social slides.'],['✦','AI video','Open the existing AI video creation tools.']].map(t=>detail(t[0],t[1],t[2],'social','Open Create Studio')).join('')}${detail('✎','Blog article','Use the existing blog research, draft and review tools.','blog','Open Blog Dino')}</div><p class="note">This dashboard links to the existing tools; it does not replace their editors or add new recording capabilities.</p>`),
    approvals:()=>heading('Approval Center','Review the work in each product’s established approval workflow.')+list('Open approval queues',row('★','Google replies and profile posts','Existing Review Dino approval inbox.','review','Open Review Dino')+row('▣','Social posts and videos','Existing Social Dino content approvals.','social','Open Social Dino','amber')+row('✎','Blog articles','Existing Blog Dino draft review.','blog','Open Blog Dino','blue'))+`<p class="note">A combined live queue and counts will appear after the approval data integration is connected. No sample counts are shown.</p>`+reviewNotice(),
    calendar:()=>heading('Calendar','Open the existing scheduling tools.')+list('Schedules',row('★','Google Business Profile','Review Dino posting schedule.','review','Open Review Dino')+row('▦','Social publishing calendar','Social Dino planned and ready content.','social','Open Social Dino','amber')+row('✎','Weekly blog schedule','Blog draft cadence and approvals.','blog','Open Blog Dino','blue'))+`<p class="note">A single combined calendar requires the shared scheduling integration.</p>`+reviewNotice(),
    content:()=>simpleSocial('Content','Keep your existing content drafts, approvals and publishing workflows.','Open Content'),
    video:()=>simpleSocial('Video Editor','Keep the existing timeline, recording, transcript and B-roll tools.','Open Video Editor'),
    autopilot:()=>simpleSocial('Autopilot','Manage content schedules, service rotation and automated production.','Open Autopilot'),
    research:()=>simpleSocial('Research Library','Keep the full service-specific research, saved hooks, ideas and research history.','Open Research'),
    blog:()=>heading('Blog Dino','Research-backed articles, owner approval and WordPress publishing.')+(state('blog')==='locked'?locked('blog'):engine('blog','Blog Dino','Website content','Open the existing article workflow.',['Service rotation and weekly drafts','Featured images and editing','WordPress publishing and Yoast SEO'],null))+`<p class="note">Blog Dino opens inside Social Dino. Existing beta and publishing permissions still apply.</p>`,
    media:()=>heading('Media Library','Find assets in your existing product libraries.')+`<div class="detail-grid">${detail('▧','Social Dino media','Existing B-roll, image and video assets, service classifications and uploads.','social','Open Social media')}${detail('★','Review Dino photos','Existing business photos and Google profile assets.','review','Open Review photos')}</div><p class="note">One shared media catalog, with real business / stock / AI provenance, is planned. Existing libraries are not copied or modified by this dashboard.</p>`+reviewNotice(),
    ask:()=>heading('Ask Dino','Open the existing assistant in the appropriate workspace.')+`<div class="detail-grid">${detail('★','Ask about reviews','Business reputation, reviews and Google visibility.','review','Open Review Dino')}${detail('✦','Ask about content','Research, creative production and social marketing.','social','Open Social Dino')}</div><p class="note">A single cross-product assistant will follow the shared account and business data integration.</p>`+reviewNotice(),
    settings:()=>heading('Settings','Manage your Local Dino login and subscription options.')+`<section class="card settings-card"><h2>Account</h2><div class="settings-field"><small>Signed in as</small><strong id="settings-email"></strong></div><div class="settings-field"><small>Plan</small><strong>${planName(session)}</strong></div><div class="actions"><a class="primary" href="/pricing">View plans</a><a class="secondary" href="/api/auth/logout">Sign out</a></div><p class="note">Business-specific settings remain in each existing workspace while the unified business profile is connected.</p></section><div class="detail-grid">${detail('★','Review Dino settings','Manage existing locations, review pages and Google connections.','review','Open Review Dino')}${detail('⚙','Social Dino settings','Manage existing services, social connections and business information.','social','Open Social Dino')}</div>`+reviewNotice()
  };
  function simpleSocial(title,desc,cta){return heading(title,desc)+(state('social')==='locked'?locked('social'):`<section class="card locked-panel">${badge('social')}<h2>${title}</h2><p>${desc} Open Social Dino and choose this tool from its existing navigation.</p>${action('social',cta)}</section>`);}
  function render(){
    if(!session)return;
    const view=getView(location.hash);
    $('breadcrumb').textContent=VIEWS[view];
    document.querySelectorAll('[data-view]').forEach(a=>{if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    document.querySelectorAll('[data-module]').forEach(a=>{const lock=a.querySelector('.nav-lock');if(lock)lock.hidden=state(a.dataset.module)!=='locked';});
    $('sidebar-plan').textContent=planName(session);
    $('sidebar-plan-note').textContent=session?.entitlements?.verified===true?'Account subscription':'Subscription setup in progress';
    $('main-content').innerHTML=pages[view]();
    if($('settings-email'))$('settings-email').textContent=session.email||'Signed in';
    closeMenu();
  }
  function closeMenu(){ $('sidebar').classList.remove('open');$('menu').setAttribute('aria-expanded','false');}
  function initProfile(){
    const email=typeof session.email==='string'?session.email:'';
    const initials=email?email.split('@')[0].slice(0,2).toUpperCase():'LD';
    $('sidebar-email').textContent=email||'Signed in';$('account-initial').textContent=initials;$('header-avatar').textContent=initials;
  }
  async function start(){
    $('loading').hidden=false;$('auth-error').hidden=true;$('workspace').hidden=true;
    try{
      const res=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
      if(res.status===401){location.replace('/login');return;}
      if(!res.ok)throw Error('Session lookup failed');
      const data=await res.json();if(data.signedIn!==true){location.replace('/login');return;}
      session=data;initProfile();render();$('workspace').hidden=false;$('loading').hidden=true;
    }catch{ $('loading').hidden=true;$('auth-error').hidden=false; }
  }
  $('menu').addEventListener('click',()=>{const open=$('sidebar').classList.toggle('open');$('menu').setAttribute('aria-expanded',String(open));});
  $('close-menu').addEventListener('click',()=>{closeMenu();$('menu').focus();});
  $('navigation').addEventListener('click',e=>{if(e.target.closest('a'))closeMenu();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();});
  window.addEventListener('hashchange',()=>{render();$('main-content').focus({preventScroll:true});window.scrollTo(0,0);});
  $('retry').addEventListener('click',start);
  start();
}
