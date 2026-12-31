const { body, supa } = require('../_lib/common');

function logUpstream(status, code) {
  const safeStatus = Number.isInteger(status) ? status : 'network';
  const candidate = String(code || (safeStatus === 'network' ? 'network' : 'unknown'));
  const safeCode = /^[a-zA-Z0-9._-]{1,64}$/.test(candidate) ? candidate : 'unknown';
  console.error('email-code upstream status=' + safeStatus + ' code=' + safeCode);
}

// Sends a 6-8 digit sign-in code to the email address.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const email = String(body(req).email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  try {
    await supa('/otp', { email, create_user: true }, null);
    res.status(200).json({ ok: true });
  } catch (err) {
    logUpstream(err && err.status, err && err.code);
    if (err && err.status === 429) return res.status(429).json({ error: 'Could not send a code. Please try again shortly.' });
    // Same status and body as success so the response does not reveal whether the email has an account.
    res.status(200).json({ ok: true });
  }
};
