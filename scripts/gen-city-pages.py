#!/usr/bin/env python3
"""Generate the city landing pages (city/<slug>.html) and, when SITE_URL is set,
sitemap.xml + robots.txt with absolute links.

    python3 scripts/gen-city-pages.py                       # pages only
    SITE_URL=https://www.example.in python3 scripts/gen-city-pages.py   # pages + sitemap

Edit CITIES below to change the text. Only real, past work goes in "work".
"""
import html
import os
import pathlib
from datetime import date

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "city"
SITE_URL = os.environ.get("SITE_URL", "").rstrip("/")
WA = "918778667396"

CITIES = [
    dict(slug="madurai", name="Madurai", ta="மதுரை", note="Our home base",
         work=("1st Birthday · Madurai", "portfolio-1"),
         intro="MAXX is based in Madurai, so our team, vendors and decor stock are close by. "
               "Weddings, receptions, birthdays, baby showers and corporate events across Madurai and nearby towns."),
    dict(slug="tirunelveli", name="Tirunelveli", ta="திருநெல்வேலி", note="Regular service area",
         work=("Baby Shower · Tirunelveli", "portfolio-2"),
         intro="Baby showers, weddings and family functions in Tirunelveli, planned end to end with an AI preview of your decoration first."),
    dict(slug="coimbatore", name="Coimbatore", ta="கோயம்புத்தூர்", note="We travel with our team",
         work=("Luxury Wedding · Coimbatore", "portfolio-3"),
         intro="Wedding and reception planning in Coimbatore: decoration, photography, entries and vendor coordination by one team."),
    dict(slug="thoothukudi", name="Thoothukudi", ta="தூத்துக்குடி", note="Regular service area",
         work=("Elegant Reception · Thoothukudi", "portfolio-4"),
         intro="Receptions, weddings and celebrations in Thoothukudi with stage decoration, grand entries and a 24-hour highlight reel."),
    dict(slug="dindigul", name="Dindigul", ta="திண்டுக்கல்", note="Close to Madurai",
         work=("Nichayathartham · Dindigul", "portfolio-5"),
         intro="Engagements (nichayathartham), weddings and family functions in Dindigul, just an hour from our Madurai base."),
    dict(slug="nagercoil", name="Nagercoil", ta="நாகர்கோவில்", note="Regular service area",
         work=("Tamil Wedding · Nagercoil", "portfolio-6"),
         intro="Traditional Tamil and Christian weddings in Nagercoil and Kanyakumari district, planned A to Z."),
]

PACKAGES = [
    ("Silver", "₹1,49,000+", "Stage and entrance decor, photo + video, album, 24-hour reel, makeup, on-site coordinator"),
    ("Gold", "₹2,49,000+", "Full venue decor, pyro + fog entry, candid photography, pre-wedding shoot, DJ or Nadaswaram"),
    ("Diamond", "₹4,79,000+", "Multi-day management, luxury entry, LED lighting, flower wall, 360° booth, full team"),
    ("Birthday", "₹30,000+", "Themed stage, balloon arch, cake table, 4 hours photography, 24-hour reel"),
    ("Baby Shower", "₹25,000+", "Oonjal and floral arch, brass vessels, kolam, candid photography, 24-hour reel"),
]


def esc(s):
    return html.escape(s, quote=True)


def page(c):
    name, ta = c["name"], c["ta"]
    title = f"Event Planner in {name} — Weddings, Birthdays, Baby Showers | MAXX Events"
    desc = (f"MAXX Events & Planners in {name}: see an AI preview of your decoration before the event, "
            f"then we execute it. Weddings, receptions, engagements, birthdays, baby showers. 24-hour highlight reel.")
    wa_text = f"Hi MAXX Events, I want to plan an event in {name}"
    wa = f"https://wa.me/{WA}?text={esc(wa_text.replace(' ', '%20'))}"
    work_name, img = c["work"]
    canonical = f'<link rel="canonical" href="{SITE_URL}/city/{c["slug"]}.html">\n' if SITE_URL else ""
    pk = "\n".join(
        f'<div class="pk"><h3>{esc(n)}</h3><div class="price">{esc(p)}</div><p>{esc(d)}</p></div>'
        for n, p, d in PACKAGES)
    others = " · ".join(
        f'<a href="{o["slug"]}.html">{esc(o["name"])}</a>' for o in CITIES if o["slug"] != c["slug"])
    ld = ('{"@context":"https://schema.org","@type":"LocalBusiness","name":"MAXX Events & Planners",'
          f'"telephone":"+91-87786-67396","areaServed":"{esc(name)}",'
          '"address":{"@type":"PostalAddress","addressLocality":"Madurai","addressRegion":"Tamil Nadu","addressCountry":"IN"},'
          '"sameAs":["https://www.instagram.com/maxxeventsplanners"]}')
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#0A0A0A">
<link rel="manifest" href="../manifest.webmanifest">
<link rel="icon" type="image/png" sizes="48x48" href="../icons/favicon-48.png">
<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
{canonical}<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:image" content="{(SITE_URL + "/images/" + img + ".jpg") if SITE_URL else "../images/" + img + ".jpg"}">
<script type="application/ld+json">{ld}</script>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Outfit:wght@300;400;500;600&family=Noto+Sans+Tamil:wght@500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../css/city.css">
</head>
<body>
<header class="top"><a class="brand" href="../index.html">MA<span>XX</span></a><a class="btn-gold sm" href="../booking_form/">Book Now</a></header>
<main>
  <section class="hero" style="background-image:linear-gradient(180deg,rgba(10,10,10,.55),rgba(10,10,10,.92)),url('../images/{img}.webp')">
    <p class="eyebrow">{esc(c["note"])}</p>
    <h1>Event Planner in {esc(name)}</h1>
    <p class="ta" lang="ta">{esc(ta)}-ல உங்க விழாவை நாங்க A to Z பாத்துக்கறோம்</p>
    <p class="lead">{esc(c["intro"])}</p>
    <div class="ctas"><a class="btn-gold" href="../booking_form/">Get a free quote</a><a class="btn-wa" href="{wa}" target="_blank" rel="noopener">WhatsApp us</a></div>
  </section>

  <section class="sec">
    <h2>How it works in {esc(name)}</h2>
    <ol class="steps">
      <li><b>Call or WhatsApp.</b> Tell us the date, venue and budget. First consultation is free.</li>
      <li><b>See it first.</b> We send an AI preview of your exact decoration to WhatsApp before the event. You approve every detail.</li>
      <li><b>We execute.</b> Decor, photography, entries, vendors and on-site coordination by one team.</li>
      <li><b>Reel next morning.</b> Your highlight reel arrives on WhatsApp within 24 hours.</li>
    </ol>
  </section>

  <section class="sec">
    <h2>Our work in {esc(name)}</h2>
    <figure class="work"><picture><source srcset="../images/{img}.webp" type="image/webp"><img src="../images/{img}.jpg" alt="{esc(work_name)}" loading="lazy" width="1200" height="675"></picture>
      <figcaption>{esc(work_name)}</figcaption></figure>
    <p class="more"><a href="https://www.instagram.com/maxxeventsplanners" target="_blank" rel="noopener">See more on Instagram →</a></p>
  </section>

  <section class="sec">
    <h2>Packages</h2>
    <p class="small">Starting prices. Final quote depends on guest count, days, location and add-ons. Itemised quotation, no hidden charges.</p>
    <div class="pks">{pk}</div>
  </section>

  <section class="sec faq">
    <h2>Questions from {esc(name)} families</h2>
    <details><summary>Are there any hidden charges?</summary><p>No. Every quotation is itemised, nothing is added on the event day, and the price you approve in writing is the price you pay. GST invoice for all bookings.</p></details>
    <details><summary>How far in advance should we book?</summary><p>Weddings: at least 2 months ahead. Birthdays and smaller events: 2 to 4 weeks. In peak season (November to February, May to June) book as early as you can.</p></details>
    <details><summary>What advance confirms the booking?</summary><p>40% of the package fee confirms your date; the remaining 60% is due on or before the event day. GPay, PhonePe, bank transfer or cash.</p></details>
    <details><summary>Can family abroad be part of it?</summary><p>Yes. NRI families approve everything remotely, and we can live stream the event for relatives outside India.</p></details>
  </section>

  <section class="sec cta-end">
    <h2>Planning an event in {esc(name)}?</h2>
    <div class="ctas"><a class="btn-gold" href="../booking_form/">Book a free consultation</a><a class="btn-wa" href="{wa}" target="_blank" rel="noopener">WhatsApp +91 87786 67396</a></div>
    <p class="small">Also serving: {others}</p>
  </section>
</main>
<footer class="foot">© MAXX Events &amp; Planners · Madurai · <a href="../index.html">Home</a></footer>
<div class="mbar"><a class="m-call" href="tel:+{WA}">📞 Call</a><a class="m-wa" href="{wa}" target="_blank" rel="noopener">WhatsApp</a><a class="m-book" href="../booking_form/">Book Now</a></div>
<script src="../js/attribution.js"></script>
<script>
if ('serviceWorker' in navigator) {{
  window.addEventListener('load', function () {{ navigator.serviceWorker.register('../sw.js').catch(function () {{}}); }});
}}
</script>
</body>
</html>
"""


def main():
    OUT.mkdir(exist_ok=True)
    for c in CITIES:
        (OUT / f"{c['slug']}.html").write_text(page(c), encoding="utf-8")
    print(f"wrote {len(CITIES)} city pages")
    if SITE_URL:
        urls = ["/", "/booking_form/"] + [f"/city/{c['slug']}.html" for c in CITIES]
        today = date.today().isoformat()
        body = "\n".join(f"  <url><loc>{SITE_URL}{u}</loc><lastmod>{today}</lastmod></url>" for u in urls)
        (ROOT / "sitemap.xml").write_text(
            f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}\n</urlset>\n',
            encoding="utf-8")
        robots = ROOT / "robots.txt"
        text = robots.read_text(encoding="utf-8")
        text = "\n".join(l for l in text.splitlines() if not l.lower().startswith("sitemap:"))
        robots.write_text(text.rstrip() + f"\nSitemap: {SITE_URL}/sitemap.xml\n", encoding="utf-8")
        print("wrote sitemap.xml and robots.txt")


if __name__ == "__main__":
    main()
