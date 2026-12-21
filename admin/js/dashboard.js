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


  /* ---------------- charts ---------------- */
  function shiftMonth(ym, n) {
    var d = new Date(ym + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 7);
  }
  function monthShort(ym) {
    return new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
  }
  function niceMax(v) {
    if (v <= 4) return 4;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }
  var tipEl = null;
  function tip(host, html, x, y) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'status'); }
    if (tipEl.parentNode !== host) host.appendChild(tipEl);
    if (!html) { tipEl.classList.remove('show'); return; }
    tipEl.innerHTML = html; tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px'; tipEl.classList.add('show');
  }

  // 1) Six-month columns: enquiries (light) with bookings (dark) inside, same scale.
  function renderTrend(endYm) {
    var months = [];
    for (var i = 5; i >= 0; i--) months.push(shiftMonth(endYm, -i));
    var data = months.map(function (m) { var st = monthStats(m); return { m: m, e: st.enquiries, b: st.confirmed }; });
    var max = niceMax(Math.max.apply(null, data.map(function (d) { return d.e; }).concat([1])));
    var host0 = $('trend'); var W = Math.max(280, Math.round(host0.clientWidth || 640)), H = W < 480 ? 220 : 250, L = 30, R = 8, T = 18, B = 28, pw = W - L - R, ph = H - T - B;
    var slot = pw / data.length, bw = Math.min(48, slot * 0.56);
    var y = function (v) { return T + ph - (v / max) * ph; };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">';
    [0, 0.5, 1].forEach(function (f) {
      var v = Math.round(max * f), yy = y(v);
      svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '"/>' +
        '<text class="ax" x="' + (L - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + v + '</text>';
    });
    data.forEach(function (d, i) {
      var cx = L + slot * i + slot / 2, x = cx - bw / 2;
      var he = (d.e / max) * ph, hb = (d.b / max) * ph;
      var r = 4;
      var col = function (h, cls, inset) {
        if (h <= 0) return '';
        var xx = x + inset, ww = bw - inset * 2, yy = T + ph - h, rr = Math.min(r, h);
        return '<path fill="var(' + cls + ')" d="M' + xx + ',' + (T + ph) + 'V' + (yy + rr) + 'Q' + xx + ',' + yy + ' ' + (xx + rr) + ',' + yy + 'H' + (xx + ww - rr) + 'Q' + (xx + ww) + ',' + yy + ' ' + (xx + ww) + ',' + (yy + rr) + 'V' + (T + ph) + 'Z"/>';
      };
      svg += '<g data-i="' + i + '">' + col(he, '--c-enq', 0) + col(hb, '--c-book', bw * 0.2) + '</g>';
      if (d.e) svg += '<text class="val" x="' + cx + '" y="' + (T + ph - he - 6) + '" text-anchor="middle">' + d.e + '</text>';
      if (d.b && hb > 18) svg += '<text class="val-in" x="' + cx + '" y="' + (T + ph - hb + 15) + '" text-anchor="middle">' + d.b + '</text>';
      var cur = d.m === today().slice(0, 7);
      svg += '<text class="ax" x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle"' + (cur ? ' style="font-weight:600;fill:var(--white)"' : '') + '>' + monthShort(d.m) + '</text>';
      svg += '<rect class="hit" data-i="' + i + '" x="' + (L + slot * i) + '" y="' + T + '" width="' + slot + '" height="' + ph + '" tabindex="0"/>';
    });
    svg += '</svg>';
    var host = $('trend');
    host.innerHTML = svg;
    host.setAttribute('aria-label', data.map(function (d) { return monthShort(d.m) + ': ' + d.e + ' enquiries, ' + d.b + ' bookings'; }).join('; '));
    var show = function (el) {
      var i = +el.getAttribute('data-i'), d = data[i];
      var box = host.getBoundingClientRect(), r = el.getBoundingClientRect();
      var rate = d.e ? Math.round(d.b / d.e * 100) + '% booked' : 'no enquiries';
      tip(host, '<b>' + new Date(d.m + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + '</b>' + d.e + ' enquiries · ' + d.b + ' bookings<br>' + rate,
        r.left - box.left + r.width / 2, Math.max(0, r.top - box.top + (1 - d.e / max) * r.height));
    };
    host.querySelectorAll('.hit').forEach(function (h) {
      h.addEventListener('mouseenter', function () { show(h); });
      h.addEventListener('focus', function () { show(h); });
      h.addEventListener('mouseleave', function () { tip(host, ''); });
      h.addEventListener('blur', function () { tip(host, ''); });
    });
    $('trendTable').innerHTML = '<table><thead><tr><th>Month</th><th>Enquiries</th><th>Bookings</th></tr></thead><tbody>' +
      data.map(function (d) { return '<tr><td>' + monthShort(d.m) + ' ' + d.m.slice(0, 4) + '</td><td>' + d.e + '</td><td>' + d.b + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  // 2) Funnel for the chosen month: how far each enquiry got.
  function renderFunnel(ym, s) {
    var real = s.inMonth.filter(function (l) { return l.status !== 'Incomplete'; });
    var at = function (list) { return real.filter(function (l) { return list.indexOf(l.status) !== -1; }).length; };
    var stages = [
      ['Enquiries', 'all requests', real.length],
      ['Replied', 'contacted or further', at(['Contacted', 'Quoted', 'Confirmed'])],
      ['Quoted', 'price sent', at(['Quoted', 'Confirmed'])],
      ['Booked', 'confirmed', at(['Confirmed'])]
    ];
    var top = Math.max(1, stages[0][2]);
    $('funnelSub').textContent = 'Enquiries received in ' + new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + '. Cancelled leads are not counted past the first step.';
    $('funnel').innerHTML = real.length ? stages.map(function (st, i) {
      var pct = st[2] / top * 100;
      var drop = i > 0 && stages[i - 1][2] ? Math.round(st[2] / stages[i - 1][2] * 100) + '% of the step above' : '';
      return (i > 0 ? '<div class="funnel-drop">' + drop + '</div>' : '') +
        '<div class="funnel-row"><span class="lab">' + st[0] + '<small>' + st[1] + '</small></span>' +
        '<span class="funnel-track"><span class="funnel-fill' + (i < 3 ? ' lighter' : '') + '" style="width:' + pct + '%"></span></span>' +
        '<span class="num">' + st[2] + '</span></div>';
    }).join('') : '<p class="empty-s">No enquiries in this month yet.</p>';
  }

  // 3) Channels for the chosen month.
  function renderChannels(ym, s) {
    var ch = {};
    s.inMonth.forEach(function (l) {
      if (l.status === 'Incomplete') return;
      var k = l.channel || 'none';
      ch[k] = ch[k] || { n: 0, c: 0 };
      ch[k].n++; if (l.status === 'Confirmed') ch[k].c++;
    });
    var keys = Object.keys(ch).sort(function (a, b) { return ch[b].n - ch[a].n || ch[b].c - ch[a].c; });
    var max = keys.length ? ch[keys[0]].n : 1;
    $('chSub').textContent = 'Enquiries received in ' + monthShort(ym) + ' ' + ym.slice(0, 4) + ', by channel';
    $('channels').innerHTML = keys.length ? keys.map(function (k) {
      var name = k === 'none' ? 'Not set' : L.channelLabel(k);
      return '<div class="ch-row" title="' + esc(name + ': ' + ch[k].n + ' enquiries, ' + ch[k].c + ' booked') + '"><span class="lab">' + esc(name) + '</span>' +
        '<span class="ch-track"><i style="width:' + (ch[k].n / max * 100) + '%"></i><b style="width:' + (ch[k].c / max * 100) + '%"></b></span>' +
        '<span class="num"><strong>' + ch[k].n + '</strong> · ' + ch[k].c + ' booked</span></div>';
    }).join('') : '<p class="empty-s">No enquiries in this month yet.</p>';
  }

  var lastYm = null, resizeT;
  function renderCharts(ym, s) { lastYm = ym; renderTrend(ym); renderFunnel(ym, s); renderChannels(ym, s); }
  window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(function () { if (lastYm) renderTrend(lastYm); }, 150); });

  function waLink(l, tpl) {
    var url = L.whatsappUrl(l.phone, L.buildMessage(tpl, l));
    return url ? '<a class="wa" href="' + esc(url) + '" target="_blank" rel="noopener">WhatsApp</a>' : '';
  }

  function render() {
    var ym = $('monthPick').value || today().slice(0, 7);
    var s = monthStats(ym);
    var leadsUrl = '../bookers-details.html';
    var prevYm = shiftMonth(ym, -1), p = monthStats(prevYm);
    var delta = function (now, before) {
      var d = now - before;
      return d > 0 ? ['up', '+' + d + ' vs ' + monthShort(prevYm)] : d < 0 ? ['down', d + ' vs ' + monthShort(prevYm)] : ['flat', 'same as ' + monthShort(prevYm)];
    };
    var cards = [
      [s.enquiries, 'Enquiries', 'received this month'],
      [s.quoted, 'Quoted', 'waiting on customer'],
      [s.confirmed, 'Bookings', s.rate + '% of enquiries'],
      [rupees(s.value), 'Est. booking value', 'from customer budgets'],
      [s.drafts, 'Incomplete', 'stopped before confirming']
    ];
    var deltas = [delta(s.enquiries, p.enquiries), delta(s.quoted, p.quoted), delta(s.confirmed, p.confirmed), null, null];
    $('kpis').innerHTML = cards.map(function (c, i) {
      var dl = deltas[i];
      return '<a class="kpi" href="' + leadsUrl + '"><div class="kpi-num">' + esc(c[0]) + '</div><div class="kpi-label">' + esc(c[1]) + '</div><div class="kpi-sub">' + esc(c[2]) + '</div>' +
        (dl ? '<div class="kpi-delta ' + dl[0] + '">' + esc(dl[1]) + '</div>' : '') + '</a>';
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

    renderCharts(ym, s);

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
      return '<div class="item"><div><div class="who">' + esc(l.name) + '</div><div class="meta">Stopped at step ' + esc(l.lastStep || 1) + ' · ' + esc(ago(l.submittedAt)) + '</div></div>' + waLink(l, 'complete') + '</div>';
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
      if (lastYm) renderTrend(lastYm); // measure the real width now that it is visible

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
