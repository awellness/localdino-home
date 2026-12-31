// Shared helpers for localdino.com sign-in. Secrets come from Vercel environment variables.
const crypto = require('crypto');

const PRODUCTS = {
  social: 'https://appsocial.localdino.com/auth/handoff',
  review: 'https://review.localdino.com/handoff.html',
};

function supaUrl() { return String(process.env.SUPABASE_AUTH_URL || '').replace(/\/$/, ''); }
function supaKey() { return process.env.SUPABASE_AUTH_PUBLISHABLE_KEY || ''; }

function productFor(value) {
  return Object.prototype.hasOwnProperty.call(PRODUCTS, value) ? value : null;
}

function secret() {
  const s = process.env.LOCALDINO_HANDOFF_SECRET || '';
  if (s.length < 32) throw Error('Secret missing');
  return s;
}

// Short-lived pass for one product (2 minutes, one use, checked by the product).
function signPass(payload, product) {
  const body = Buffer.from(JSON.stringify({ ...payload, product, jti: crypto.randomUUID(), exp: Date.now() + 120000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return body + '.' + sig;
}

// Long-lived signed cookie that says who is signed in on localdino.com (7 days).
function signSession(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update('session:' + body).digest('base64url');
  return body + '.' + sig;
}

function readSession(req) {
  const raw = readCookie(req, 'ld_session');
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret()).update('session:' + body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!payload || payload.exp < Date.now()) return null;
  return payload;
}

function cookie(name, value, maxAge, path = '/') {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=Lax; Path=${path}; Max-Age=${maxAge}`;
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

async function supa(path, body, token) {
  const headers = { apikey: supaKey(), 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(supaUrl() + '/auth/v1' + path, {
    method: body === null ? 'GET' : 'POST', headers, body: body === null ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const raw = [data.error_code, data.code, data.error].find((value) => typeof value === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(value)) || '';
    throw Object.assign(Error(data.msg || data.error_description || 'Auth failed'), { status: r.status, code: raw || undefined });
  }
  return data;
}

function body(req) {
  return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
}

module.exports = { PRODUCTS, productFor, signPass, signSession, readSession, cookie, readCookie, supa, body };
