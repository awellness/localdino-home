const { productFor, signPass, readSession, PRODUCTS } = require('../_lib/common');

// Opens a product for someone already signed in on localdino.com. No second login.
module.exports = async (req, res) => {
  const product = productFor(req.query.product);
  let s = null;
  try { s = readSession(req); } catch { s = null; }
  if (!product || !s) { res.writeHead(302, { Location: '/login' }); return res.end(); }
  const views = {social:['home','new','posts','autopilot','blog','research','media','mediaupload','setup','connections','approve','calendar'],review:['dashboard','reviews','posts','visibility','requests']};
  const view = typeof req.query.view === 'string' && views[product].includes(req.query.view) ? req.query.view : '';
  const mediaUpload=product==='social'&&view==='mediaupload';
  const businessId=mediaUpload?req.query.businessId:null;
  if(mediaUpload&&(typeof businessId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(businessId))){res.writeHead(400,{'Cache-Control':'no-store'});return res.end('Choose a linked business in the Media Library.');}
  // Receiver independently verifies billing and membership for the requested workspace.
  const pass = signPass({ sub: s.sub, email: s.email, ...(mediaUpload?{view,businessId}:{}) }, product);
  res.setHeader('Cache-Control', 'no-store');
  const central = product === 'review' && req.query.central === '1' ? '&central=1' : '';
  res.writeHead(302, { Location: PRODUCTS[product] + '?token=' + encodeURIComponent(pass) + central + (view ? '#ld=' + view : '') });
  res.end();
};
