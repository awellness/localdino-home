'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { signSession } = require('../api/_lib/common');
const me = require('../api/auth/me');
const logout = require('../api/auth/logout');

function response() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(s) { this.code = s; return this; },
    json(b) { this.body = b; return this; },
    writeHead(s, h) { this.code = s; Object.assign(this.headers, h); },
    end() {}
  };
}
async function withSecret(fn) {
  const prior = process.env.LOCALDINO_HANDOFF_SECRET;
  process.env.LOCALDINO_HANDOFF_SECRET = 'local-test-only-secret-32-characters-long';
  try { await fn(); }
  finally {
    if (prior === undefined) delete process.env.LOCALDINO_HANDOFF_SECRET;
    else process.env.LOCALDINO_HANDOFF_SECRET = prior;
  }
}
function request(cookie, origin = 'https://review.localdino.com', method = 'GET') {
  return { method, query: { review_session: '1' }, headers: { origin, ...(cookie ? { cookie } : {}) } };
}
async function call(req) {
  const res = response();
  await me(req, res);
  return res;
}

test('Review Dino receives only the verified central user ID', async () => withSecret(async () => {
  const cookie = 'ld_session=' + signSession({ sub: 'user-a', email: 'a@example.test' });
  const r = await call(request(cookie));
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { signedIn: true, userId: 'user-a' });
  assert.equal(r.headers['Access-Control-Allow-Origin'], 'https://review.localdino.com');
  assert.equal(r.headers['Access-Control-Allow-Credentials'], 'true');
  assert.equal(r.headers['Cache-Control'], 'no-store');
  assert.equal(r.headers.Vary, 'Origin');
}));

test('missing, tampered and expired central sessions are signed out', async () => withSecret(async () => {
  const valid = signSession({ sub: 'user-a', email: 'a@example.test' });
  const parts = valid.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'user-b', exp: Date.now() + 10000 })).toString('base64url') + '.' + parts[1];
  for (const cookie of [undefined, 'ld_session=' + forged, 'ld_session=invalid']) {
    const r = await call(request(cookie));
    assert.equal(r.code, 401);
    assert.deepEqual(r.body, { signedIn: false });
  }
  const now = Date.now;
  try {
    Date.now = () => now() + 8 * 86400000;
    const r = await call(request('ld_session=' + valid));
    assert.equal(r.code, 401);
  } finally { Date.now = now; }
}));

test('cross-origin identity check rejects other origins and methods', async () => withSecret(async () => {
  const cookie = 'ld_session=' + signSession({ sub: 'user-a', email: 'a@example.test' });
  for (const origin of ['', 'https://evil.example', 'https://appsocial.localdino.com', 'https://review.localdino.com.evil.example']) {
    const r = await call(request(cookie, origin));
    assert.equal(r.code, 403);
    assert.equal(r.headers['Access-Control-Allow-Origin'], undefined);
    assert.equal(r.body.userId, undefined);
  }
  assert.equal((await call(request(cookie, 'https://review.localdino.com', 'POST'))).code, 405);
}));

test('central logout clears its HttpOnly session and sends a unique non-secret logout signal', async () => {
  const a = response(), b = response();
  await logout({}, a);
  await logout({}, b);
  assert.equal(a.code, 302);
  assert.equal(a.headers.Location, '/');
  const cookies = a.headers['Set-Cookie'];
  assert.match(cookies[0], /^ld_session=; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=0$/);
  assert.match(cookies[1], /^ld_central_logout=[a-f0-9-]+; Domain=\.localdino\.com; Secure; SameSite=Lax; Path=\/; Max-Age=31536000$/);
  assert.notEqual(cookies[1], b.headers['Set-Cookie'][1]);
});

test('existing same-origin session endpoint remains unchanged', async () => withSecret(async () => {
  const r = await call({ headers: {} });
  assert.equal(r.code, 401);
  assert.deepEqual(r.body, { signedIn: false });
  assert.equal(r.headers['Access-Control-Allow-Origin'], undefined);
}));
