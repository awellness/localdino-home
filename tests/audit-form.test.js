'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {phoneError, isValidUsPhone, normalizeUsPhone} = require('../audit-form.js');

const html = fs.readFileSync(path.join(__dirname, '../audit.html'), 'utf8');

test('audit form marks required fields and consent, and shows a phone hint', () => {
  for (const label of ['First name', 'Business name', 'Business website', 'Service to search', 'City', 'Email', 'Mobile']) {
    assert.match(html, new RegExp(label + ' <span class="req"'));
  }
  assert.match(html, /id="consent" name="consent" required/);
  assert.match(html, /I agree to be contacted by Local Dino about my results\. <span class="req"/);
  assert.match(html, /US number, like \(555\) 123-4567, 555-123-4567, or \+1 555 123 4567/);
  assert.match(html, /Checking Google/);
  assert.match(html, /audit-form\.js/);
  assert.doesNotMatch(html.replace(/AuditForm/g, ''), /LocalDino/);
  assert.doesNotMatch(html, /74% of Zip Code/);
  assert.match(html, /74% of your ZIP code/);
});

test('common US phone formats are accepted and short numbers get a clear error', () => {
  for (const value of ['5551234567', '555-123-4567', '(555) 123-4567', '555 123 4567', '+1 555 123 4567', '1-555-123-4567']) {
    assert.equal(isValidUsPhone(value), true, value);
    assert.equal(normalizeUsPhone(value), '5551234567', value);
  }
  assert.match(phoneError('555-123'), /too short/);
  assert.match(phoneError('12345'), /too short/);
  assert.equal(phoneError(''), 'Enter a mobile number.');
  assert.match(phoneError('call me'), /US phone number/);
});
