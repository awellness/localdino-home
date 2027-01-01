const { readSession } = require('../_lib/common');
const { createBridgeRepository } = require('../_lib/hub-bridge');

// Tells the Welcome page who is signed in, without any product step.
module.exports = async (req, res) => {
  // Lightweight identity check used by Review Dino before using its own session.
  if (req.query && req.query.review_session === '1') {
    const origin = 'https://review.localdino.com';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (req.headers.origin !== origin) return res.status(403).json({ error: 'Invalid sign-in origin.' });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
    let current = null;
    try { current = readSession(req); } catch { current = null; }
    if (!current) return res.status(401).json({ signedIn: false });
    return res.status(200).json({ signedIn: true, userId: current.sub });
  }
  let s = null;
  try { s = readSession(req); } catch { s = null; }
  if (!s) return res.status(401).json({ signedIn: false });
  res.setHeader('Cache-Control', 'no-store');
  let entitlements = { verified: false };
  try {
    const r = await createBridgeRepository({secret:process.env.LOCALDINO_HANDOFF_SECRET}).entitlements(s.sub);
    if (r && typeof r.verified === 'boolean') entitlements = r;
  } catch { /* Retain existing beta navigation during a temporary verifier outage. Products still enforce access. */ }
  res.status(200).json({ signedIn: true, email: s.email, handoffs: { review: true }, entitlements });
};
