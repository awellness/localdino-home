'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {PLAN_CARDS} = require('../plan-cards.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const decode = value => value
  .replace(/&amp;/g, '&')
  .replace(/&nbsp;/g, ' ')
  .replace(/&#39;/g, "'")
  .replace(/&quot;/g, '"');
const text = html => decode(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

test('homepage and home services free-scan CTAs point to /audit', () => {
  const home = read('index.html');
  const homeservices = read('homeservices.html');
  assert.equal((home.match(/href="\/audit"/g) || []).length, 2);
  assert.equal(home.includes('free-check'), false);
  assert.equal((homeservices.match(/\/audit/g) || []).length >= 5, true);
  assert.equal(homeservices.includes('free-check'), false);
});

test('legacy free-check URLs permanently redirect to /audit without looping', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.cleanUrls, true);
  const redirects = vercel.redirects || [];
  const bySource = Object.fromEntries(redirects.map(rule => [rule.source, rule]));
  for (const source of ['/free-check', '/free-check.html']) {
    assert.equal(bySource[source].destination, '/audit');
    assert.equal(bySource[source].permanent, true);
  }
  assert.equal(redirects.some(rule => rule.source === '/audit' || rule.destination === '/free-check' || rule.destination === '/free-check.html'), false);
});

test('homepage product and pricing cards reuse the pricing page plan copy', () => {
  const home = read('index.html');
  const pricing = read('pricing.html');
  const cards = [...home.matchAll(/<article class="card[^"]*" data-plan-card="([^"]+)">([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length, 8);
  for (const [, plan, body] of cards) {
    const expected = PLAN_CARDS[plan];
    assert.ok(expected, plan);
    const visible = text(body);
    assert.ok(visible.includes(expected.name), expected.name);
    assert.ok(visible.includes(expected.price), expected.price);
    if (expected.description) assert.ok(visible.includes(expected.description), expected.description);
    if (expected.callout) assert.ok(visible.includes(expected.callout), expected.callout);
    for (const feature of expected.features) assert.ok(visible.includes(text(feature)), feature);
    for (const note of expected.rollout || []) {
      assert.ok(visible.includes(note.label), note.label);
      assert.ok(visible.includes(text(note.text)), note.text);
    }
    const pricingCard = pricing.match(new RegExp(`data-plan="${plan}">([\\s\\S]*?)</section>`));
    assert.ok(pricingCard, plan);
    const pricingText = text(pricingCard[1]);
    assert.ok(pricingText.includes(expected.name), expected.name);
    for (const feature of expected.features) assert.ok(pricingText.includes(text(feature)), feature);
    for (const note of expected.rollout || []) {
      assert.ok(pricingText.includes(note.label), note.label);
      assert.ok(pricingText.includes(text(note.text)), note.text);
    }
  }
  assert.ok(home.includes('https://web.localdino.com/payment-link/6b149699f1ebd38419e7a984'));
  assert.ok(home.includes('https://web.localdino.com/payment-link/6b149c344f5353fbf32c9c8f'));
  assert.ok(home.includes('https://web.localdino.com/payment-link/6b31490a2904a980b888bc7b'));
  assert.ok(home.includes('https://web.localdino.com/payment-link/6b31490aa17ab0498e0598bf'));
  assert.ok(home.includes('href="#pricing">Start Review Dino →'));
  assert.ok(home.includes('href="#pricing">Start Social Dino →'));
  assert.ok(home.includes('Get Both Dinos for $149/mo →'));
});

test('customer-facing HTML never shows Advanced, Tidecast, or Tidy as a plan name', () => {
  const files = fs.readdirSync(root).filter(name => name.endsWith('.html'));
  for (const file of files) {
    const html = read(file);
    assert.equal(/\bAdvanced\b/.test(html), false, file);
    assert.equal(/Tidecast|Tidy/.test(html), false, file);
    assert.equal(html.includes('Review Dino Advanced'), false, file);
  }
  assert.equal(read('dashboard.js').includes("advanced:'Review Dino Pro'"), true);
});
