const { readCookie, cookie, signSession, supa } = require('../_lib/common');

// Finishes Google sign-in: exchanges the code using the cookie verifier, then opens the Welcome page.
module.exports = async (req, res) => {
  const code = String(req.query.code || '');
  const verifier = readCookie(req, 'ld_pkce');
  res.setHeader('Set-Cookie', [cookie('ld_pkce', '', 0, '/api/auth')]);
  if (!code || !verifier) return res.status(400).send('Sign-in expired. Please try again.');
  try {
    const tokens = await supa('/token?grant_type=pkce', { auth_code: code, code_verifier: verifier }, null);
    const user = await supa('/user', null, tokens.access_token);
    if (!user.email || !(user.email_confirmed_at || user.confirmed_at)) return res.status(403).send('Email verification is required.');
    res.setHeader('Set-Cookie', [cookie('ld_pkce', '', 0, '/api/auth'), cookie('ld_session', signSession({ sub: user.id, email: String(user.email).toLowerCase() }), 7 * 86400)]);
    res.writeHead(302, { Location: '/dashboard.html' });
    res.end();
  } catch {
    res.status(400).send('Sign-in could not be completed. Please try again.');
  }
};
