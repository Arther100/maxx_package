/* MAXX admin: fast page-to-page navigation without a router.
 * 1) Speculation Rules (Chrome, Edge, Android): when a finger or mouse lands on an admin link,
 *    the next page is prepared in the background, so the switch is near-instant.
 * 2) Elsewhere (Safari, Firefox): the next page's HTML is prefetched on hover / touch.
 * 3) admin-theme.css turns on a cross-page fade (View Transitions) where supported.
 * Pages that sign out or leave the admin are never prepared.
 */
(function () {
  var SKIP = /login\.html|booking_form|logout/i;

  function adminLinks() {
    return Array.prototype.slice.call(document.querySelectorAll('.admin-nav a[href], .nav a[href], #topNav a[href], #moduleLinks a[href]'))
      .filter(function (a) { return a.origin === location.origin && !SKIP.test(a.getAttribute('href')); });
  }

  var supportsRules = HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules');

  if (supportsRules) {
    var urls = adminLinks().map(function (a) { return a.href.split('#')[0]; })
      .filter(function (u, i, arr) { return arr.indexOf(u) === i && u !== location.href.split('#')[0]; });
    if (urls.length) {
      var s = document.createElement('script');
      s.type = 'speculationrules';
      // "moderate": starts on hover (desktop) or touch-down (phones); "conservative" fallback list prefetches only.
      s.textContent = JSON.stringify({
        prerender: [{ source: 'list', urls: urls, eagerness: 'moderate' }],
        prefetch: [{ source: 'list', urls: urls, eagerness: 'conservative' }]
      });
      document.head.appendChild(s);
    }
  } else {
    var done = {};
    var warm = function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.origin !== location.origin || SKIP.test(a.getAttribute('href'))) return;
      var u = a.href.split('#')[0];
      if (done[u] || u === location.href.split('#')[0]) return;
      done[u] = true;
      var l = document.createElement('link'); l.rel = 'prefetch'; l.href = u; document.head.appendChild(l);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });
    document.addEventListener('focusin', warm);
  }

  // Keep the active tab visible in the swipeable phone nav.
  var active = document.querySelector('.nav-active, .admin-link.active, .link-btn.active, [aria-current="page"]');
  if (active && active.scrollIntoView) { try { active.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {} }

  window.MaxxAdminNav = { supportsRules: !!supportsRules };
})();
