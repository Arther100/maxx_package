/* New-lead alerts for admins. While any admin screen with this script is open
 * (even in a background tab or the installed app), a new confirmed booking shows a
 * phone/desktop notification and plays a short chime.
 * Needs: Supabase Realtime enabled on public.leads, and the user to tap "Enable".
 */
(function () {
  var PREF = 'maxx_alerts_on';
  var channel = null;
  var seen = {};

  function enabled() { try { return localStorage.getItem(PREF) === '1' && 'Notification' in window && Notification.permission === 'granted'; } catch (e) { return false; } }

  function chime() {
    try {
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      var ctx = new C(), t = ctx.currentTime;
      [880, 1320].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, t + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.3);
        o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.32);
      });
    } catch (e) {}
  }

  function leadsUrl() {
    var inAdmin = /\/admin\//.test(location.pathname);
    return (inAdmin ? '../' : '') + 'bookers-details.html';
  }

  async function notify(row) {
    if (!row || seen[row.id]) return;
    seen[row.id] = true;
    var title = 'New booking: ' + (row.name || 'Customer');
    var body = [row.event_type, row.event_date, row.location, row.budget].filter(Boolean).join(' · ');
    var opts = { body: body, tag: 'lead-' + row.id, icon: (/\/admin\//.test(location.pathname) ? '../' : '') + 'icons/icon-192.png', data: { url: leadsUrl() } };
    chime();
    try {
      var reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) { await reg.showNotification(title, opts); return; }
    } catch (e) {}
    try { var n = new Notification(title, opts); n.onclick = function () { window.focus(); location.href = leadsUrl(); }; } catch (e) {}
  }

  function isNewBooking(p) {
    var n = p && p.new;
    if (!n || n.status !== 'New') return false;
    if (p.eventType === 'INSERT') return true;
    return p.eventType === 'UPDATE' && p.old && p.old.status === 'Incomplete';
  }

  function start() {
    if (channel || !enabled() || !window.MaxxLeads) return;
    try {
      channel = window.MaxxLeads.subscribeLeads(function (p) { if (isNewBooking(p)) notify(p.new); }, 'maxx-lead-alerts');
    } catch (e) { console.warn('Lead alerts could not start:', e); }
  }

  async function enable() {
    if (!('Notification' in window)) throw new Error('This browser does not support notifications.');
    var perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
    localStorage.setItem(PREF, '1');
    start();
  }
  function disable() {
    localStorage.removeItem(PREF);
    if (channel && window.MaxxLeads) window.MaxxLeads.unsubscribe(channel);
    channel = null;
  }

  // Optional toggle button: any element with data-lead-alerts
  function bindButton(btn) {
    function paint() { btn.textContent = enabled() ? '🔔 Alerts on' : '🔕 Turn on new-lead alerts'; btn.classList.toggle('on', enabled()); }
    paint();
    btn.addEventListener('click', async function () {
      try { if (enabled()) disable(); else await enable(); } catch (e) { alert(e.message || e); }
      paint();
    });
  }

  window.MaxxLeadAlerts = { enable: enable, disable: disable, enabled: enabled, start: start, bindButton: bindButton, _isNewBooking: isNewBooking };
})();
