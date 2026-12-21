/* MAXX homepage behaviour: menu, compare slider, tabs, reviews, enquiry form. */
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Mobile menu
  window.toggleMenu = function () {
    var m = document.getElementById('mobileMenu');
    var b = document.querySelector('.hamburger');
    var open = m.classList.toggle('open');
    if (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
  };
  document.querySelectorAll('#mobileMenu a').forEach(function (a) {
    a.addEventListener('click', function () { document.getElementById('mobileMenu').classList.remove('open'); });
  });

  // Preview / finished compare slider
  var cmp = document.getElementById('compare');
  if (cmp) {
    var range = cmp.querySelector('input');
    var set = function (v) { cmp.style.setProperty('--pos', v + '%'); };
    range.addEventListener('input', function () { set(range.value); });
    // One orchestrated moment: the handle glides once on load to show it can be dragged.
    if (!reduce) {
      var frames = [[0, 50], [700, 50], [1500, 22], [2500, 50]];
      var start = null, touched = false;
      range.addEventListener('pointerdown', function () { touched = true; });
      range.addEventListener('keydown', function () { touched = true; });
      var ease = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
      var step = function (ts) {
        if (touched) return;
        if (start === null) start = ts;
        var t = ts - start, v = 50;
        for (var i = 1; i < frames.length; i++) {
          if (t <= frames[i][0]) {
            var a = frames[i - 1], b = frames[i];
            v = a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0]));
            break;
          }
          v = frames[frames.length - 1][1];
        }
        set(v); range.value = Math.round(v);
        if (t < frames[frames.length - 1][0]) requestAnimationFrame(step);
      };
      var go = function () { setTimeout(function () { requestAnimationFrame(step); }, 300); };
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (es) {
          if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); go(); }
        }, { threshold: 0.6 });
        io.observe(cmp);
      } else { window.addEventListener('load', go); }
    }
  }

  // Tabs (WAI-ARIA pattern, arrow keys move between tabs)
  document.querySelectorAll('[role="tablist"]').forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { e.preventDefault(); select(tabs[(i + 1) % tabs.length], true); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); select(tabs[(i - 1 + tabs.length) % tabs.length], true); }
      });
    });
  });
  // A link to a hidden tab panel (e.g. #catering) opens that tab.
  function openFromHash() {
    var id = location.hash.slice(1);
    var tab = id && document.querySelector('[role="tab"][aria-controls="' + id + '"]');
    if (tab) tab.click();
  }
  window.addEventListener('hashchange', openFromHash); openFromHash();

  // Reviews
  var quotes = Array.prototype.slice.call(document.querySelectorAll('.quote'));
  var qi = 0;
  function showQuote(n) {
    if (!quotes.length) return;
    qi = (n + quotes.length) % quotes.length;
    quotes.forEach(function (q, i) { q.classList.toggle('is-on', i === qi); });
    var c = document.getElementById('qCount'); if (c) c.textContent = (qi + 1) + ' of ' + quotes.length;
  }
  var prev = document.getElementById('qPrev'), next = document.getElementById('qNext');
  if (prev) prev.addEventListener('click', function () { showQuote(qi - 1); });
  if (next) next.addEventListener('click', function () { showQuote(qi + 1); });

  // Enquiry form -> WhatsApp
  window.sendWhatsApp = function (ev) {
    if (ev) ev.preventDefault();
    var f = document.getElementById('enquiry');
    var v = function (n) { return (f.elements[n] && f.elements[n].value || '').trim(); };
    var text = 'Hi MAXX Events 🙏\n\nName: ' + v('name') + '\nPhone: ' + v('phone') + '\nEvent: ' + v('event') +
      '\nDate: ' + v('date') + '\nCity: ' + v('city') + '\nMessage: ' + v('msg') + '\n\n@maxxeventsplanners';
    window.open('https://wa.me/918778667396?text=' + encodeURIComponent(text), '_blank', 'noopener');
  };
})();
