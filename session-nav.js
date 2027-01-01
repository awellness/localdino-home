'use strict';

(function (global) {
  function applySignedInNav(link, data) {
    if (!link || !data || data.signedIn !== true) return false;
    link.textContent = 'Dashboard';
    link.setAttribute('href', '/dashboard');
    return true;
  }

  function checkSessionNav(doc, fetcher) {
    const root = doc || (typeof document !== 'undefined' ? document : null);
    const request = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!root || !request) return Promise.resolve(false);
    const link = root.querySelector('#site-nav a.login');
    if (!link) return Promise.resolve(false);
    return Promise.resolve()
      .then(() => request('/api/auth/me', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }))
      .then(res => (res && res.ok ? res.json() : null))
      .then(data => applySignedInNav(link, data))
      .catch(() => false);
  }

  const api = { applySignedInNav, checkSessionNav };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    global.SessionNav = api;
    if (typeof document !== 'undefined') checkSessionNav(document, global.fetch.bind(global));
  }
})(typeof window === 'undefined' ? globalThis : window);
