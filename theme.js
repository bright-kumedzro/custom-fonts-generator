/* Theme: light by default, dark when the visitor chose it or the system is dark and they have not chosen light.
   Loaded synchronously in <head> so data-theme is set before first paint. Also builds the toggle button. */
(function () {
  var root = document.documentElement, mq = matchMedia('(prefers-color-scheme: dark)'), btn;
  var COLORS = { light: '#ffffff', dark: '#0c0c0c' };
  function saved() { try { var v = localStorage.getItem('theme'); return v === 'light' || v === 'dark' ? v : null; } catch (e) { return null; } }
  function effective() { return saved() || (mq.matches ? 'dark' : 'light'); }
  var s = saved(); if (s) root.setAttribute('data-theme', s);

  var SUN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';

  function sync() {
    var t = effective();
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) {
      for (var i = 1; i < metas.length; i++) metas[i].remove();
      metas[0].removeAttribute('media'); metas[0].setAttribute('content', COLORS[t]);
    }
    if (btn) {
      btn.innerHTML = t === 'dark' ? SUN : MOON;
      btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
    return t;
  }
  function announce() { sync(); window.dispatchEvent(new Event('themechange')); }

  function build() {
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'theme-toggle';
    btn.addEventListener('click', function () {
      var next = effective() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
      announce();
    });
    document.body.appendChild(btn);
    sync();
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);

  (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function () { if (!saved()) announce(); });
  addEventListener('storage', function (e) {
    if (e.key !== 'theme') return;
    var v = saved(); if (v) root.setAttribute('data-theme', v); else root.removeAttribute('data-theme');
    announce();
  });
})();
