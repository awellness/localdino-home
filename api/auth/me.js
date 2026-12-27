const { readSession } = require('../_lib/common');

// Tells the Welcome page who is signed in, without any product step.
module.exports = async (req, res) => {
  let s = null;
  try { s = readSession(req); } catch { s = null; }
  if (!s) return res.status(401).json({ signedIn: false });
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ signedIn: true, email: s.email, handoffs: { review: true } });
};
