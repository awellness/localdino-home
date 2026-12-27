const { body, supa } = require('../_lib/common');

// Sends a 6-8 digit sign-in code to the email address.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const email = String(body(req).email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  try {
    await supa('/otp', { email, create_user: true }, null);
    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(err.status === 429 ? 429 : 502).json({ error: 'Could not send a code. Please try again shortly.' });
  }
};
