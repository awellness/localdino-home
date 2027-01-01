'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {applySignedInNav, applySignedInBackLinks, checkSessionNav} = require('../session-nav.js');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('pricing and home load the signed-in nav check', () => {
  for (const file of ['index.html', 'pricing.html']) {
    assert.match(read(file), /session-nav\.js/, file);
    assert.match(read(file), /<a class="login" href="\/login">Log in<\/a>/, file);
  }
});

test('marketing pages with a home back link load session-nav.js', () => {
  for (const file of ['pricing.html', 'free-check.html']) {
    assert.match(read(file), /class="back" href="https:\/\/localdino\.com"/, file);
    assert.match(read(file), /<script src="\/session-nav\.js" defer><\/script>/, file);
  }
});

test('signed-in visitors see Dashboard and failed lookups stay quiet', async () => {
  const link = { textContent: 'Log in', href: '/login', setAttribute(k, v) { this[k] = v; this.href = v; } };
  assert.equal(applySignedInNav(link, { signedIn: true }), true);
  assert.equal(link.textContent, 'Dashboard');
  assert.equal(link.href, '/dashboard');

  const guest = { textContent: 'Log in', href: '/login', setAttribute() {} };
  const doc = { querySelector: () => guest };
  assert.equal(await checkSessionNav(doc, async () => ({ ok: false, json: async () => ({ signedIn: false }) })), false);
  assert.equal(guest.textContent, 'Log in');
  assert.equal(await checkSessionNav(doc, async () => { throw Error('offline'); }), false);
  assert.equal(guest.textContent, 'Log in');
  assert.equal(await checkSessionNav(doc, async () => ({ ok: true, json: async () => ({ signedIn: true }) })), true);
  assert.equal(guest.textContent, 'Dashboard');
});

function backLink(href, text) {
  return {
    textContent: text,
    href,
    getAttribute(name) { return name === 'href' ? this.href : null; },
    setAttribute(k, v) { this[k] = v; this.href = v; }
  };
}

test('signed-in visitors get a dashboard back link', () => {
  const home = backLink('https://localdino.com', '← Back to Local Dino');
  const slash = backLink('https://localdino.com/', '← Back to Local Dino');
  const root = backLink('/', '← Back to Local Dino');
  const other = backLink('/pricing', '← Back to pricing');
  const doc = { querySelectorAll: sel => sel === 'a.back' ? [home, slash, root, other] : [] };

  assert.equal(applySignedInBackLinks(doc, { signedIn: true }), true);
  for (const link of [home, slash, root]) {
    assert.equal(link.href, '/dashboard');
    assert.equal(link.textContent, '← Back to dashboard');
  }
  assert.equal(other.href, '/pricing');
  assert.equal(other.textContent, '← Back to pricing');
});

test('signed-out visitors keep the home back link', async () => {
  const back = backLink('https://localdino.com', '← Back to Local Dino');
  const doc = {
    querySelector: () => null,
    querySelectorAll: sel => sel === 'a.back' ? [back] : []
  };

  assert.equal(applySignedInBackLinks(doc, { signedIn: false }), false);
  assert.equal(back.href, 'https://localdino.com');
  assert.equal(back.textContent, '← Back to Local Dino');

  assert.equal(await checkSessionNav(doc, async () => ({ ok: true, json: async () => ({ signedIn: false }) })), false);
  assert.equal(back.href, 'https://localdino.com');
  assert.equal(back.textContent, '← Back to Local Dino');

  assert.equal(await checkSessionNav(doc, async () => { throw Error('offline'); }), false);
  assert.equal(back.href, 'https://localdino.com');
  assert.equal(back.textContent, '← Back to Local Dino');
});

test('signed-in back link updates even without a login nav link', async () => {
  const back = backLink('https://localdino.com', '← Back to Local Dino');
  const doc = {
    querySelector: () => null,
    querySelectorAll: sel => sel === 'a.back' ? [back] : []
  };
  assert.equal(await checkSessionNav(doc, async () => ({ ok: true, json: async () => ({ signedIn: true }) })), true);
  assert.equal(back.href, '/dashboard');
  assert.equal(back.textContent, '← Back to dashboard');
});
