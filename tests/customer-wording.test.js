'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('customer-facing pages avoid internal product wording and LocalDino spelling', () => {
  const files = ['audit.html', 'pricing.html', 'index.html', 'dashboard.js', 'business-hub.js', 'onboarding.html', 'onboarding.js', 'plan-cards.js', 'homeservices.html', 'login.html', 'privacy.html', 'terms.html', 'thank-you.html', 'report.html'];
  for (const file of files) {
    const text = read(file);
    assert.doesNotMatch(text, /canonical profile|Product synchronization|enabled beta workspaces|still being validated|74% of Zip Code/, file);
    assert.doesNotMatch(text, /Tidecast/, file);
    if (file.endsWith('.html')) assert.doesNotMatch(text, /LocalDino/, file);
  }
  assert.doesNotMatch(read('onboarding.html'), /Business Hub/);
  assert.match(read('business-hub.js'), /Not needed/);
  assert.doesNotMatch(read('business-hub.js'), /Not required/);
  assert.match(read('pricing.html'), /rolling out to some workspaces/);
  assert.match(read('pricing.html'), /when your connected accounts are ready/);
  assert.match(read('login.html'), /h1\{font-size:22px;margin:0 0 22px\}/);
});
