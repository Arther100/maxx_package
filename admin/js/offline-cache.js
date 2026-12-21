/* MAXX offline cache for admin screens.
 * Wraps data calls so each successful result is saved on this device, and when the
 * network is down the last saved copy is shown instead (marked as "offline copy").
 * Saved data is per signed-in user and is wiped on Sign Out.
 */
(function () {
  var PREFIX = 'maxx_off_v1:';

  function userId() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^sb-.*-auth-token$/.test(k)) {
          var s = JSON.parse(localStorage.getItem(k));
          return (s && s.user && s.user.id) || 'anon';
        }
      }
    } catch (e) {}
    return 'anon';
  }

  function key(k) { return PREFIX + userId() + ':' + k; }

  function save(k, data) {
    try { localStorage.setItem(key(k), JSON.stringify({ t: Date.now(), data: data })); } catch (e) { /* storage full: skip */ }
  }
  function load(k) {
    try { return JSON.parse(localStorage.getItem(key(k)) || 'null'); } catch (e) { return null; }
  }
  function clear() {
    try {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PREFIX) === 0) localStorage.removeItem(k); });
    } catch (e) {}
  }

  function isNetworkError(e) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    var m = String((e && (e.message || e.details)) || e || '');
    return e instanceof TypeError || /failed to fetch|network|load failed|fetch failed|timed? ?out/i.test(m);
  }

  var stale = null;
  function markStale(savedAt) {
    if (stale && stale <= savedAt) return;
    stale = savedAt;
    try { document.dispatchEvent(new CustomEvent('maxx:offline', { detail: { savedAt: savedAt } })); } catch (e) {}
    showBanner(savedAt);
  }

  function showBanner(savedAt) {
    if (typeof document === 'undefined' || !document.body) return;
    var el = document.getElementById('maxxOfflineBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'maxxOfflineBanner';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:sticky;top:0;z-index:250;background:#3a2f12;color:#E8C97A;border-bottom:1px solid #C9A84C;padding:8px 14px;font:13px Outfit,system-ui,sans-serif;text-align:center';
      document.body.insertBefore(el, document.body.firstChild);
    }
    var d = new Date(savedAt);
    el.textContent = 'Offline — showing your saved copy from ' + d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '. Changes need internet.';
  }

  // wrap(obj, 'fnName', keyFn) — keyFn(args) gives the cache key (default: fnName)
  function wrap(obj, name, keyFn) {
    if (!obj || typeof obj[name] !== 'function' || obj[name].__maxxCached) return;
    var orig = obj[name];
    var fn = async function () {
      var args = Array.prototype.slice.call(arguments);
      var k = keyFn ? keyFn(args) : name;
      // Phone says it's offline: don't wait for Supabase to time out, show the saved copy now.
      if (navigator.onLine === false) {
        var quick = load(k);
        if (quick) { markStale(quick.t); return quick.data; }
      }
      try {
        var out = await orig.apply(obj, args);
        save(k, out);
        return out;
      } catch (e) {
        var hit = isNetworkError(e) && load(k);
        if (hit) { markStale(hit.t); return hit.data; }
        throw e;
      }
    };
    fn.__maxxCached = true;
    obj[name] = fn;
  }

  function install() {
    if (window.MaxxAuth) {
      wrap(window.MaxxAuth, 'getMe');
      // Page switches: reuse the signed-in profile for 10 minutes instead of waiting on the network
      // every time. It refreshes in the background, and sign-out wipes it.
      var getMeNet = window.MaxxAuth.getMe;
      if (!getMeNet.__maxxFresh) {
        var fresh = async function () {
          var hit = load('getMe');
          if (hit && Date.now() - hit.t < 10 * 60 * 1000 && hit.data && hit.data.role) {
            getMeNet().catch(function () {});
            return hit.data;
          }
          return getMeNet();
        };
        fresh.__maxxFresh = true; fresh.__maxxCached = true;
        window.MaxxAuth.getMe = fresh;
      }
      var so = window.MaxxAuth.signOut;
      if (so && !so.__maxxClear) {
        window.MaxxAuth.signOut = async function () { clear(); return so.apply(this, arguments); };
        window.MaxxAuth.signOut.__maxxClear = true;
      }
    }
    if (window.MaxxLeads) wrap(window.MaxxLeads, 'listLeads');
    if (window.MaxxEvents) wrap(window.MaxxEvents, 'listEvents');
    if (window.MaxxEventFeed) {
      wrap(window.MaxxEventFeed, 'listAccessibleEvents');
      wrap(window.MaxxEventFeed, 'listUploads', function (a) { return 'uploads:' + a[0]; });
      wrap(window.MaxxEventFeed, 'listEventMembers', function (a) { return 'members:' + a[0]; });
      wrap(window.MaxxEventFeed, 'getMyEventMembership', function (a) { return 'membership:' + a[0]; });
    }
  }

  window.MaxxOffline = { save: save, load: load, clear: clear, wrap: wrap, install: install, isNetworkError: isNetworkError };
  install();
})();
