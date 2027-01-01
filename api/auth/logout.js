const crypto = require('crypto');
const { cookie } = require('../_lib/common');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // Non-secret logout signal. No credential or user details are shared with subdomains.
  const signal = 'ld_central_logout=' + crypto.randomUUID() + '; Domain=.localdino.com; Secure; SameSite=Lax; Path=/; Max-Age=' + (365 * 86400);
  res.setHeader('Set-Cookie', [cookie('ld_session', '', 0), signal]);
  res.writeHead(302, { Location: '/' });
  res.end();
};
