const { supa, signSession, cookie } = require('../_lib/common');

const ALLOWED_ORIGIN = 'https://review.localdino.com';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  res.setHeader('Vary', 'Origin');
}

module.exports = async (req, res) => {
  cors(res);
  if (req.headers.origin !== ALLOWED_ORIGIN) return res.status(403).json({ error: 'Invalid sign-in origin.' });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const auth = String(req.headers.authorization || '');
  if (!/^Bearer [^\s]{20,}$/.test(auth)) return res.status(401).json({ error: 'Review session missing.' });

  try {
    const user = await supa('/user', null, auth.slice(7));
    const email = String(user.email || '').trim().toLowerCase();
    if (!user.id || !email || !(user.email_confirmed_at || user.confirmed_at)) {
      return res.status(401).json({ error: 'Verified Review Dino sign-in required.' });
    }
    res.setHeader('Set-Cookie', cookie('ld_session', signSession({ sub: user.id, email }), 7 * 86400));
    return res.status(200).json({ next: '/dashboard.html' });
  } catch {
    return res.status(401).json({ error: 'Review Dino session is no longer valid.' });
  }
};
