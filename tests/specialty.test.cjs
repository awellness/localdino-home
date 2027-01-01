const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const onboarding = fs.readFileSync(path.join(root, 'onboarding.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'onboarding.html'), 'utf8');
const domain = fs.readFileSync(path.join(root, 'api/_lib/hub-domain.js'), 'utf8');
const sync = fs.readFileSync(path.join(root, 'api/_lib/hub-sync.js'), 'utf8');

test('onboarding sends optional specialty without prepending it to description', () => {
  assert.match(onboarding, /fieldNames=\['name','industry','specialty'/);
  assert.match(html, /name="specialty"[^>]*maxlength="120"/);
  assert.doesNotMatch(onboarding, /Business specialty:/);
});
test('hub validates and projects specialty', () => {
  assert.match(domain, /specialty:120/);
  assert.match(sync, /specialty:'business_specialty'/);
});
