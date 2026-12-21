/* MAXX lead attribution: remembers where a visitor first came from (30 days, this browser only)
 * and exposes window.MaxxAttribution.get() -> { channel, utm }.
 * Use tagged links in ads and bios, e.g.
 *   Instagram bio : https://<site>/?utm_source=instagram&utm_medium=bio
 *   Meta ad       : ...?utm_source=facebook&utm_medium=paid&utm_campaign=dec_wedding
 *   Referral card : ...?ref=referral     Vendor partner : ...?ref=vendor
 */
(function () {
  var KEY = 'maxx_attr_v1';
  var TTL = 30 * 24 * 3600 * 1000;
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'fbclid', 'gclid'];

  function classify(utm, referrer) {
    var src = (utm.utm_source || '').toLowerCase();
    var med = (utm.utm_medium || '').toLowerCase();
    var ref = (utm.ref || '').toLowerCase();
    var paid = /paid|cpc|ppc|ad|ads|sponsored/.test(med);
    if (ref === 'referral' || ref === 'friend' || med === 'referral') return 'referral';
    if (ref === 'vendor' || ref === 'partner') return 'vendor';
    if (utm.gclid) return 'google_ad';
    if (utm.fbclid && paid) return 'meta_ad';
    if (/insta|^ig$/.test(src)) return paid ? 'meta_ad' : 'instagram';
    if (/facebook|^fb$|meta/.test(src)) return paid ? 'meta_ad' : 'facebook';
    if (/google/.test(src)) return paid ? 'google_ad' : 'google';
    if (/whatsapp|^wa$/.test(src)) return 'whatsapp';
    if (/youtube|^yt$/.test(src)) return 'youtube';
    if (src) return 'other';
    var r = (referrer || '').toLowerCase();
    if (/instagram\.com/.test(r)) return 'instagram';
    if (/facebook\.com|fb\.com/.test(r)) return utm.fbclid ? 'meta_ad' : 'facebook';
    if (/google\./.test(r)) return 'google';
    if (/youtube\.com|youtu\.be/.test(r)) return 'youtube';
    if (/whatsapp|wa\.me/.test(r)) return 'whatsapp';
    if (utm.fbclid) return 'facebook';
    return r && r.indexOf(location.host) === -1 ? 'other' : 'direct';
  }

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && Date.now() - v.t < TTL) return v;
    } catch (e) {}
    return null;
  }

  function capture() {
    var params = new URLSearchParams(location.search);
    var utm = {};
    UTM_KEYS.forEach(function (k) { var v = params.get(k); if (v) utm[k] = v.slice(0, 100); });
    var ref = document.referrer && document.referrer.indexOf(location.host) === -1 ? document.referrer : '';
    var existing = read();
    // First touch wins, unless this visit carries explicit tags and the stored one was just "direct".
    if (existing && !(Object.keys(utm).length && existing.channel === 'direct')) return existing;
    var rec = { channel: classify(utm, ref), utm: Object.keys(utm).length ? utm : null, t: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch (e) {}
    return rec;
  }

  var current = capture();
  window.MaxxAttribution = {
    get: function () { return { channel: current.channel, utm: current.utm }; },
    classify: classify
  };
})();
