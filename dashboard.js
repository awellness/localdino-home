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
const VIEWS = {overview:'Overview',settings:'Account'};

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
    // Review Dino now has a receiver in source; wait for its verified deployment and capability.
    // Keep the existing workspace reachable until the verified handoff capability is supplied.
    return session && session.handoffs && session.handoffs.review === true ? '/api/auth/go?product=review' : 'https://review.localdino.com/app.html';
  }
  return '/api/auth/go?product=social';
}
function getView(hash) {
  const key=String(hash||'').replace(/^#/,'');
  return Object.hasOwn(VIEWS,key) ? key : 'overview';
}
if (typeof module !== 'undefined' && module.exports) module.exports={accessFor,planName,productUrl,getView};

if (typeof document !== 'undefined') {
  const $=id=>document.getElementById(id);
  let session=null;
  const state=m=>accessFor(session,m);
  const status=m=>state(m)==='open'?'Included':state(m)==='locked'?'🔒 Not included':'Beta · access pending';
  const product=(m,name,subtitle,description,features,img,theme)=>{
    const isLocked=state(m)==='locked';
    const url=isLocked?'/pricing':productUrl(session,m);
    return `<article class="product ${theme}"><div class="product-banner"><img src="${img}" alt="" width="96" height="96"><span class="status ${state(m)}">${status(m)}</span></div><div class="product-body"><p class="product-category">${subtitle}</p><h2>${name}</h2><p class="product-description">${description}</p><ul>${features.map(f=>`<li>${f}</li>`).join('')}</ul><a class="product-action ${isLocked?'upgrade':''}" href="${url}">${isLocked?'🔒 View plans':'Open '+name}<span aria-hidden="true">→</span></a></div></article>`;
  };
  const overview=()=>`<section class="welcome"><div><h1>Your business dashboard</h1><p>Choose a workspace to manage your marketing.</p></div><a class="plan" href="#settings"><span>Current access</span><strong>${planName(session)}</strong></a></section>
  <section aria-labelledby="products-title"><div class="section-heading"><h2 id="products-title">Your products</h2><a href="/pricing" class="text-link">Compare plans →</a></div><div class="product-grid">
  ${product('review','Review Dino','Reputation management','Build your local reputation and manage how customers find and review your business.',['Review requests and responses','Google Business Profile','Local visibility and analytics'],'/assets/dinos/review-dino-96.png','review')}
  ${product('social','Social Dino','Content & social marketing','Create and publish your business content, manually or on autopilot.',['Creative Studio and video editing','Social calendar and blogs','Service research and media library'],'/assets/dinos/social-dino-96.png','social')}
  </div></section>
  <section class="shared" aria-labelledby="shared-title"><div class="section-heading"><h2 id="shared-title">Your Local Dino account</h2></div><div class="account-row"><div><strong>Sign-in &amp; billing</strong><p id="account-email"></p></div><a class="secondary" href="#settings">Manage account →</a></div><div class="shared-future"><div><strong>Shared workspace</strong><p>Business profile, approvals, media library, research and Ask Dino will connect here as they become available. For now, use them in your product workspace.</p></div><span class="status unknown">Planned</span></div></section>`;
  const settings=()=>`<section class="welcome"><div><h1>Your account</h1><p>Manage your Local Dino sign-in and plan.</p></div><a class="text-link" href="#overview">← Dashboard</a></section><section class="account-card"><h2>Account details</h2><div class="account-field"><span>Signed in as</span><strong id="account-email"></strong></div><div class="account-field"><span>Current access</span><strong>${planName(session)}</strong></div><p class="note">${session?.entitlements?.verified===true?'Your subscription access is based on your account’s verified plan.':'Subscription access is not connected yet. Existing beta permissions still apply in each workspace.'}</p><div class="actions"><a class="primary" href="/pricing">View plans</a><a class="secondary" href="/api/auth/logout">Sign out</a></div></section>`;
  function render(){
    if(!session)return;
    const view=getView(location.hash);
    document.querySelectorAll('[data-view]').forEach(a=>{if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    $('main-content').innerHTML=view==='settings'?settings():overview();
    const email=typeof session.email==='string'?session.email:'';
    $('account-email').textContent=email||'Signed in';
    $('header-avatar').textContent=email?email.split('@')[0].slice(0,2).toUpperCase():'LD';
  }
  async function start(){
    $('loading').hidden=false;$('auth-error').hidden=true;$('workspace').hidden=true;
    try{
      const res=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
      if(res.status===401){location.replace('/login');return;}
      if(!res.ok)throw Error('Session lookup failed');
      const data=await res.json();if(data.signedIn!==true){location.replace('/login');return;}
      session=data;render();$('workspace').hidden=false;$('loading').hidden=true;
    }catch{ $('loading').hidden=true;$('auth-error').hidden=false; }
  }
  window.addEventListener('hashchange',()=>{render();$('main-content').focus({preventScroll:true});window.scrollTo(0,0);});
  $('retry').addEventListener('click',start);
  start();
}
