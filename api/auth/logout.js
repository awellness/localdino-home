const { cookie } = require('../_lib/common');

module.exports = async (req, res) => {
  res.setHeader('Set-Cookie', [cookie('ld_session', '', 0)]);
  res.writeHead(302, { Location: '/' });
  res.end();
};
