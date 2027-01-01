'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('pricing and audit reuse the accessible homepage mobile menu', () => {
  for (const file of ['index.html', 'pricing.html', 'audit.html']) {
    const html = read(file);
    assert.match(html, /<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu">/, file);
    assert.equal((html.match(/id="site-nav"/g) || []).length, 1, file);
    const nav = html.match(/<nav id="site-nav"[^>]*>([\s\S]*?)<\/nav>/);
    assert.ok(nav, file);
    const links = [...nav[1].matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)];
    assert.deepEqual(links.map(m => m[2]), ['The Reality', 'Products', 'Pricing', 'Home Services', 'Log in', 'Get Started'], file);
    if (file !== 'index.html') {
      for (const [, href] of links) assert.ok(href.startsWith('/'), file + ': ' + href);
    }
    assert.match(html, /@media\s*\(max-width:\s*800px\)/, file);
    assert.match(html, /\.nav-toggle\{display:none;width:44px;height:44px/, file);
    assert.match(html, /nav\.is-open|#site-nav\.is-open/, file);
  }
});

test('mobile menu opens, closes with Escape, and closes after choosing a link', () => {
  for (const file of ['index.html', 'pricing.html', 'audit.html']) {
    const html = read(file);
    const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map(m => m[1]).find(s => s.includes('document.querySelector(".nav-toggle")'));
    assert.ok(source, file);
    const events = () => ({
      handlers: {},
      addEventListener(type, fn) { this.handlers[type] = fn; }
    });
    const attrs = {'aria-expanded': 'false'};
    const toggle = Object.assign(events(), {
      getAttribute: k => attrs[k],
      setAttribute: (k, v) => { attrs[k] = v; },
      focus() { this.focused = true; }
    });
    const classes = new Set();
    const link = events();
    const nav = {
      classList: {toggle(name, on) { if (on) classes.add(name); else classes.delete(name); }},
      querySelectorAll: () => [link]
    };
    const document = Object.assign(events(), {
      querySelector: () => toggle,
      getElementById: () => nav
    });
    const window = Object.assign(events(), {innerWidth: 390});
    vm.runInNewContext(source, {document, window});
    toggle.handlers.click();
    assert.equal(attrs['aria-expanded'], 'true', file);
    assert.equal(classes.has('is-open'), true, file);
    document.handlers.keydown({key: 'Escape'});
    assert.equal(attrs['aria-expanded'], 'false', file);
    assert.equal(classes.has('is-open'), false, file);
    assert.equal(toggle.focused, true, file);
    toggle.handlers.click();
    link.handlers.click();
    assert.equal(attrs['aria-expanded'], 'false', file);
    assert.equal(classes.has('is-open'), false, file);
  }
});

test('audit consent checkbox and label have 44px tap targets', () => {
  const html = read('audit.html');
  assert.match(html, /<label class="consent"><input type="checkbox" id="consent" name="consent" required>/);
  for (const selector of ['.consent', '.consent input', '.consent span']) {
    const rules = [...html.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].trim() === selector);
    assert.ok(rules.some(m => /min-height:44px/.test(m[2]) && /min-width:44px/.test(m[2])), selector);
  }
});

test('anchor targets clear every sticky site header', () => {
  const expected = {
    'index.html': /\[id\]\{scroll-margin-top:var\(--sticky-header-height\)\}/,
    'pricing.html': /\[id\]\{scroll-margin-top:71px\}/,
    'audit.html': /\[id\]\{scroll-margin-top:71px\}/,
    'homeservices.html': /\[id\]\{scroll-margin-top:65px\}/,
    'thank-you.html': /\[id\][^{]*\{scroll-margin-top:65px\}/
  };
  for (const file of fs.readdirSync(root).filter(f => f.endsWith('.html'))) {
    const html = read(file);
    const sticky = /header\s*\{[^}]*position\s*:\s*sticky/.test(html)
      || /<header\b[^>]*class="[^"]*\bsticky\b/.test(html)
      || /<header\b[^>]*class="[^"]*\bsite-menu-header\b/.test(html);
    if (expected[file]) {
      assert.equal(sticky, true, file);
      assert.match(html, expected[file], file);
    } else if (html.includes('href="/legal.css"')) {
      assert.match(read('legal.css'), /\[id\]\{scroll-margin-top:65px\}/, file);
    } else {
      assert.equal(sticky, false, file + ' has a sticky header without a scroll offset');
    }
  }
  const home = read('index.html');
  assert.match(home, /--sticky-header-height:71px/);
  assert.match(home, /@media\(max-width:800px\)\{:root\{--sticky-header-height:63px\}\}/);
});

test('dashboard mobile menu is collapsed by default and toggles with an accessible button', () => {
  const html = read('dashboard.html');
  const css = read('dashboard.css');
  const js = read('dashboard.js');
  assert.match(html, /<button class="nav-toggle" id="nav-toggle" type="button" aria-expanded="false" aria-controls="workspace-nav" aria-label="Menu">Menu<\/button>/);
  assert.match(html, /<aside class="side" id="workspace-nav"/);
  assert.match(css, /\.nav-toggle\{display:none;min-width:44px;min-height:44px/);
  assert.match(css, /@media\(max-width:650px\)\{[\s\S]*\.nav-toggle\{display:inline-flex/);
  assert.match(css, /\.side\{display:none/);
  assert.match(css, /\.side\.is-open\{display:block\}/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /setNavOpen\(false\)/);

  const attrs = {'aria-expanded':'false','aria-label':'Menu'};
  const classes = new Set();
  const handlers = {};
  const toggle = {
    dataset:{},
    getAttribute:k=>attrs[k],
    setAttribute:(k,v)=>{attrs[k]=v;},
    addEventListener:(type,fn)=>{handlers['toggle-'+type]=fn;},
    focus(){this.focused=true;}
  };
  const nav = {
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},
    addEventListener:(type,fn)=>{handlers['nav-'+type]=fn;}
  };
  const documentHandlers = {};
  const windowHandlers = {};
  const elements = {
    'nav-toggle': toggle,
    'workspace-nav': nav,
    loading:{hidden:false},
    'auth-error':{hidden:true},
    workspace:{hidden:true},
    navigation:{innerHTML:''},
    'main-content':{innerHTML:'',focus(){},},
    retry:{addEventListener(){}},
    'header-avatar':{textContent:''}
  };
  const document = {
    getElementById:id=>elements[id]||(elements[id]={hidden:false,textContent:'',innerHTML:'',dataset:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},getAttribute(){},removeAttribute(){},addEventListener(){},focus(){}}),
    querySelectorAll:()=>[],
    addEventListener:(type,fn)=>{documentHandlers[type]=fn;}
  };
  const window = {innerWidth:390,addEventListener:(type,fn)=>{windowHandlers[type]=fn;},scrollTo(){}};
  const location = {hash:'#overview',search:'',replace(){}};
  vm.runInNewContext(js,{
    document,window,location,console,
    fetch:async()=>({status:200,ok:true,json:async()=>({signedIn:true,email:'demo@example.test'})})
  });
  return new Promise(async resolve=>{
    await new Promise(r=>setImmediate(r));
    await new Promise(r=>setImmediate(r));
    assert.equal(attrs['aria-expanded'],'false');
    assert.equal(classes.has('is-open'),false);
    handlers['toggle-click']();
    assert.equal(attrs['aria-expanded'],'true');
    assert.equal(classes.has('is-open'),true);
    documentHandlers.keydown({key:'Escape'});
    assert.equal(attrs['aria-expanded'],'false');
    assert.equal(classes.has('is-open'),false);
    resolve();
  });
});

test('Home Services mobile header separates the brand and action button', () => {
  const html = read('homeservices.html');
  assert.match(html, /<header id="hs-header"/);
  assert.match(html, /#hs-header > div\{gap:12px\}/);
  assert.match(html, /#hs-header > div > a\{flex-shrink:0\}/);
  assert.match(html, /#hs-header button\{white-space:normal;/);
});
