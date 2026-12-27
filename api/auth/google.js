const crypto = require('crypto');
const { cookie, supa } = require('../_lib/common');

// Starts Google sign-in. The PKCE verifier stays in an HttpOnly cookie on this site.
module.exports = async (req, res) => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const url = new URL(process.env.SUPABASE_AUTH_URL.replace(/\/$/, '') + '/auth/v1/authorize');
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', 'https://localdino.com/api/auth/callback');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 's256');
  res.setHeader('Set-Cookie', [cookie('ld_pkce', verifier, 600, '/api/auth')]);
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(302, { Location: url.toString() });
  res.end();
};
