'use strict';

(function (global) {
  const HOME_BACK_HREFS = new Set(['https://localdino.com', 'https://localdino.com/', '/']);

  function applySignedInNav(link, data) {
    if (!link || !data || data.signedIn !== true) return false;
    link.textContent = 'Dashboard';
    link.setAttribute('href', '/dashboard');
    return true;
  }

  function backLinkHref(link) {
    if (!link) return '';
    if (typeof link.getAttribute === 'function') {
      const attr = link.getAttribute('href');
      if (attr) return attr;
    }
    return link.href || '';
  }

  function listBackLinks(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    return Array.from(root.querySelectorAll('a.back'));
  }

  function applySignedInBackLinks(root, data) {
    if (!root || !data || data.signedIn !== true) return false;
    let updated = false;
    for (const link of listBackLinks(root)) {
      if (!HOME_BACK_HREFS.has(backLinkHref(link))) continue;
      link.textContent = '← Back to dashboard';
      if (typeof link.setAttribute === 'function') link.setAttribute('href', '/dashboard');
      else link.href = '/dashboard';
      updated = true;
    }
    return updated;
  }

  function checkSessionNav(doc, fetcher) {
    const root = doc || (typeof document !== 'undefined' ? document : null);
    const request = fetcher || (typeof fetch === 'function' ? fetch : null);
    if (!root || !request) return Promise.resolve(false);
    const link = typeof root.querySelector === 'function' ? root.querySelector('#site-nav a.login') : null;
    if (!link && listBackLinks(root).length === 0) return Promise.resolve(false);
    return Promise.resolve()
      .then(() => request('/api/auth/me', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }))
      .then(res => (res && res.ok ? res.json() : null))
      .then(data => {
        const navUpdated = applySignedInNav(link, data);
        const backUpdated = applySignedInBackLinks(root, data);
        return navUpdated || backUpdated;
      })
      .catch(() => false);
  }

  const api = { applySignedInNav, applySignedInBackLinks, checkSessionNav };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    global.SessionNav = api;
    if (typeof document !== 'undefined') checkSessionNav(document, global.fetch.bind(global));
  }
})(typeof window === 'undefined' ? globalThis : window);
