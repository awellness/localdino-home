const { PRODUCTS, readCookie, cookie, sign, supa } = require('../_lib/common');

// Finishes Google sign-in: exchanges the code using the cookie verifier, then hands off to the product.
module.exports = async (req, res) => {
  const code = String(req.query.code || '');
  const [verifier, product] = readCookie(req, 'ld_pkce').split('|');
  res.setHeader('Set-Cookie', cookie('ld_pkce', '', 0));
  if (!code || !verifier || !PRODUCTS[product]) return res.status(400).send('Sign-in expired. Please try again.');
  try {
    const tokens = await supa('/token?grant_type=pkce', { auth_code: code, code_verifier: verifier }, null);
    const user = await supa('/user', null, tokens.access_token);
    if (!user.email || !(user.email_confirmed_at || user.confirmed_at)) return res.status(403).send('Email verification is required.');
    const pass = sign({ sub: user.id, email: String(user.email).toLowerCase(), product });
    res.writeHead(302, { Location: PRODUCTS[product] + '?token=' + encodeURIComponent(pass) });
    res.end();
  } catch {
    res.status(400).send('Sign-in could not be completed. Please try again.');
  }
};
