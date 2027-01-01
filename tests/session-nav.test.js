'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {applySignedInNav, checkSessionNav} = require('../session-nav.js');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('pricing and home load the signed-in nav check', () => {
  for (const file of ['index.html', 'pricing.html']) {
    assert.match(read(file), /session-nav\.js/, file);
    assert.match(read(file), /<a class="login" href="\/login">Log in<\/a>/, file);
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
