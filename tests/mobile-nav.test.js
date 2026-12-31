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
  assert.match(html, /<label class="consent"><input type="checkbox" id="consent" name="consent">/);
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

test('Home Services mobile header separates the brand and action button', () => {
  const html = read('homeservices.html');
  assert.match(html, /<header id="hs-header"/);
  assert.match(html, /#hs-header > div\{gap:12px\}/);
  assert.match(html, /#hs-header > div > a\{flex-shrink:0\}/);
  assert.match(html, /#hs-header button\{white-space:normal;/);
});
