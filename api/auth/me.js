const { readSession } = require('../_lib/common');
const { createBridgeRepository } = require('../_lib/hub-bridge');

// Tells the Welcome page who is signed in, without any product step.
module.exports = async (req, res) => {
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
