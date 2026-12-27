const crypto = require('crypto');
const { productFor, cookie, supa } = require('../_lib/common');

// Starts Google sign-in. Keeps the PKCE verifier in an HttpOnly cookie on this site.
module.exports = async (req, res) => {
  const product = productFor(req.query.product);
  if (!product) return res.status(400).send('Choose a product first.');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const redirectTo = 'https://localdino.com/api/auth/callback';
  const url = new URL(process.env.SUPABASE_AUTH_URL.replace(/\/$/, '') + '/auth/v1/authorize');
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirectTo);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 's256');
  res.setHeader('Set-Cookie', [cookie('ld_pkce', verifier + '|' + product, 600)]);
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(302, { Location: url.toString() });
  res.end();
};
