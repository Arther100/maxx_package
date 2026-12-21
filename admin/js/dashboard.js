/* MAXX admin dashboard: monthly numbers, target, channels and today's to-do lists.
 * Data comes from the leads table (MaxxLeads.listLeads). Works offline from the last saved copy.
 */
(function () {
  var L = window.MaxxLeads;
  var TARGET_MIN = 3, TARGET_MAX = 5; // bookings per month
  var IST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
  var leads = [];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function istDay(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : IST.format(d); }
  function today() { return IST.format(new Date()); }
  function fmtDay(ymd) {
    if (!ymd) return '—';
    var d = new Date(String(ymd).slice(0, 10) + 'T00:00:00');
    return isNaN(d) ? ymd : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function ago(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    if (!(ms >= 0)) return '';
    var h = Math.floor(ms / 3600000);
    if (h < 1) return Math.max(1, Math.floor(ms / 60000)) + ' min ago';
    if (h < 24) return h + ' h ago';
    return Math.floor(h / 24) + ' days ago';
  }
  function rupees(n) {
    if (!n) return '₹0';
    if (n >= 100000) return '₹' + (n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '') + 'L';
    return '₹' + Math.round(n).toLocaleString('en-IN');
  }

  // "₹2,00,000 – ₹3,00,000" -> 250000 ; "₹15,00,000+" -> 1500000 ; "18,00,000" -> 1800000
  function budgetMid(b) {
    var nums = String(b || '').replace(/,/g, '').match(/\d+(\.\d+)?/g);
    if (!nums) return 0;
    var v = nums.map(Number).filter(function (n) { return n >= 1000; });
    if (!v.length) return 0;
    return v.length >= 2 ? (v[0] + v[1]) / 2 : v[0];
  }

  function markSuperseded(list) {
    var latest = {};
    list.forEach(function (l) {
      if (l.status === 'Incomplete' || !l.phoneE164) return;
      var t = String(l.submittedAt);
      if (!latest[l.phoneE164] || t > latest[l.phoneE164]) latest[l.phoneE164] = t;
    });
    list.forEach(function (l) {
      l.superseded = l.status === 'Incomplete' && !!l.phoneE164 && !!latest[l.phoneE164] && latest[l.phoneE164] >= String(l.submittedAt);
    });
  }

  function monthStats(ym) {
    var inMonth = leads.filter(function (l) { return istDay(l.submittedAt).slice(0, 7) === ym; });
    var real = inMonth.filter(function (l) { return l.status !== 'Incomplete'; });
    var by = function (s) { return inMonth.filter(function (l) { return l.status === s; }); };
    var confirmed = by('Confirmed');
    var value = confirmed.reduce(function (sum, l) { return sum + budgetMid(l.budget); }, 0);
    return {
      inMonth: inMonth, enquiries: real.length,
      drafts: inMonth.filter(function (l) { return l.status === 'Incomplete' && !l.superseded; }).length,
      quoted: by('Quoted').length, confirmed: confirmed.length,
      rate: real.length ? Math.round(confirmed.length / real.length * 100) : 0,
      value: value
    };
  }

  function waLink(l, tpl) {
    var url = L.whatsappUrl(l.phone, L.buildMessage(tpl, l));
    return url ? '<a class="wa" href="' + esc(url) + '" target="_blank" rel="noopener">WhatsApp</a>' : '';
  }

  function render() {
    var ym = $('monthPick').value || today().slice(0, 7);
    var s = monthStats(ym);
    var leadsUrl = '../bookers-details.html';
    var cards = [
      [s.enquiries, 'Enquiries', 'received this month'],
      [s.quoted, 'Quoted', 'waiting on customer'],
      [s.confirmed, 'Bookings', s.rate + '% of enquiries'],
      [rupees(s.value), 'Est. booking value', 'from customer budgets'],
      [s.drafts, 'Incomplete', 'stopped before confirming']
    ];
    $('kpis').innerHTML = cards.map(function (c) {
      return '<a class="kpi" href="' + leadsUrl + '"><div class="kpi-num">' + esc(c[0]) + '</div><div class="kpi-label">' + esc(c[1]) + '</div><div class="kpi-sub">' + esc(c[2]) + '</div></a>';
    }).join('');

    // Target
    var pct = Math.min(100, Math.round(s.confirmed / TARGET_MAX * 100));
    $('targetBar').querySelector('i').style.width = pct + '%';
    $('targetBar').setAttribute('aria-valuenow', s.confirmed);
    $('targetBar').setAttribute('aria-valuemax', TARGET_MAX);
    $('targetText').textContent = s.confirmed + ' of ' + TARGET_MIN + '–' + TARGET_MAX + ' bookings';
    var isCurrent = ym === today().slice(0, 7);
    var need = TARGET_MIN - s.confirmed;
    $('targetHint').textContent = s.confirmed >= TARGET_MAX ? 'Target reached. Great month.'
      : s.confirmed >= TARGET_MIN ? 'Minimum reached — ' + (TARGET_MAX - s.confirmed) + ' more for the top of the range.'
      : (isCurrent ? need + ' more booking' + (need === 1 ? '' : 's') + ' to reach the minimum. ' + s.quoted + ' quoted lead' + (s.quoted === 1 ? ' is' : 's are') + ' waiting — follow them up first.'
      : 'Finished ' + need + ' short of the minimum.');

    // Channels
    var ch = {};
    s.inMonth.forEach(function (l) {
      if (l.status === 'Incomplete') return;
      var k = l.channel || 'none';
      ch[k] = ch[k] || { n: 0, c: 0 };
      ch[k].n++; if (l.status === 'Confirmed') ch[k].c++;
    });
    var keys = Object.keys(ch).sort(function (a, b) { return ch[b].n - ch[a].n; });
    var max = keys.length ? ch[keys[0]].n : 1;
    $('channels').innerHTML = keys.length
      ? keys.map(function (k) {
          return '<div class="ch"><span>' + esc(k === 'none' ? 'Not set' : L.channelLabel(k)) + '</span>' +
            '<span class="ch-bar"><i style="width:' + (ch[k].n / max * 100) + '%"></i><b style="width:' + (ch[k].c / max * 100) + '%"></b></span>' +
            '<span class="ch-n">' + ch[k].n + ' · ' + ch[k].c + ' booked</span></div>';
        }).join('') + '<div class="legend"><i></i>enquiries<b></b>bookings</div>'
      : '<p class="empty-s">No enquiries in this month yet.</p>';

    // Reply now: New leads, oldest first (all months)
    var reply = leads.filter(function (l) { return l.status === 'New'; })
      .sort(function (a, b) { return String(a.submittedAt).localeCompare(String(b.submittedAt)); });
    $('replyCount').textContent = reply.length ? '(' + reply.length + ')' : '';
    $('replyList').innerHTML = reply.length ? reply.slice(0, 8).map(function (l) {
      return '<div class="item"><div><div class="who">' + esc(l.name) + '</div><div class="meta">' +
        esc([l.eventType, l.date ? fmtDay(l.date) : '', l.location].filter(Boolean).join(' · ')) + ' · ' + esc(ago(l.submittedAt)) + '</div></div>' + waLink(l, 'confirmation') + '</div>';
    }).join('') : '<p class="empty-s">All caught up — no new leads waiting.</p>';

    // Upcoming confirmed events (next 60 days)
    var t = today(), end = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    var up = leads.filter(function (l) { return l.status === 'Confirmed' && l.date && l.date >= t && l.date <= end; })
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    $('upcoming').innerHTML = up.length ? up.map(function (l) {
      var days = Math.round((new Date(l.date + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000);
      return '<div class="item"><div><div class="who">' + esc(fmtDay(l.date)) + ' — ' + esc(l.name) + '</div><div class="meta">' +
        esc([l.eventType, l.location, l.venueNote].filter(Boolean).join(' · ')) + '</div></div><span class="meta">' + (days === 0 ? 'Today' : 'in ' + days + ' d') + '</span></div>';
    }).join('') : '<p class="empty-s">No confirmed events in the next 60 days.</p>';

    // Drafts to follow up (last 14 days)
    var since = new Date(Date.now() - 14 * 86400000).toISOString();
    var drafts = leads.filter(function (l) { return l.status === 'Incomplete' && !l.superseded && String(l.submittedAt) >= since; });
    $('drafts').innerHTML = drafts.length ? drafts.slice(0, 8).map(function (l) {
      return '<div class="item"><div><div class="who">' + esc(l.name) + '</div><div class="meta">Stopped at step ' + esc(l.lastStep || 1) + ' of 6 · ' + esc(ago(l.submittedAt)) + '</div></div>' + waLink(l, 'complete') + '</div>';
    }).join('') : '<p class="empty-s">No unfinished bookings in the last 2 weeks.</p>';
  }

  async function load() {
    leads = await L.listLeads();
    markSuperseded(leads);
    render();
  }

  function showError(msg) {
    $('loadingBox').style.display = 'none';
    var e = $('errorBox'); e.style.display = 'block'; e.textContent = msg;
  }

  (async function init() {
    $('logoutBtn').addEventListener('click', async function () {
      try { await MaxxAuth.signOut(); location.href = 'login.html'; } catch (err) { showError(err.message || 'Failed to sign out.'); }
    });
    try {
      if (!window.MaxxAuth) throw new Error(window.MaxxAuthInitError || 'Admin login is not set up.');
      var session = await MaxxAuth.requireAuth('login.html');
      if (!session) return;
      var me = await MaxxAuth.getMe();
      if (!MaxxAuth.isFullAdmin(me.role)) { location.href = 'event-feed.html'; return; }
      $('welcomeName').textContent = me.full_name || me.email;
      $('emailValue').textContent = me.email || '-';
      $('roleValue').textContent = me.role || '-';
      $('orgValue').textContent = me.organization_name || (me.role === 'platform_owner' ? 'All organizations' : '-');
      MaxxAuth.applyAdminNav(me.role);

      $('monthPick').value = today().slice(0, 7);
      $('monthPick').max = today().slice(0, 7);
      $('monthPick').addEventListener('change', render);
      if (window.MaxxLeadAlerts) { MaxxLeadAlerts.bindButton($('alertBtn')); MaxxLeadAlerts.start(); }

      await load();
      $('loadingBox').style.display = 'none';
      $('dash').style.display = 'block';

      // Live refresh when leads change.
      if (navigator.onLine !== false) {
        var timer;
        try { L.subscribeLeads(function () { clearTimeout(timer); timer = setTimeout(load, 800); }, 'maxx-dashboard'); } catch (e) {}
      }
    } catch (err) {
      showError((err && err.message) || 'Failed to load the dashboard.');
    }
  })();

  window.MaxxDashboard = { budgetMid: budgetMid };
})();
