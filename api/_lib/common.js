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

function sign(payload, ttlMs = 120000) {
  const secret = process.env.LOCALDINO_HANDOFF_SECRET || '';
  if (secret.length < 32) throw Error('Handoff secret missing');
  const body = Buffer.from(JSON.stringify({ ...payload, jti: crypto.randomUUID(), exp: Date.now() + ttlMs })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + sig;
}

function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=${maxAge}`;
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
  if (!r.ok) throw Object.assign(Error(data.msg || data.error_description || 'Auth failed'), { status: r.status });
  return data;
}

module.exports = { PRODUCTS, productFor, sign, cookie, readCookie, supa };
