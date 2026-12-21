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
    return Array.prototype.slice.call(document.querySelectorAll('.admin-nav a[href], .nav a[href], #topNav a[href], #moduleLinks a[href], .tabbar a[href]'))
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

  // Phones: an app-style bottom tab bar (Home, Leads, Events, Add, More) built from the top nav,
  // so role permissions applied by auth.js carry over. The top nav row is hidden on phones.
  var ICONS = {
    dashboard: '<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z"/>',
    leads: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.4c1.6.7 2.7 2.3 3 4.6"/>',
    events: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    event_feed: '<path d="M5 6h14M5 12h14M5 18h9"/>',
    manual_entry: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v8M8 12h8"/>',
    more: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'
  };
  var LABEL = { dashboard: 'Home', leads: 'Leads', events: 'Events', event_feed: 'Feed', manual_entry: 'Add lead' };
  var PRIMARY = ['dashboard', 'leads', 'events', 'event_feed', 'manual_entry'];
  var topNav = document.getElementById('topNav');

  function svg(key) {
    return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[key] || ICONS.event_feed) + '</svg>';
  }

  if (topNav && !document.querySelector('.tabbar')) {
    var bar = document.createElement('nav');
    bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Admin sections');
    var sheet = document.createElement('div');
    sheet.className = 'more-sheet'; sheet.hidden = true;
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'More sections');
    document.body.appendChild(sheet);
    document.body.appendChild(bar);
    document.documentElement.classList.add('has-tabbar');

    var closeSheet = function () { sheet.hidden = true; var b = bar.querySelector('.tab-more'); if (b) b.setAttribute('aria-expanded', 'false'); };

    var sync = function () {
      var links = Array.prototype.slice.call(topNav.querySelectorAll('a[data-module]'))
        .filter(function (a) { return a.style.display !== 'none'; });
      var byKey = {}; links.forEach(function (a) { byKey[a.getAttribute('data-module')] = a; });
      var prim = PRIMARY.filter(function (k) { return byKey[k]; }).slice(0, 4);
      var rest = links.filter(function (a) { return prim.indexOf(a.getAttribute('data-module')) === -1; });
      var activeKey = (topNav.querySelector('.nav-active') || {}).getAttribute ? topNav.querySelector('.nav-active').getAttribute('data-module') : null;
      var html = prim.map(function (k) {
        var a = byKey[k], on = k === activeKey;
        return '<a class="tab' + (on ? ' on' : '') + '" href="' + a.getAttribute('href') + '"' + (on ? ' aria-current="page"' : '') + '>' + svg(k) + '<span>' + LABEL[k] + '</span></a>';
      }).join('');
      var moreOn = rest.some(function (a) { return a.getAttribute('data-module') === activeKey; });
      html += '<button type="button" class="tab tab-more' + (moreOn ? ' on' : '') + '" aria-expanded="false">' + svg('more') + '<span>More</span></button>';
      bar.innerHTML = html;
      var out = document.getElementById('logoutBtn');
      sheet.innerHTML = '<div class="sheet-card"><div class="sheet-grip" aria-hidden="true"></div>' +
        rest.map(function (a) {
          var on = a.getAttribute('data-module') === activeKey;
          return '<a class="sheet-link' + (on ? ' on' : '') + '" href="' + a.getAttribute('href') + '">' + a.textContent.trim() + '</a>';
        }).join('') +
        (out ? '<button type="button" class="sheet-link sheet-out">Sign out</button>' : '') + '</div>';
      bar.querySelector('.tab-more').addEventListener('click', function () {
        sheet.hidden = !sheet.hidden; this.setAttribute('aria-expanded', String(!sheet.hidden));
      });
      var so = sheet.querySelector('.sheet-out');
      if (so) so.addEventListener('click', function () { closeSheet(); out.click(); });
    };
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    window.addEventListener('pageshow', closeSheet);
    sync();
    // auth.js hides links by role and marks the current page; follow those changes.
    var pending = null;
    new MutationObserver(function () { clearTimeout(pending); pending = setTimeout(sync, 0); })
      .observe(topNav, { subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  }

  window.MaxxAdminNav = { supportsRules: !!supportsRules };
})();
