/* MAXX Events quotation: draft builder, totals and the client-facing templates.
   Used by admin/quote.html (builder, admin only) and quote/index.html (client link).
   Nothing here knows the rate card's market ranges: the client page only ever gets
   the lines that were saved on the quote. */
(function () {
  "use strict";

  var TEMPLATES = [
    { id: "royal", name: "Royal", hint: "Maroon & gold, ornate", swatch: ["#5B1020", "#C9A84C", "#FBF5EA"] },
    { id: "ivory", name: "Ivory", hint: "Clean and light", swatch: ["#FFFDF8", "#1F1B16", "#B08D57"] },
    { id: "temple", name: "Temple", hint: "Traditional Tamil", swatch: ["#8B1E1E", "#E8A317", "#FFF4DC"] },
    { id: "noir", name: "Noir", hint: "Dark luxury", swatch: ["#0E0E10", "#D4AF37", "#F5F1E8"] },
    { id: "classic", name: "Classic", hint: "Simple invoice", swatch: ["#FFFFFF", "#1F3A5F", "#E8EEF6"] },
  ];

  var GST_RATE = 0.18;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function inr(n) {
    var v = Math.round(num(n));
    return (v < 0 ? "-₹" : "₹") + Math.abs(v).toLocaleString("en-IN");
  }
  function qtyText(q) {
    var n = num(q);
    return Number.isInteger(n) ? n.toLocaleString("en-IN") : String(Math.round(n * 100) / 100);
  }
  function uid() { return "l" + Math.random().toString(36).slice(2, 10); }
  function niceDate(d, long) {
    if (!d) return "";
    var dt = d instanceof Date ? d : new Date(String(d).slice(0, 10) + "T00:00:00");
    if (isNaN(dt)) return "";
    return dt.toLocaleDateString("en-IN", long
      ? { weekday: "short", day: "numeric", month: "long", year: "numeric" }
      : { day: "numeric", month: "short", year: "numeric" });
  }
  function addDays(d, n) {
    var dt = new Date(d); dt.setDate(dt.getDate() + n); return dt;
  }

  /* ---------- context from a lead ---------- */
  function guestsFromText(t) {
    var s = String(t || "");
    var all = s.match(/\d+/g);
    if (!all) return 0;
    return Math.max.apply(null, all.map(Number));
  }

  function leadContext(lead) {
    lead = lead || {};
    var mc = lead.meal_counts || null;
    var meals = { breakfast: { veg: 0, nonveg: 0 }, lunch: { veg: 0, nonveg: 0 }, dinner: { veg: 0, nonveg: 0 } };
    var fromMeals = false;
    if (mc && typeof mc === "object") {
      ["breakfast", "lunch", "dinner"].forEach(function (m) {
        var r = mc[m] || {};
        meals[m].veg = Math.max(0, Math.round(num(r.veg)));
        meals[m].nonveg = Math.max(0, Math.round(num(r.nonveg)));
        if (meals[m].veg || meals[m].nonveg) fromMeals = true;
      });
    }
    if (!fromMeals) {
      var v = guestsFromText(lead.veg_count), n = guestsFromText(lead.non_veg_count);
      if (v || n) { meals.lunch.veg = v; meals.lunch.nonveg = n; }
    }
    var maxGuests = 0;
    ["breakfast", "lunch", "dinner"].forEach(function (m) {
      maxGuests = Math.max(maxGuests, meals[m].veg + meals[m].nonveg);
    });
    var days = 1;
    if (lead.event_date && lead.event_end_date) {
      var d = Math.round((new Date(lead.event_end_date) - new Date(lead.event_date)) / 864e5) + 1;
      if (d > 1 && d < 15) days = d;
    }
    var ex = lead.extra_counts || {};
    return {
      meals: meals,
      maxGuests: maxGuests,
      guestsKnown: maxGuests > 0,
      guests: maxGuests || 300,
      days: days,
      tier: hallTier(maxGuests || 300),
      returnGifts: Math.round(num(ex.return_gifts)),
      invitations: Math.round(num(ex.printed_invitations)),
    };
  }

  function hallTier(guests) {
    if (guests < 300) return "small";
    if (guests <= 700) return "medium";
    return "large";
  }

  function qtyFor(item, ctx) {
    var u = String(item.unit || "").toLowerCase();
    var cat = String(item.category || "");
    if (u === "day" || u === "car per day") return ctx.days;
    if (u === "guest" || u === "chair" || u === "plate") return ctx.guests;
    if (u === "card") return ctx.invitations || ctx.guests;
    if (cat.indexOf("Gifts") === 0 && (u === "set" || u === "piece") && !/book/i.test(item.name)) {
      return ctx.returnGifts || ctx.guests;
    }
    if (u === "table") return 10;
    if (u === "person per shift") return Math.max(2, Math.ceil(ctx.guests / 40));
    if (u === "guard per shift" || u === "staff per shift") return 2;
    if (u === "sq ft") return 1500;
    if (u === "km") return 300;
    if (u === "hand") return 20;
    return 1;
  }

  function lineFrom(item, qty, note) {
    return {
      k: uid(),
      ref: item.id || null,
      cat: item.category,
      name: item.name,
      unit: item.unit || "",
      qty: qty,
      rate: num(item.rate),
      desc: item.dishes || "",
      note: note || "",
    };
  }

  function findByName(rates, name) {
    for (var i = 0; i < rates.length; i++) if (rates[i].name === name) return rates[i];
    return null;
  }

  /* Draft quote from what the client picked. Admin reviews every line before sending. */
  function buildDraft(lead, rates) {
    rates = (rates || []).filter(function (r) { return r.active !== false; });
    var ctx = leadContext(lead);
    var lines = [];
    var services = (lead && lead.services) || {};
    var picked = [];
    Object.keys(services).forEach(function (cat) {
      (services[cat] || []).forEach(function (name) { picked.push(name); });
    });

    picked.forEach(function (formName) {
      if (formName === "Veg Catering" || formName === "Non-Veg Catering") return;
      var matches = rates.filter(function (r) { return r.kind === "service" && r.form_service === formName; });
      if (!matches.length) {
        lines.push({ k: uid(), ref: null, cat: "Other", name: formName, unit: "Event", qty: 1, rate: 0, desc: "", note: "No rate set" });
        return;
      }
      var item = matches[0];
      if (matches.length > 1) {
        item = matches.filter(function (m) { return m.tier === ctx.tier; })[0] || matches[0];
      }
      lines.push(lineFrom(item, qtyFor(item, ctx)));
    });

    // Food: one line per meal and type, from the guest counts.
    var vegMenus = (lead && lead.veg_menus) || {};
    var FOOD = {
      breakfast: { veg: "Breakfast – veg", nonveg: "Non-veg Tiffin 1" },
      lunch: { veg: "Lunch – veg (basic menu)", nonveg: "Lunch / dinner – non-veg (basic)" },
      dinner: { veg: "Dinner – veg", nonveg: "Lunch / dinner – non-veg (basic)" },
    };
    var LABEL = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
    var nvMenus = vegMenus.nonveg || [];
    var nvExtras = vegMenus.nonveg_extras || [];
    var maxNonVeg = 0;
    ["breakfast", "lunch", "dinner"].forEach(function (m) {
      maxNonVeg = Math.max(maxNonVeg, ctx.meals[m].nonveg);
      ["veg", "nonveg"].forEach(function (t) {
        var count = ctx.meals[m][t];
        if (!count) return;
        var chosen = t === "veg" ? (vegMenus[m] || []) : nvMenus;
        // A chosen biryani menu (veg or non-veg) has its own per-plate rate.
        var pick = null;
        for (var i = 0; i < chosen.length && !pick; i++) {
          var r = findByName(rates, chosen[i]);
          if (r && (t === "nonveg" || /biryani/i.test(r.name)) && (m !== "breakfast" || t === "veg")) pick = r;
        }
        var item = pick || findByName(rates, FOOD[m][t]);
        if (!item) return;
        var line = lineFrom(item, count);
        line.cat = "Catering & Food";
        if (pick) {
          line.name = LABEL[m] + " – " + item.name;
          var others = chosen.filter(function (c) { return c !== item.name; });
          if (others.length) line.note = "Also asked for: " + others.join(", ");
        } else {
          if (item.kind === "menu") line.name = LABEL[m] + " – non-veg (" + item.name + ")";
          if (line.name.indexOf("Lunch / dinner") === 0) line.name = line.name.replace("Lunch / dinner", LABEL[m]);
          if (chosen.length) line.desc = "Menu: " + chosen.join(", ");
        }
        lines.push(line);
      });
    });
    // Extra non-veg items the client picked: one line each, for the largest non-veg meal.
    nvExtras.forEach(function (name) {
      var r = findByName(rates, name + " (add-on)");
      var line = r ? lineFrom(r, maxNonVeg || ctx.guests)
        : { k: uid(), ref: null, cat: "Catering & Food", name: name + " (add-on)", unit: "Plate", qty: maxNonVeg || ctx.guests, rate: 0, desc: "", note: "No rate set" };
      line.cat = "Catering & Food";
      lines.push(line);
    });

    // Keep the rate card's order.
    var order = {};
    rates.forEach(function (r, i) { if (!(r.category in order)) order[r.category] = i; });
    lines.sort(function (a, b) {
      var oa = a.cat in order ? order[a.cat] : 9999, ob = b.cat in order ? order[b.cat] : 9999;
      return oa - ob;
    });
    return { items: lines, ctx: ctx };
  }

  function defaultOptions(business) {
    business = business || {};
    return {
      discountType: "amount",
      discount: 0,
      gst: false,
      showPrices: true,
      notes: "",
      validityDays: num(business.validity_days) || 15,
      advancePercent: num(business.advance_percent) || 40,
    };
  }

  function totals(items, options) {
    options = options || {};
    var subtotal = 0;
    (items || []).forEach(function (l) { subtotal += num(l.qty) * num(l.rate); });
    var discount = options.discountType === "percent"
      ? subtotal * Math.min(100, Math.max(0, num(options.discount))) / 100
      : Math.min(subtotal, Math.max(0, num(options.discount)));
    discount = Math.round(discount);
    var taxable = subtotal - discount;
    var gst = options.gst ? Math.round(taxable * GST_RATE) : 0;
    var total = taxable + gst;
    var adv = Math.round(total * (num(options.advancePercent) || 0) / 100);
    return { subtotal: Math.round(subtotal), discount: discount, taxable: taxable, gst: gst, total: total, advance: adv };
  }

  function groupLines(items) {
    var groups = [], idx = {};
    (items || []).forEach(function (l) {
      var c = l.cat || "Other";
      if (!(c in idx)) { idx[c] = groups.length; groups.push({ cat: c, lines: [], total: 0 }); }
      var g = groups[idx[c]];
      g.lines.push(l);
      g.total += num(l.qty) * num(l.rate);
    });
    return groups;
  }

  /* ---------- rendering ---------- */
  function eventWhen(lead) {
    if (!lead.event_date) return "Date to be confirmed";
    if (lead.event_end_date && lead.event_end_date !== lead.event_date) {
      var d = Math.round((new Date(lead.event_end_date) - new Date(lead.event_date)) / 864e5) + 1;
      return niceDate(lead.event_date) + " – " + niceDate(lead.event_end_date) + " (" + d + " days)";
    }
    return niceDate(lead.event_date, true);
  }

  function prettyEvent(t) {
    t = String(t || "").replace(/[_-]+/g, " ").trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Event";
  }

  function render(data, templateId) {
    var tpl = TEMPLATES.some(function (t) { return t.id === templateId; }) ? templateId : "royal";
    var b = data.business || {};
    var lead = data.lead || {};
    var q = data.quote || {};
    var o = Object.assign(defaultOptions(b), q.options || {});
    var items = q.items || [];
    var t = totals(items, o);
    var groups = groupLines(items);
    var showPrices = o.showPrices !== false;
    var quoteDate = q.updated_at ? new Date(q.updated_at) : new Date();
    var validTill = addDays(quoteDate, num(o.validityDays) || 15);
    var qno = (lead.quote_code || "MAXX") + (q.version ? "-v" + q.version : "");
    var phones = Array.isArray(b.phones) ? b.phones.filter(Boolean) : [];
    var terms = Array.isArray(b.terms) ? b.terms.filter(Boolean) : [];

    var contact = [];
    phones.forEach(function (p) { contact.push('<span class="q-ci">📞 ' + esc(p) + "</span>"); });
    if (b.email) contact.push('<span class="q-ci">✉️ ' + esc(b.email) + "</span>");
    if (b.website) contact.push('<span class="q-ci">🌐 ' + esc(b.website) + "</span>");
    if (b.instagram) contact.push('<span class="q-ci">📷 ' + esc(b.instagram) + "</span>");
    if (b.address) contact.push('<span class="q-ci">📍 ' + esc(b.address) + "</span>");

    var schedule = String(lead.event_schedule || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean);

    var rows = groups.map(function (g) {
      var head = '<tr class="q-cat"><td colspan="' + (showPrices ? 4 : 2) + '"><span>' + esc(g.cat) + "</span></td></tr>";
      var body = g.lines.map(function (l) {
        var desc = [l.desc, l.note && l.note !== "No rate set" ? l.note : ""].filter(Boolean).join(" · ");
        return '<tr class="q-line"><td class="q-item"><div class="q-iname">' + esc(l.name) + "</div>" +
          (desc ? '<div class="q-idesc">' + esc(desc) + "</div>" : "") + "</td>" +
          '<td class="q-qty">' + qtyText(l.qty) + (l.unit ? ' <span class="q-unit">' + esc(l.unit.toLowerCase()) + "</span>" : "") + "</td>" +
          (showPrices ? '<td class="q-rate">' + inr(l.rate) + '</td><td class="q-amt">' + inr(num(l.qty) * num(l.rate)) + "</td>" : "") +
          "</tr>";
      }).join("");
      var sub = showPrices ? "" : '<tr class="q-sub"><td>' + esc(g.cat) + ' total</td><td class="q-amt">' + inr(g.total) + "</td></tr>";
      return head + body + sub;
    }).join("");

    var sum = '<table class="q-sum">' +
      '<tr><td>Subtotal</td><td>' + inr(t.subtotal) + "</td></tr>" +
      (t.discount ? '<tr class="q-disc"><td>Discount' + (o.discountType === "percent" ? " (" + num(o.discount) + "%)" : "") + "</td><td>- " + inr(t.discount) + "</td></tr>" : "") +
      (t.gst ? "<tr><td>GST (18%)</td><td>" + inr(t.gst) + "</td></tr>" : "") +
      '<tr class="q-total"><td>Total</td><td>' + inr(t.total) + "</td></tr>" +
      (t.advance ? '<tr class="q-adv"><td>Advance to confirm (' + num(o.advancePercent) + "%)</td><td>" + inr(t.advance) + "</td></tr>" : "") +
      "</table>";

    var pay = [];
    if (b.upi) pay.push("<div><strong>UPI:</strong> " + esc(b.upi) + "</div>");
    if (b.bank) pay.push("<div><strong>Bank:</strong> " + esc(b.bank).replace(/\n/g, "<br>") + "</div>");
    if (b.gstin) pay.push("<div><strong>GSTIN:</strong> " + esc(b.gstin) + "</div>");

    var ornament = tpl === "temple" ? '<div class="q-kolam" aria-hidden="true"></div>' : "";

    return '<div class="q-doc q-' + tpl + '">' + ornament +
      '<header class="q-head">' +
        '<div class="q-brand"><div class="q-logo"><span>MA</span><b>XX</b></div>' +
          '<div><div class="q-bname">' + esc(b.name || "MAXX Events & Planners") + "</div>" +
          (b.tagline ? '<div class="q-tag">' + esc(b.tagline) + "</div>" : "") + "</div></div>" +
        '<div class="q-title"><div class="q-tlabel">Quotation</div>' +
          '<div class="q-meta"><span>No. <strong>' + esc(qno) + "</strong></span>" +
          "<span>Date: " + esc(niceDate(quoteDate)) + "</span>" +
          "<span>Valid till: " + esc(niceDate(validTill)) + "</span></div></div>" +
      "</header>" +
      '<div class="q-contact">' + contact.join("") + "</div>" +
      '<section class="q-client">' +
        '<div class="q-box"><div class="q-lbl">Prepared for</div><div class="q-cname">' + esc(lead.name || "") + "</div>" +
          (lead.person_name ? '<div class="q-cl">Celebrating: ' + esc(lead.person_name) + "</div>" : "") + "</div>" +
        '<div class="q-box"><div class="q-lbl">Event</div><div class="q-cname">' + esc(prettyEvent(lead.event_type)) + "</div>" +
          '<div class="q-cl">🗓️ ' + esc(eventWhen(lead)) + "</div>" +
          ((lead.venue_note || lead.location) ? '<div class="q-cl">📍 ' + esc([lead.venue_note, lead.location].filter(Boolean).join(", ")) + "</div>" : "") +
          (schedule.length ? '<ul class="q-sched">' + schedule.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" : "") +
        "</div>" +
      "</section>" +
      '<table class="q-table"><thead><tr><th>Item</th><th class="q-qty">Qty</th>' +
        (showPrices ? '<th class="q-rate">Rate</th><th class="q-amt">Amount</th>' : "") + "</tr></thead>" +
        "<tbody>" + (rows || '<tr><td colspan="4" class="q-empty">No items yet.</td></tr>') + "</tbody></table>" +
      '<div class="q-bottom"><div class="q-notes">' +
        (o.notes ? '<div class="q-block"><div class="q-lbl">Notes</div><p>' + esc(o.notes).replace(/\n/g, "<br>") + "</p></div>" : "") +
        (terms.length ? '<div class="q-block"><div class="q-lbl">Terms</div><ol>' + terms.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol></div>" : "") +
        (pay.length ? '<div class="q-block q-pay"><div class="q-lbl">Payment details</div>' + pay.join("") + "</div>" : "") +
      "</div>" + sum + "</div>" +
      '<footer class="q-foot"><div class="q-sign"><div class="q-sline"></div><div>For ' + esc(b.name || "MAXX Events & Planners") + "</div></div>" +
        '<div class="q-thanks">Thank you for choosing us to plan your celebration.</div></footer>' +
    "</div>";
  }

  /* All template styles, scoped to .q-doc. Injected once per page. */
  var CSS = [
    ".q-doc{--ink:#1F1B16;--muted:#6B5A55;--line:#E6DCCB;--accent:#5B1020;--gold:#B08D57;--paper:#fff;--band:#FBF5EA;",
    "position:relative;max-width:820px;margin:0 auto;background:var(--paper);color:var(--ink);font-family:'Inter','Mukta Malar',system-ui,sans-serif;",
    "font-size:13.5px;line-height:1.5;font-variant-numeric:lining-nums;padding:40px 44px;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}",
    ".q-doc *{box-sizing:border-box}",
    ".q-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;flex-wrap:wrap}",
    ".q-brand{display:flex;gap:14px;align-items:center}",
    ".q-logo{width:62px;height:62px;display:flex;align-items:center;justify-content:center;background:#0B0B0B;border:2px solid #C9A84C;font:700 16px/1 'Marcellus',serif;letter-spacing:0;flex:0 0 auto}",
    ".q-logo span{color:#fff}.q-logo b{color:#C9A84C;font-weight:700}",
    ".q-bname{font:400 22px/1.2 'Marcellus',serif;color:var(--accent)}",
    ".q-tag{color:var(--muted);font-size:12.5px;margin-top:2px}",
    ".q-title{text-align:right}",
    ".q-tlabel{font:400 30px/1 'Marcellus',serif;letter-spacing:3px;text-transform:uppercase;color:var(--accent)}",
    ".q-meta{display:flex;flex-direction:column;gap:2px;margin-top:8px;color:var(--muted);font-size:12.5px}",
    ".q-contact{display:flex;flex-wrap:wrap;gap:6px 16px;margin:18px 0 0;padding:10px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);font-size:12.5px;color:var(--muted)}",
    ".q-client{display:grid;grid-template-columns:1fr 1.3fr;gap:14px;margin:20px 0}",
    ".q-box{background:var(--band);border-radius:10px;padding:14px 16px}",
    ".q-lbl{font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:var(--gold);font-weight:700;margin-bottom:4px}",
    ".q-cname{font:400 19px/1.25 'Marcellus',serif}",
    ".q-cl{color:var(--muted);font-size:13px;margin-top:3px}",
    ".q-sched{margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:12.5px}",
    ".q-table{width:100%;border-collapse:collapse;margin-top:6px}",
    ".q-table th{text-align:left;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);padding:10px 8px;border-bottom:2px solid var(--accent)}",
    ".q-table td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top}",
    ".q-qty,.q-rate,.q-amt{text-align:right;white-space:nowrap}",
    ".q-table th.q-qty,.q-table th.q-rate,.q-table th.q-amt{text-align:right}",
    ".q-unit{color:var(--muted);font-size:11.5px}",
    ".q-amt{font-weight:600}",
    ".q-cat td{padding:16px 8px 6px;border-bottom:none;font:400 15px 'Marcellus',serif;color:var(--accent)}",
    ".q-iname{font-weight:600}",
    ".q-idesc{color:var(--muted);font-size:12px;margin-top:2px}",
    ".q-sub td{font-size:12.5px;color:var(--muted);text-align:right}",
    ".q-empty{color:var(--muted);text-align:center;padding:24px}",
    ".q-bottom{display:grid;grid-template-columns:1.25fr 1fr;gap:24px;margin-top:22px;align-items:start}",
    ".q-block{margin-bottom:14px}.q-block p{margin:0}",
    ".q-block ol{margin:0;padding-left:18px;color:var(--muted);font-size:12.5px}",
    ".q-pay{font-size:12.5px}",
    ".q-sum{width:100%;border-collapse:collapse}",
    ".q-sum td{padding:7px 4px;border-bottom:1px solid var(--line)}",
    ".q-sum td:last-child{text-align:right;font-weight:600;white-space:nowrap}",
    ".q-disc td{color:#1E7D46}",
    ".q-total td{font:400 22px 'Marcellus',serif;color:#fff;background:var(--accent);padding:12px 10px;border:none}",
    ".q-total td:last-child{font-weight:400}",
    ".q-adv td{font-size:12.5px;color:var(--muted)}",
    ".q-foot{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;margin-top:34px;flex-wrap:wrap}",
    ".q-sign{font-size:12.5px;color:var(--muted);min-width:200px}",
    ".q-sline{border-top:1px solid var(--ink);width:200px;margin-bottom:6px;margin-top:40px}",
    ".q-thanks{font:italic 400 15px 'Cormorant Garamond',Georgia,serif;color:var(--accent)}",
    /* Royal */
    ".q-royal{--accent:#5B1020;--gold:#A8812F;--band:#FBF5EA;--line:#EADFCB;border-top:10px solid #5B1020;box-shadow:inset 0 0 0 1px #E6D3A6}",
    ".q-royal::after{content:'';position:absolute;inset:14px;border:1px solid #D8BF84;pointer-events:none;border-radius:2px}",
    ".q-royal .q-tlabel{color:#A8812F}",
    ".q-royal .q-total td{background:linear-gradient(90deg,#5B1020,#7A1C2F)}",
    /* Ivory */
    ".q-ivory{--accent:#1F1B16;--gold:#B08D57;--band:#F7F3EA;--line:#ECE5D8;--paper:#FFFDF8;font-family:'Inter','Mukta Malar',system-ui,sans-serif}",
    ".q-ivory .q-bname,.q-ivory .q-cname,.q-ivory .q-cat td{font-family:'Cormorant Garamond',Georgia,serif;font-weight:600}",
    ".q-ivory .q-tlabel{font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;letter-spacing:6px;color:#B08D57}",
    ".q-ivory .q-table th{border-bottom:1px solid #1F1B16}",
    ".q-ivory .q-box{background:transparent;border:1px solid var(--line)}",
    ".q-ivory .q-total td{background:transparent;color:#1F1B16;border-top:2px solid #1F1B16;border-bottom:2px solid #1F1B16;font-family:'Cormorant Garamond',Georgia,serif;font-weight:600;font-size:24px}",
    /* Temple */
    ".q-temple{--accent:#8B1E1E;--gold:#C77A0A;--band:#FFF4DC;--line:#F0DDB4;--paper:#FFFBF2;border:3px double #C77A0A;padding-top:58px}",
    ".q-temple .q-kolam{position:absolute;left:0;right:0;top:0;height:30px;background:",
    "radial-gradient(circle at 15px 15px,#E8A317 3px,transparent 4px) 0 0/30px 30px,",
    "linear-gradient(45deg,transparent 45%,#8B1E1E 46%,#8B1E1E 54%,transparent 55%) 0 0/30px 30px,",
    "linear-gradient(-45deg,transparent 45%,#8B1E1E 46%,#8B1E1E 54%,transparent 55%) 0 0/30px 30px,#FFE7B0;border-bottom:2px solid #C77A0A}",
    ".q-temple .q-tlabel{color:#8B1E1E}",
    ".q-temple .q-table th{background:#8B1E1E;color:#FFE7B0;border-bottom:none}",
    ".q-temple .q-cat td{color:#C77A0A}",
    ".q-temple .q-total td{background:#8B1E1E;color:#FFE7B0}",
    ".q-temple .q-logo{border-color:#E8A317}",
    /* Noir */
    ".q-noir{--accent:#D4AF37;--gold:#D4AF37;--ink:#F5F1E8;--muted:#B9B2A3;--line:#2B2A2E;--paper:#0E0E10;--band:#17171A}",
    ".q-noir .q-bname,.q-noir .q-tlabel,.q-noir .q-cat td{color:#D4AF37}",
    ".q-noir .q-table th{border-bottom:1px solid #D4AF37}",
    ".q-noir .q-total td{background:#D4AF37;color:#0E0E10}",
    ".q-noir .q-sline{border-color:#F5F1E8}",
    ".q-noir .q-disc td{color:#7FD6A0}",
    /* Classic */
    ".q-classic{--accent:#1F3A5F;--gold:#1F3A5F;--band:#E8EEF6;--line:#DCE3EC;font-family:'Inter',system-ui,sans-serif}",
    ".q-classic .q-bname,.q-classic .q-tlabel,.q-classic .q-cname,.q-classic .q-cat td,.q-classic .q-total td,.q-classic .q-thanks{font-family:'Inter',system-ui,sans-serif;font-weight:700}",
    ".q-classic .q-tlabel{font-size:26px;letter-spacing:2px}",
    ".q-classic .q-cat td{font-size:13px;background:#E8EEF6;padding:7px 8px}",
    ".q-classic .q-table th{background:#1F3A5F;color:#fff;border:none}",
    ".q-classic .q-thanks{font-style:normal;font-weight:500;font-size:13px}",
    /* phones */
    "@media (max-width:640px){.q-doc{padding:26px 16px;font-size:13px}.q-head{flex-direction:column}.q-title{text-align:left}",
    ".q-client,.q-bottom{grid-template-columns:1fr}.q-rate{display:none}.q-table td,.q-table th{padding:8px 5px}",
    ".q-royal::after{inset:6px}.q-temple{padding-top:46px}}",
    "@media print{.q-doc{max-width:none;padding:28px 30px;box-shadow:none}.q-line,.q-cat{break-inside:avoid}.q-bottom,.q-foot{break-inside:avoid}}",
  ].join("");

  function injectCss() {
    if (document.getElementById("maxx-quote-css")) return;
    var st = document.createElement("style");
    st.id = "maxx-quote-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  window.MaxxQuote = {
    TEMPLATES: TEMPLATES,
    GST_RATE: GST_RATE,
    esc: esc,
    inr: inr,
    num: num,
    uid: uid,
    niceDate: niceDate,
    leadContext: leadContext,
    hallTier: hallTier,
    qtyFor: qtyFor,
    lineFrom: lineFrom,
    buildDraft: buildDraft,
    defaultOptions: defaultOptions,
    totals: totals,
    groupLines: groupLines,
    render: render,
    injectCss: injectCss,
  };
})();
