const { productFor, signPass, readSession, PRODUCTS } = require('../_lib/common');

// Opens a product for someone already signed in on localdino.com. No second login.
module.exports = async (req, res) => {
  const product = productFor(req.query.product);
  let s = null;
  try { s = readSession(req); } catch { s = null; }
  if (!product || !s) { res.writeHead(302, { Location: '/login' }); return res.end(); }
  const views = {social:['home','new','posts','autopilot','blog','research','media','setup','connections','approve','calendar'],review:['dashboard','reviews','posts','visibility','requests']};
  const view = typeof req.query.view === 'string' && views[product].includes(req.query.view) ? req.query.view : '';
  const pass = signPass({ sub: s.sub, email: s.email }, product);
  res.setHeader('Cache-Control', 'no-store');
  const central = product === 'review' && req.query.central === '1' ? '&central=1' : '';
  res.writeHead(302, { Location: PRODUCTS[product] + '?token=' + encodeURIComponent(pass) + central + (view ? '#ld=' + view : '') });
  res.end();
};
