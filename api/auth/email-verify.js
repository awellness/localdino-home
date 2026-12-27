const { body, signSession, cookie, supa } = require('../_lib/common');

// Checks the emailed code, opens a localdino.com session, and sends the person to the Welcome page.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const input = body(req);
  const email = String(input.email || '').trim().toLowerCase();
  const code = String(input.code || '').trim();
  if (!email || !/^\d{6,8}$/.test(code)) return res.status(400).json({ error: 'Enter the full code.' });
  try {
    const session = await supa('/verify', { email, token: code, type: 'email' }, null);
    const user = await supa('/user', null, session.access_token);
    if (String(user.email || '').toLowerCase() !== email || !(user.email_confirmed_at || user.confirmed_at)) throw Error('unverified');
    res.setHeader('Set-Cookie', [cookie('ld_session', signSession({ sub: user.id, email }), 7 * 86400)]);
    res.status(200).json({ next: '/dashboard.html' });
  } catch {
    res.status(400).json({ error: 'Invalid or expired code. Request a new one.' });
  }
};
