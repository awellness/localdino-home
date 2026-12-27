const { productFor, signPass, readSession, PRODUCTS } = require('../_lib/common');

// Opens a product for someone already signed in on localdino.com. No second login.
module.exports = async (req, res) => {
  const product = productFor(req.query.product);
  let s = null;
  try { s = readSession(req); } catch { s = null; }
  if (!product || !s) { res.writeHead(302, { Location: '/login' }); return res.end(); }
  const pass = signPass({ sub: s.sub, email: s.email }, product);
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(302, { Location: PRODUCTS[product] + '?token=' + encodeURIComponent(pass) });
  res.end();
};
