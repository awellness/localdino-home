const { PRODUCTS, productFor, sign, supa } = require('../_lib/common');

// Checks the emailed code and hands off to the product.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  const product = productFor(body.product);
  if (!product || !email || !/^\d{6,8}$/.test(code)) return res.status(400).json({ error: 'Enter the full code.' });
  try {
    const session = await supa('/verify', { email, token: code, type: 'email' }, null);
    const user = await supa('/user', null, session.access_token);
    if (String(user.email || '').toLowerCase() !== email || !(user.email_confirmed_at || user.confirmed_at)) throw Error('unverified');
    const pass = sign({ sub: user.id, email, product });
    res.status(200).json({ next: PRODUCTS[product] + '?token=' + encodeURIComponent(pass) });
  } catch {
    res.status(400).json({ error: 'Invalid or expired code. Request a new one.' });
  }
};
