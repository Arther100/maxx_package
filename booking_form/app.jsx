/* Source for app.js. Edit this file, then run: npm run build:form */
const { useState, useRef, useEffect } = React;

const GOLD = "#E0BE7A"; // light temple gold: used on maroon
const NAVY = "#5B1020";
const NAVY2 = "#3E0A15";
const WA_NUMBER = "918778667396";
const SHEETS_URL = "https://script.google.com/macros/s/AKfycbxRPtvhaNhVA3w24b3lu2cf4dVxij_GxPCByX737xrulo1xyec2x9ntyRiZjSLMHcy4/exec";
const VEG_MENUS = window.VEG_MENUS || {};
const MENU_CATEGORIES = window.MENU_CATEGORIES || [];

const emptyVegMenus = () => ({ breakfast: [], lunch: [], dinner: [], nonveg: [], nonveg_extras: [] });
// Non-veg menus and extra items. No prices here: the client never sees rates.
const SWEET = "Sweet (Bread Halwa / Muthanjan or Kesari)";
const BIRYANI_SIDES = [SWEET, "Onion Raitha", "Brinjal Gravy", "Banana leaf (ilai)", "Water bottle"];
const NONVEG_MENUS = [
  { name: "Chicken Biryani Menu", items: ["Chicken Biryani", "Chicken 65", ...BIRYANI_SIDES] },
  { name: "Mutton Biryani Menu", items: ["Mutton Biryani", "Chicken 65", ...BIRYANI_SIDES] },
];
const VEG_BIRYANI_MENU = { name: "Veg Biryani Menu", items: ["Veg Biryani", "Gobi 65", ...BIRYANI_SIDES] };
const NONVEG_EXTRAS = [
  "Chicken 65", "Chicken Lollipop", "Pepper Chicken Fry", "Chicken Chettinad Gravy", "Chicken Salna",
  "Mutton Chukka", "Mutton Kuzhambu", "Mutton Kola Urundai", "Fish Fry", "Fish Curry", "Prawn Masala",
  "Nethili Fry", "Egg Masala", "Boiled Egg", "Bun Parotta", "Kothu Parotta",
];
// Veg Biryani Menu is offered with the lunch and dinner veg menus.
function vegMenusFor(tab) {
  const list = (window.VEG_MENUS || VEG_MENUS)[tab] || [];
  return tab === "lunch" || tab === "dinner" ? [VEG_BIRYANI_MENU, ...list] : list;
}
// Guests per meal, because breakfast, lunch and dinner often have different counts.
const MEALS = [["breakfast", "Breakfast", "🌅"], ["lunch", "Lunch", "☀️"], ["dinner", "Dinner", "🌙"]];
const emptyMealCounts = () => ({ breakfast: { veg: "", nonveg: "" }, lunch: { veg: "", nonveg: "" }, dinner: { veg: "", nonveg: "" } });
// Short summary kept in the old veg_count / non_veg_count fields, e.g. "B400 L200 D800".
function mealSummary(mc, kind) {
  return MEALS.filter(([id]) => parseInt((mc[id] || {})[kind], 10) > 0)
    .map(([id, label]) => label[0] + parseInt(mc[id][kind], 10)).join(" ");
}
function mealCountsForSave(mc) {
  const out = {};
  MEALS.forEach(([id]) => {
    const v = parseInt((mc[id] || {}).veg, 10) || 0, nv = parseInt((mc[id] || {}).nonveg, 10) || 0;
    if (v || nv) out[id] = { veg: v, nonveg: nv };
  });
  return out;
}

function totalVegMenusSelected(vegMenus) {
  return MENU_CATEGORIES.reduce((n, cat) => n + ((vegMenus || {})[cat.id] || []).length, 0);
}

function formatVegMenusText(vegMenus) {
  const vm = vegMenus || {};
  const out = MENU_CATEGORIES.map(cat => {
    const sel = vm[cat.id] || [];
    if (!sel.length) return null;
    return `${cat.icon} ${cat.label}: ${sel.join(", ")}`;
  });
  if ((vm.nonveg || []).length) out.push(`🍗 Non-veg menu: ${vm.nonveg.join(", ")}`);
  if ((vm.nonveg_extras || []).length) out.push(`🍗 Extra non-veg items: ${vm.nonveg_extras.join(", ")}`);
  return out.filter(Boolean).join(" | ");
}

function hasVegCatering(form) {
  return !!form.vegCount;
}

function hasNonVegCatering(form) {
  return !!form.nonVegCount;
}


// WhatsApp quote message: short lines, bold headings, no column padding (it never lines up on phones).
const GIFT_CAT = "🎁 Gifts & Thambulam";
const INVITE_CAT = "💌 Invitations";
const PRINTED_INVITE = "Printed Invitation Card";
function niceDate(ymd, withDay) {
  if (!ymd) return "";
  const d = new Date(ymd + "T00:00:00");
  return d.toLocaleDateString("en-IN", withDay ? { weekday:"short", day:"numeric", month:"short", year:"numeric" } : { day:"numeric", month:"short", year:"numeric" });
}
function buildQuoteMessage({ form, code, editing, food, eventLabel, venueLabel, budget, totalSelected }) {
  const L = [];
  const sec = (title) => { L.push(""); L.push(`*${title}*`); };
  L.push("*MAXX Events & Planners*");
  L.push(editing ? "🔄 Updated quote request" : "✨ New quote request");
  L.push(`Ref: *${code}*`);

  sec("👤 Client");
  L.push(form.name);
  L.push(`📱 ${form.phone}`);
  if (form.personName) L.push(`🎉 For: ${form.personName}`);

  sec("📅 Event");
  L.push(eventLabel);
  if (form.multiDay && form.endDate) {
    const days = Math.round((new Date(form.endDate) - new Date(form.date)) / 864e5) + 1;
    L.push(`🗓️ ${niceDate(form.date)} – ${niceDate(form.endDate)} (${days} days)`);
    form.schedule.split("\n").map(x => x.trim()).filter(Boolean).forEach(x => L.push(`   • ${x}`));
  } else {
    L.push(`🗓️ ${niceDate(form.date, true)}`);
  }
  L.push(`📍 ${form.location}`);
  L.push([venueLabel, form.venueNote].filter(Boolean).join(" · "));
  L.push(`💰 ${budget}`);

  sec("🍽️ Food");
  if (food === "none" || !food) L.push("Not needed");
  else {
    L.push(food === "both" ? "Veg & Non-veg" : food === "veg" ? "Veg" : "Non-veg");
    MEALS.forEach(([id, label, icon]) => {
      const c = (form.mealCounts || {})[id] || {};
      const v = parseInt(c.veg, 10) || 0, nv = parseInt(c.nonveg, 10) || 0;
      if (v || nv) L.push(`${icon} ${label}: ` + [v ? `Veg ${v}` : "", nv ? `Non-veg ${nv}` : ""].filter(Boolean).join(" · "));
    });
    MENU_CATEGORIES.forEach(cat => {
      const sel = (form.vegMenus || {})[cat.id] || [];
      if (sel.length) L.push(`   Veg menu (${cat.label}): ${sel.join(", ")}`);
    });
    if (food === "nonveg" || food === "both") {
      const nm = (form.vegMenus || {}).nonveg || [], nx = (form.vegMenus || {}).nonveg_extras || [];
      L.push(nm.length ? `   Non-veg menu: ${nm.join(", ")}` : "   Non-veg menu: to discuss");
      if (nx.length) L.push(`   Extra non-veg items: ${nx.join(", ")}`);
    }
  }

  const gifts = parseInt(form.giftCount, 10) || 0, invites = parseInt(form.inviteCount, 10) || 0;
  if (gifts || invites) {
    sec("🔢 Quantities");
    if (gifts) L.push(`🎁 Return gifts / thambulam: ${gifts}`);
    if (invites) L.push(`💌 Printed invitations: ${invites}`);
  }

  sec(`✅ Services (${totalSelected})`);
  const cats = Object.entries(form.selected || {}).filter(([, items]) => items.length);
  if (!cats.length) L.push("To be suggested");
  cats.forEach(([cat, items]) => L.push(`${cat}: ${items.join(", ")}`));

  if (form.notes && form.notes.trim()) { sec("📝 Notes"); L.push(form.notes.trim()); }

  L.push("");
  L.push("_Sent from maxxeventsplanners.in_");
  return L.join("\n");
}

const EVENT_TYPES = [
  { id: "puberty", label: "🌸 Puberty Ceremony", sub: "Manjal Neerattu Vizha" },
  { id: "wedding", label: "💍 Wedding / Reception", sub: "Full wedding or reception" },
  { id: "engagement", label: "💑 Engagement", sub: "Ring ceremony & celebration" },
  { id: "haldi", label: "🌿 Haldi & Mehndi", sub: "Pre-wedding Haldi / Mehndi function" },
  { id: "birthday", label: "🎂 Birthday", sub: "Kids or adult birthday party" },
  { id: "other", label: "🎊 Other Event", sub: "Corporate, naming ceremony, etc." },
];

const BUDGET_RANGES = [
  "₹1,00,000 – ₹2,00,000",
  "₹2,00,000 – ₹3,00,000",
  "₹3,00,000 – ₹4,00,000",
  "₹4,00,000 – ₹5,00,000",
  "₹5,00,000 – ₹6,00,000",
  "₹6,00,000 – ₹7,00,000",
  "₹7,00,000 – ₹8,00,000",
  "₹8,00,000 – ₹9,00,000",
  "₹9,00,000 – ₹10,00,000",
  "₹10,00,000 – ₹11,00,000",
  "₹11,00,000 – ₹12,00,000",
  "₹12,00,000 – ₹13,00,000",
  "₹13,00,000 – ₹14,00,000",
  "₹14,00,000 – ₹15,00,000",
  "₹15,00,000+",
];

const HALDI_BUDGET_RANGES = [
  "₹50,000 – ₹1,50,000",
  "₹1,50,000 – ₹2,50,000",
  "₹2,50,000 – ₹3,50,000",
  "₹3,50,000 – ₹4,50,000",
  "₹4,50,000 – ₹5,50,000",
  "₹5,50,000 – ₹6,50,000",
  "₹6,50,000 – ₹7,50,000",
  "₹7,50,000 – ₹8,50,000",
  "₹8,50,000 – ₹9,50,000",
  "₹9,50,000 – ₹10,50,000",
  "₹10,50,000 – ₹11,50,000",
  "₹11,50,000 – ₹12,50,000",
  "₹12,50,000 – ₹13,50,000",
  "₹13,50,000 – ₹14,50,000",
  "₹14,50,000 – ₹15,00,000",
  "₹15,00,000+",
];

const VENUE_TYPES = [
  { id: "hall", label: "🏛️ Marriage Hall", sub: "AC / Non-AC hall" },
  { id: "mandapam", label: "🛕 Kalyana Mandapam", sub: "Traditional mandapam" },
  { id: "outdoor", label: "🌳 Outdoor / Open Space", sub: "Garden, terrace, ground" },
  { id: "hotel", label: "🏨 Hotel / Banquet", sub: "Hotel banquet hall" },
  { id: "own", label: "🏠 Own Venue / Home", sub: "Client's own property" },
  { id: "tbd", label: "❓ Not Decided Yet", sub: "Need venue suggestion" },
];

const FOOD_COUNTS = [
  "Below 50","50 – 100","100 – 150","150 – 200",
  "200 – 250","250 – 300","300 – 400","400 – 500",
  "500 – 600","600 – 700","700 – 800","800 – 900",
  "900 – 1000","1000 – 1200","1200 – 1500","1500 – 2000","2000+"
];

const ALL_SERVICES = {
  "🎀 Decoration": [
    { item: "Stage / Mandap Decoration",     tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Floral Decoration",              tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Backdrop Decoration",            tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Balloon Decoration",             tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Walkway / Flower Panthal",       tags: ["puberty","wedding","engagement","other"] },
    { item: "Welcome Board / Name Board",     tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Plate & Table Decoration",       tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Tent / Shamiana Setup",          tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Car Decoration",                 tags: ["wedding","engagement","other"] },
    { item: "Flower Car / Chariot Entry",     tags: ["wedding","other"] },
    { item: "Haldi Stage Setup",              tags: ["haldi","wedding","puberty"] },
    { item: "Mehndi Seating Decoration",      tags: ["haldi","wedding"] },
  ],
  "💐 Garland & Floral": [
    { item: "Bride / Groom Garland (Malai) Set", tags: ["wedding","engagement","other"] },
    { item: "Floral Jewellery for Bride / Girl",  tags: ["puberty","wedding","engagement","other"] },
    { item: "Flower Crown",                        tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Garland for Family (Parents Set)",    tags: ["puberty","wedding","engagement","other"] },
    { item: "Flower Petal Shower Setup",           tags: ["puberty","wedding","engagement","other"] },
    { item: "Fresh Flower Basket",                 tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Banana Stem & Traditional Decor",     tags: ["puberty","wedding","haldi","other"] },
  ],
  "📸 Photography & Video": [
    { item: "Traditional Photography",             tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Traditional Videography",             tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Candid Photography",                  tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Drone Photography / Videography",     tags: ["wedding","engagement","birthday","other"] },
    { item: "Pre-Event / Pre-Wedding Shoot",       tags: ["wedding","engagement","other"] },
    { item: "Photo Album (Flush Mount)",           tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Edited Highlight Video (Cinematic)",  tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Reels / Social Media Edit",           tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Complimentary Photo Frame",           tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Slideshow & Projection Screen",       tags: ["wedding","engagement","birthday","other"] },
  ],
  "🍽️ Catering & Food": [
    { item: "Welcome Drink",                       tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Non-Veg Catering",                    tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Veg Catering",                        tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Outdoor / Tent Catering",             tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Buffet Setup & Service Staff",        tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Waiters / Service Boys",              tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Water Bottle & Refreshments",         tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
  ],
  "🍿 Live Stalls": [
    { item: "Popcorn Stall",                       tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Spring Potato Stall",                 tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Kulfi Stall",                         tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Ice Cream / Dessert Stall",           tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Juice / Mocktail Counter",            tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Chaat / Pani Puri Stall",             tags: ["wedding","engagement","haldi","birthday","other"] },
    { item: "Cotton Candy Stall",                  tags: ["birthday","other"] },
    { item: "Live Cooking Counter",                tags: ["wedding","engagement","other"] },
  ],
  "🎉 Entertainment & Games": [
    { item: "360° Video Booth",                    tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Live Photo Booth",                    tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Balloon Shooting Game",               tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "VR Games",                            tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Bouncy Castle / Kids Play Area",      tags: ["birthday","other"] },
    { item: "Caricature Artist",                   tags: ["wedding","engagement","birthday","other"] },
    { item: "Temporary Tattoo Artist",             tags: ["wedding","engagement","birthday","other"] },
    { item: "Face Painting",                       tags: ["birthday","other"] },
    { item: "Magic Show",                          tags: ["birthday","other"] },
    { item: "Anchor / Emcee",                      tags: ["puberty","wedding","engagement","birthday","other"] },
  ],
  "💄 Makeup & Styling": [
    { item: "Bridal / Event Makeup",               tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Hair Styling",                        tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Saree Draping",                       tags: ["puberty","wedding","engagement","haldi","other"] },
    { item: "Grooming for Groom",                  tags: ["wedding","engagement","other"] },
    { item: "Mehendi Artist",                      tags: ["haldi","wedding","engagement","other"] },
    { item: "Haldi Application Setup",             tags: ["haldi","wedding","puberty"] },
  ],
  "🎁 Gifts & Thambulam": [
    { item: "Thambulam – Coconut & Betel Leaf",   tags: ["puberty","wedding","engagement","other"] },
    { item: "Thambulam – Full Traditional Set",   tags: ["puberty","wedding","other"] },
    { item: "Return Gift Bags",                    tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Small Gift Packing",                  tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Haldi / Turmeric Gift Packing",       tags: ["haldi","wedding","puberty"] },
    { item: "Guest Book / Memory Book",            tags: ["wedding","engagement","birthday","other"] },
  ],
  "💡 Lighting & Effects": [
    { item: "Extra Hall Lighting (LED / Truss)",   tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Stage Lighting",                      tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "LED Dance Floor",                     tags: ["wedding","engagement","birthday","other"] },
    { item: "Smoke Machine / Fog Effect",          tags: ["wedding","engagement","birthday","other"] },
    { item: "Fireworks / Sparklers",               tags: ["wedding","engagement","birthday","other"] },
    { item: "Cold Pyro / Stage Fire Effect",       tags: ["wedding","engagement","other"] },
    { item: "Confetti Cannon",                     tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Butterfly Release",                   tags: ["puberty","wedding","engagement","other"] },
  ],
  "🎵 Music & Sound": [
    { item: "DJ & Sound System",                   tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Live Band / Music",                   tags: ["wedding","engagement","birthday","other"] },
    { item: "Sound System Only",                   tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Nadaswaram / Traditional Music",      tags: ["puberty","wedding","haldi","other"] },
  ],
  "📋 Planning & Support": [
    { item: "On-site Event Coordinator",           tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Seating Arrangement",                 tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Security Staff",                      tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Parking Management",                  tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Generator Backup",                    tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Projector & Screen Setup",            tags: ["wedding","engagement","birthday","other"] },
  ],
  "💌 Invitations": [
    { item: "Digital Invitation Card",             tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Printed Invitation Card",             tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
  ],
  "🚗 Transportation": [
    { item: "Guest Pickup & Drop",                 tags: ["puberty","wedding","engagement","haldi","birthday","other"] },
    { item: "Tempo Traveller / Bus Booking",       tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Airport / Station Pickup",            tags: ["wedding","engagement","other"] },
    { item: "Bridal Car Arrangement",              tags: ["wedding","engagement","other"] },
  ],
  "🏨 Accommodation": [
    { item: "Hotel Room Booking",                  tags: ["puberty","wedding","engagement","birthday","other"] },
    { item: "Bridal Suite Arrangement",            tags: ["wedding","engagement","other"] },
    { item: "Room Decoration",                     tags: ["wedding","engagement","birthday","other"] },
    { item: "Luggage Handling",                    tags: ["wedding","engagement","other"] },
  ],
};

const getServicesForEvent = (eventId) => {
  const filtered = {};
  Object.entries(ALL_SERVICES).forEach(([cat, items]) => {
    const visible = items.filter(i => i.tags.includes(eventId));
    if (visible.length > 0) filtered[cat] = visible.map(i => i.item);
  });
  return filtered;
};

const steps = ["Event", "Your details", "Venue & budget", "Services & food", "Confirm"];
const STEP_HINTS = ["What are you celebrating?", "So we can reach you", "Where, and roughly how much", "Optional — skip if you prefer a call", "Check and send"];

const labelStyle = {
  display:"block", fontSize:14, fontWeight:600,
  color:"#241419", marginBottom:7
};

const INK = "#241419", MUTED = "#6B5A55", LINE = "#E3D6C0", PAPER = "#FBF8F2", MAROON = "#5B1020", TEMPLE = "#8A5F14";

function StepTitle({ title, sub }) {
  return (
    <div style={{ marginBottom:20 }}>
      <h1 style={{ fontFamily:"Marcellus,Georgia,serif", fontWeight:400, fontSize:28, lineHeight:1.15, color:MAROON, margin:"0 0 6px" }}>{title}</h1>
      {sub && <p style={{ fontSize:15, color:MUTED, margin:0, lineHeight:1.5 }}>{sub}</p>}
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type="text", error, inputMode, autoComplete, hint }) {
  const id = "f-" + label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div style={{ marginBottom:16 }}>
      <label htmlFor={id} style={labelStyle}>{label}</label>
      <input id={id} type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        inputMode={inputMode} autoComplete={autoComplete} aria-invalid={error ? "true" : undefined}
        style={{ width:"100%", border:`1.5px solid ${error ? "#B3261E" : LINE}`, borderRadius:10, padding:"13px 14px", fontSize:16, color:INK, outline:"none", fontFamily:(type === "tel" || type === "date" || inputMode === "numeric") ? "system-ui, sans-serif" : "inherit", boxSizing:"border-box", background:"#fff", minHeight:50 }} />
      {hint && !error && <div style={{ color:MUTED, fontSize:13, marginTop:5 }}>{hint}</div>}
      {error && <div role="alert" style={{ color:"#B3261E", fontSize:13, marginTop:5 }}>{error}</div>}
    </div>
  );
}

// Big tappable choice used for event, venue, budget and food.
function Tile({ label, sub, selected, onClick, compact }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      style={{ background:selected ? MAROON : "#fff", color:selected ? "#fff" : INK, border:`1.5px solid ${selected ? MAROON : LINE}`,
        borderRadius:12, padding:compact ? "12px 12px" : "16px 14px", minHeight:compact ? 52 : 84, textAlign:"left", cursor:"pointer",
        fontFamily:"inherit", display:"flex", flexDirection:"column", justifyContent:"center", gap:3, position:"relative",
        boxShadow:selected ? "0 4px 14px rgba(91,16,32,.18)" : "none" }}>
      <span style={{ fontSize:compact ? 15 : 16, fontWeight:600, lineHeight:1.3, paddingRight:18 }}>{label}</span>
      {sub && <span style={{ fontSize:13, color:selected ? "#EBD9C2" : MUTED, lineHeight:1.35 }}>{sub}</span>}
      {selected && <span aria-hidden="true" style={{ position:"absolute", top:10, right:12, color:GOLD, fontSize:16 }}>✓</span>}
    </button>
  );
}
const tileGrid = { display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 };

function RadioPill({ label, selected, onClick, small }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      style={{ background:selected ? MAROON:"#fff", color:selected ? "#fff":INK, border:`1.5px solid ${selected ? MAROON:LINE}`, borderRadius:999, padding:small ? "9px 14px":"11px 16px", fontSize:small ? 14:15, fontWeight:selected ? 600:400, cursor:"pointer", fontFamily:"inherit", minHeight:42 }}>
      {selected && <span style={{ color:GOLD, marginRight:5 }}>✓</span>}
      {label}
    </button>
  );
}

// Collapsible block for the optional extras.
function Section({ title, summary, open, onToggle, children }) {
  return (
    <div style={{ background:"#fff", border:`1.5px solid ${open ? TEMPLE : LINE}`, borderRadius:12, marginBottom:12, overflow:"hidden" }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, background:"none", border:0, padding:"16px", cursor:"pointer", fontFamily:"inherit", textAlign:"left" }}>
        <span>
          <span style={{ display:"block", fontSize:16, fontWeight:600, color:INK }}>{title}</span>
          <span style={{ display:"block", fontSize:13, color:MUTED, marginTop:2 }}>{summary}</span>
        </span>
        <span aria-hidden="true" style={{ fontSize:22, color:TEMPLE, lineHeight:1 }}>{open ? "−" : "+"}</span>
      </button>
      {open && <div style={{ padding:"0 16px 16px" }}>{children}</div>}
    </div>
  );
}

function ReviewCard({ label, onEdit, children }) {
  return (
    <div style={{ border:`1.5px solid ${LINE}`, borderRadius:12, marginBottom:12, overflow:"hidden", background:"#fff" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"12px 16px", borderBottom:`1px solid ${LINE}` }}>
        <span style={{ fontSize:15, fontWeight:600, color:MAROON }}>{label}</span>
        {onEdit && <button type="button" onClick={onEdit} style={{ background:"none", border:0, color:TEMPLE, fontWeight:600, fontSize:14, cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>Edit</button>}
      </div>
      <div style={{ padding:"12px 16px" }}>{children}</div>
    </div>
  );
}

function ReviewRow({ k, v }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", fontSize:15, padding:"4px 0", gap:14 }}>
      <span style={{ color:MUTED, flexShrink:0 }}>{k}</span>
      <span style={{ color:INK, fontWeight:600, textAlign:"right", whiteSpace:"pre-line" }}>{v}</span>
    </div>
  );
}

function MenuCard({ menu, selected, onToggle }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{
      border:`1.5px solid ${selected ? GOLD : "#E3D6C0"}`,
      borderRadius:10,
      background: selected ? "rgba(201,168,76,.06)" : "#fff",
    }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, padding:"10px 12px" }}>
        <div role="button" tabIndex={0} onClick={onToggle}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
          style={{ flex:"1 1 auto", minWidth:0, cursor:"pointer", textAlign:"left" }}>
          <div style={{ fontSize:15, fontWeight:600, color: selected ? NAVY : "#241419", lineHeight:1.35 }}>
            {selected && <span style={{ color:GOLD, marginRight:6 }}>✓</span>}
            {menu.name}
          </div>
          <div style={{ fontSize:11, color:"#6B5A55", marginTop:2 }}>{(menu.items || []).length} items</div>
        </div>
        <button type="button" onClick={() => setOpen(o => !o)}
          style={{ flexShrink:0, background:"#F4ECDD", border:"none", borderRadius:6, padding:"6px 10px", fontSize:11, color:NAVY, cursor:"pointer", fontFamily:"inherit" }}>
          {open ? "Hide" : "View"}
        </button>
      </div>
      {open && (
        <ul style={{ listStyle:"none", margin:0, padding:"0 12px 12px 12px", borderTop:"1px solid #F4ECDD" }}>
          {menu.items.map(item => (
            <li key={item} style={{ fontSize:11, color:"#6B5A55", padding:"4px 0", lineHeight:1.45, borderBottom:"1px solid #FBF8F2" }}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const PKG_NAME = (() => { try { return new URLSearchParams(location.search).get("package") || ""; } catch (_) { return ""; } })();
const PKG = (window.MAXX_PACKAGES || {})[PKG_NAME] || null;
// Private client edit link: /booking_form/?edit=<token> reopens the client's own request.
const EDIT_TOKEN = (() => { try { return new URLSearchParams(location.search).get("edit") || ""; } catch (_) { return ""; } })();

// Turns a saved lead back into the form's answers.
function formFromLead(d) {
  const ev = EVENT_TYPES.find(e => e.label === d.event_type || e.id === d.event_type);
  const ve = VENUE_TYPES.find(v => v.label === d.venue_type || v.id === d.venue_type);
  let budget = d.budget || "", customBudget = "";
  if (budget && !BUDGET_RANGES.includes(budget)) { customBudget = budget.replace(/^₹\s*/, ""); budget = "₹15,00,000+"; }
  const vegMenus = { ...emptyVegMenus(), ...(d.veg_menus || {}) };
  let notes = d.notes || "";
  const menusText = formatVegMenusText(vegMenus);
  if (menusText) {
    if (notes === menusText) notes = "";
    else if (notes.endsWith(" | " + menusText)) notes = notes.slice(0, -(" | " + menusText).length);
  }
  return {
    name: d.name || "", phone: d.phone || "", personName: d.person_name || "",
    date: d.event_date ? String(d.event_date).slice(0, 10) : "", location: d.location || "",
    budget, customBudget, venueType: ve ? ve.id : "", venueNote: d.venue_note || "",
    eventType: ev ? ev.id : (d.event_type ? "other" : ""), selected: d.services || {},
    vegMenus, nonVegCount: d.non_veg_count || "", vegCount: d.veg_count || "", notes,
    quoteCode: d.quote_code || "",
    multiDay: !!(d.event_end_date || d.event_schedule),
    endDate: d.event_end_date ? String(d.event_end_date).slice(0, 10) : "",
    schedule: d.event_schedule || "",
    giftCount: d.extra_counts && d.extra_counts.return_gifts ? String(d.extra_counts.return_gifts) : "",
    inviteCount: d.extra_counts && d.extra_counts.printed_invitations ? String(d.extra_counts.printed_invitations) : "",
    mealCounts: (() => {
      const m = emptyMealCounts(), src = d.meal_counts || {};
      MEALS.forEach(([id]) => { if (src[id]) m[id] = { veg: src[id].veg ? String(src[id].veg) : "", nonveg: src[id].nonveg ? String(src[id].nonveg) : "" }; });
      return m;
    })(),
  };
}

function PackageCard() {
  if (!PKG) return null;
  return (
    <div style={{ background:"#fff", border:`1.5px solid ${TEMPLE}`, borderRadius:14, marginBottom:22, overflow:"hidden" }}>
      <div style={{ background:MAROON, color:"#fff", padding:"14px 16px" }}>
        <div style={{ fontFamily:"Marcellus,Georgia,serif", fontSize:22 }}>{PKG_NAME} package</div>
        <div style={{ fontSize:14, color:"#EBD9C2" }}>{PKG.price ? "Starting from " + PKG.price + "+" : "Priced after a free consultation"}</div>
      </div>
      <div style={{ padding:"14px 16px 16px" }}>
        <div style={{ fontSize:14, fontWeight:600, color:INK, marginBottom:6 }}>Highlights</div>
        <ul style={{ margin:0, paddingLeft:18, color:INK, fontSize:15, lineHeight:1.7 }}>
          {(PKG.highlights || []).map(i => <li key={i}>{i}</li>)}
        </ul>
        <p style={{ fontSize:14, color:MUTED, margin:"10px 0 0", lineHeight:1.55 }}>
          {PKG.more > 0 ? `Plus ${PKG.more} more inclusions. ` : ""}Your full package list and exact price come with your quote on WhatsApp. Fill in the steps below to get it.
        </p>
      </div>
    </div>
  );
}

function App() {
  const [step, setStep] = useState(0);
  const [menuTab, setMenuTab] = useState("breakfast");
  const [cateringTab, setCateringTab] = useState("veg");
  const [form, setForm] = useState({
    name: "", phone: "", personName: "",
    date: "", location: "", budget: "",
    venueType: "", venueNote: "",
    eventType: PKG ? PKG.event : "", selected: {},
    vegMenus: emptyVegMenus(),
    nonVegCount: "", vegCount: "", notes: PKG ? `Interested in the ${PKG_NAME} package.` : "",
    customBudget: "", quoteCode: "",
    multiDay: false, endDate: "", schedule: "",
    mealCounts: emptyMealCounts(),
    giftCount: "", inviteCount: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  // Draft capture: the lead is saved as "Incomplete" after each step so a customer who
  // leaves before the final Confirm is not lost. The token lives only in this browser tab.
  const draftToken = useRef((() => { try { return sessionStorage.getItem("maxx_draft") || null; } catch (_) { return null; } })());
  const draftChain = useRef(Promise.resolve());
  const [saveError, setSaveError] = useState("");
  const [waUrl, setWaUrl] = useState("");
  // Edit mode: "off" | "loading" | "ready" | "error"
  const [editState, setEditState] = useState(EDIT_TOKEN ? "loading" : "off");
  const [editError, setEditError] = useState("");
  const editing = editState === "ready";
  useEffect(() => {
    if (!EDIT_TOKEN) return;
    (async () => {
      try {
        const d = await window.MaxxLeads.getLeadForClientEdit(EDIT_TOKEN);
        const f = formFromLead(d || {});
        setForm(prev => ({ ...prev, ...f }));
        const v = !!f.vegCount, nv = !!f.nonVegCount;
        setFood(v && nv ? "both" : v ? "veg" : nv ? "nonveg" : "none");
        setShowPerson(!!f.personName);
        setStep(4);
        setEditState("ready");
      } catch (e) {
        const m = String((e && e.message) || e || "");
        setEditError(m.includes("locked")
          ? "This booking is already confirmed or closed, so it can't be changed online. Please message us on WhatsApp for any changes."
          : m.includes("invalid_link")
            ? "This edit link is not valid any more. Please ask MAXX Events for a new link."
            : "We could not open your request right now. Please check your internet and try again.");
        setEditState("error");
      }
    })();
  }, []);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const setEventType = (id) => {
    setForm(f => {
      const newRanges = id === "haldi" ? HALDI_BUDGET_RANGES : BUDGET_RANGES;
      const budgetStillValid = newRanges.includes(f.budget);
      return {
        ...f,
        eventType: id,
        selected: {},
        budget: budgetStillValid ? f.budget : "",
        customBudget: budgetStillValid ? f.customBudget : "",
      };
    });
  };

  const toggleService = (cat, item) => {
    setForm(f => {
      const cur = f.selected[cat] || [];
      return {
        ...f,
        selected: {
          ...f.selected,
          [cat]: cur.includes(item) ? cur.filter(i => i !== item) : [...cur, item],
        },
      };
    });
  };

  const toggleVegMenu = (categoryId, menuName) => {
    setForm(f => {
      const cur = f.vegMenus[categoryId] || [];
      const next = cur.includes(menuName) ? cur.filter(m => m !== menuName) : [...cur, menuName];
      return { ...f, vegMenus: { ...f.vegMenus, [categoryId]: next } };
    });
  };

  const vegMenuCount = totalVegMenusSelected(form.vegMenus);
  const hasVeg = hasVegCatering(form, vegMenuCount);
  const hasNonVeg = hasNonVegCatering(form);
  const partialVeg = !!(form.vegCount || vegMenuCount > 0) && !hasVeg;

  const isSelected = (cat, item) => (form.selected[cat] || []).includes(item);
  const totalSelected = Object.values(form.selected).flat().length;
  const filteredServices = form.eventType ? getServicesForEvent(form.eventType) : {};
  const budgetRanges = form.eventType === "haldi" ? HALDI_BUDGET_RANGES : BUDGET_RANGES;
  const budgetDisplay = form.budget === "₹15,00,000+" && form.customBudget
    ? `₹${form.customBudget}`
    : form.budget;

  const friendlyError = (e) => {
    const m = String((e && e.message) || e || "");
    if (m.includes("invalid_phone")) return "Please enter a valid WhatsApp number, for example 98765 43210.";
    if (m.includes("invalid_name")) return "Please enter your full name.";
    if (m.includes("invalid_link")) return "This edit link is not valid any more. Please ask MAXX Events for a new link.";
    if (m.includes("locked")) return "This booking is already confirmed or closed. Please message us on WhatsApp for changes.";
    if (m.includes("rate_limited")) return "Too many requests from this number. Please try again later or call us on +91 87786 67396.";
    return "We could not save your request right now. Please check your internet and try again.";
  };

  // skipDb = true only for the "send on WhatsApp anyway" fallback when saving failed.
  const buildWhatsApp = async (skipDb) => {
    if (saving) return;
    setSaving(true);
    setSaveError("");


    const selectedEvent = EVENT_TYPES.find(e => e.id === form.eventType);
    const selectedVenue = VENUE_TYPES.find(v => v.id === form.venueType);
    const bookerData = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      personName: form.personName || "",
      eventType: selectedEvent?.label || form.eventType,
      date: form.date,
      endDate: form.multiDay ? form.endDate : "",
      schedule: form.multiDay ? form.schedule.trim() : "",
      mealCounts: mealCountsForSave(form.mealCounts),
      extraCounts: extraCountsForSave(),
      location: form.location,
      venueType: selectedVenue?.label || form.venueType,
      venueNote: form.venueNote || "",
      budget: budgetDisplay,
      servicesCount: totalSelected,
      nonVegCount: form.nonVegCount || "",
      vegCount: form.vegCount || "",
      notes: [form.notes, formatVegMenusText(form.vegMenus)].filter(Boolean).join(" | ") || "",
      vegMenus: form.vegMenus,
      services: form.selected,
      status: "New",
      source: "form",
      ...((window.MaxxAttribution && window.MaxxAttribution.get()) || {}),
    };

    // 1) Save to the database FIRST. The server creates the unique quote reference.
    let code = "";
    if (editing && !skipDb) {
      try {
        const saved = await window.MaxxLeads.clientUpdateLead(EDIT_TOKEN, bookerData);
        code = (saved && saved.quote_code) || form.quoteCode;
      } catch (e) {
        console.error("Failed to update lead:", e);
        setSaveError(friendlyError(e));
        setSaving(false);
        return;
      }
    } else if (skipDb) {
      code = editing ? form.quoteCode : "MXW-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    } else {
      try {
        const saved = await window.MaxxLeads.createPublicLead(bookerData, draftToken.current);
        code = saved && saved.quote_code;
        if (!code) throw new Error("No reference returned");
        draftToken.current = null;
        try { sessionStorage.removeItem("maxx_draft"); } catch (_) {}
      } catch (e) {
        console.error("Failed to save lead to Supabase:", e);
        setSaveError(friendlyError(e));
        setSaving(false);
        return;
      }
    }

    const msg = buildQuoteMessage({
      form, code, editing, food,
      eventLabel: selectedEvent?.label || form.eventType,
      venueLabel: selectedVenue?.label || form.venueType,
      budget: budgetDisplay, totalSelected,
    });

    // 2) Backup copy to the Google Sheet (write-only, fire and forget).
    if (SHEETS_URL && !skipDb && !editing) {
      fetch(SHEETS_URL, {
        method: "POST",
        mode: "no-cors",
        body: JSON.stringify({
          quoteCode: code,
          name: bookerData.name,
          phone: bookerData.phone,
          personName: bookerData.personName,
          eventType: bookerData.eventType,
          date: bookerData.date,
          location: bookerData.location,
          venueType: bookerData.venueType,
          venueName: bookerData.venueNote,
          budget: bookerData.budget,
          servicesCount: totalSelected,
          nonVegCount: bookerData.nonVegCount,
          vegCount: bookerData.vegCount,
          notes: bookerData.notes,
          status: "New",
          source: "form",
      ...((window.MaxxAttribution && window.MaxxAttribution.get()) || {}),
          services: form.selected,
        })
      }).catch(() => {});
    }

    // 3) Open WhatsApp (to MAXX). The success screen also shows a button in case a popup was blocked.
    const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(msg)}`;
    setWaUrl(url);
    setForm(f => ({ ...f, quoteCode: code }));
    setSubmitted(true);
    setSaving(false);
    // Open WhatsApp in the same tab. Pop-up tabs are blocked on phones and inside the
    // WhatsApp / Instagram in-app browsers, so a new tab never reached WhatsApp.
    // The lead is already saved; the success screen keeps a WhatsApp button as backup.
    setTimeout(() => { try { window.location.href = url; } catch (_) {} }, 700);
  };

  // reachedStep = 1-based number of the step the customer is about to open (Event=1 ... Review=6)
  const saveDraft = (reachedStep) => {
    if (EDIT_TOKEN || !window.MaxxLeads || !window.MaxxLeads.saveDraft) return;
    if (form.name.trim().length < 2 || !window.MaxxLeads.isValidPhone(form.phone)) return;
    const selectedEvent = EVENT_TYPES.find(e => e.id === form.eventType);
    const selectedVenue = VENUE_TYPES.find(v => v.id === form.venueType);
    const data = {
      name: form.name.trim(), phone: form.phone.trim(), personName: form.personName || "",
      eventType: selectedEvent?.label || form.eventType, date: form.date, location: form.location,
      endDate: form.multiDay ? form.endDate : "", schedule: form.multiDay ? form.schedule.trim() : "", mealCounts: mealCountsForSave(form.mealCounts), extraCounts: extraCountsForSave(),
      venueType: selectedVenue?.label || form.venueType, venueNote: form.venueNote || "",
      budget: budgetDisplay, servicesCount: totalSelected,
      nonVegCount: form.nonVegCount || "", vegCount: form.vegCount || "",
      notes: [form.notes, formatVegMenusText(form.vegMenus)].filter(Boolean).join(" | ") || "",
      vegMenus: form.vegMenus, services: form.selected,
      ...((window.MaxxAttribution && window.MaxxAttribution.get()) || {}),
    };
    // Run saves one after another so two quick taps never create two drafts.
    draftChain.current = draftChain.current.then(async () => {
      try {
        const r = await window.MaxxLeads.saveDraft(data, draftToken.current, reachedStep);
        if (r && r.token) {
          draftToken.current = r.token;
          try { sessionStorage.setItem("maxx_draft", r.token); } catch (_) {}
        }
      } catch (e) { console.warn("Draft save failed (the final Confirm still saves the lead):", e); }
    });
  };

  const [openSec, setOpenSec] = useState({ services:true, food:true });
  const [showPerson, setShowPerson] = useState(false);
  const [food, setFood] = useState(""); // "", "none", "veg", "nonveg", "both"
  const wantsVeg = food === "veg" || food === "both";
  const wantsNonVeg = food === "nonveg" || food === "both";

  const chooseFood = (v) => {
    setFood(v);
    setForm(f => {
      const keepVeg = v === "veg" || v === "both", keepNv = v === "nonveg" || v === "both";
      const mc = {};
      MEALS.forEach(([id]) => { mc[id] = { veg: keepVeg ? f.mealCounts[id].veg : "", nonveg: keepNv ? f.mealCounts[id].nonveg : "" }; });
      return { ...f, mealCounts: mc, vegCount: mealSummary(mc, "veg"), nonVegCount: mealSummary(mc, "nonveg"),
        vegMenus: {
          ...emptyVegMenus(),
          ...(keepVeg ? { breakfast: f.vegMenus.breakfast || [], lunch: f.vegMenus.lunch || [], dinner: f.vegMenus.dinner || [] } : {}),
          ...(keepNv ? { nonveg: f.vegMenus.nonveg || [], nonveg_extras: f.vegMenus.nonveg_extras || [] } : {}),
        } };
    });
  };
  const extraCountsForSave = () => {
    const out = {};
    if (((form.selected || {})[GIFT_CAT] || []).length && parseInt(form.giftCount, 10) > 0) out.return_gifts = parseInt(form.giftCount, 10);
    if (((form.selected || {})[INVITE_CAT] || []).includes(PRINTED_INVITE) && parseInt(form.inviteCount, 10) > 0) out.printed_invitations = parseInt(form.inviteCount, 10);
    return out;
  };
  const setMealCount = (meal, kind, val) => {
    const clean = String(val).replace(/[^0-9]/g, "").slice(0, 5);
    setForm(f => {
      const mc = { ...f.mealCounts, [meal]: { ...f.mealCounts[meal], [kind]: clean } };
      return { ...f, mealCounts: mc, vegCount: mealSummary(mc, "veg"), nonVegCount: mealSummary(mc, "nonveg") };
    });
  };

  const datesOk = !!form.date && (!form.multiDay || (!!form.endDate && form.endDate > form.date));
  const detailsOk = form.name.trim().length >= 2 && window.MaxxLeads.isValidPhone(form.phone) && datesOk && form.location.trim();
  const budgetOk = form.budget && (form.budget !== "₹15,00,000+" || form.customBudget.trim());
  const foodOk = !!food && (!wantsVeg || !!form.vegCount) && (!wantsNonVeg || !!form.nonVegCount);
  const needGifts = ((form.selected || {})[GIFT_CAT] || []).length > 0;
  const needInvites = ((form.selected || {})[INVITE_CAT] || []).includes(PRINTED_INVITE);
  const qtyOk = (!needGifts || parseInt(form.giftCount, 10) > 0) && (!needInvites || parseInt(form.inviteCount, 10) > 0);
  const extrasOk = totalSelected > 0 && qtyOk && foodOk;

  const canNext = () => {
    if (step === 0) return !!form.eventType;
    if (step === 1) return !!detailsOk;
    if (step === 2) return !!form.venueType && !!budgetOk;
    if (step === 3) return extrasOk;
    return true;
  };
  const missing = () => {
    if (step === 0) return "Choose your event to continue.";
    if (step === 1) {
      if (form.name.trim().length < 2) return "Add your name.";
      if (!window.MaxxLeads.isValidPhone(form.phone)) return "Add a valid WhatsApp number.";
      if (!form.date) return form.multiDay ? "Pick the first day." : "Pick the event date.";
      if (form.multiDay && !form.endDate) return "Pick the last day.";
      if (form.multiDay && form.endDate <= form.date) return "The last day must be after the first day.";
      if (!form.location.trim()) return "Add the city or location.";
    }
    if (step === 2) return !form.venueType ? "Choose a venue type." : "Choose a budget range.";
    if (step === 3) {
      if (totalSelected === 0) return "Pick at least one service.";
      if (needGifts && !(parseInt(form.giftCount, 10) > 0)) return "Enter how many return gifts / thambulam you need.";
      if (needInvites && !(parseInt(form.inviteCount, 10) > 0)) return "Enter how many printed invitations you need.";
      if (!food) return "Choose a food option (pick Not needed if you don't need catering).";
      return "Enter guests for at least one meal (breakfast, lunch or dinner).";
    }
    return "";
  };

  const goNext = () => {
    if (!canNext()) return;
    if (step >= 1) saveDraft(step + 2);
    setStep(s => s + 1);
    try { window.scrollTo({ top: 0 }); } catch (_) {}
  };
  const goTo = (s) => { setStep(s); try { window.scrollTo({ top: 0 }); } catch (_) {} };

  const progress = ((step + 1) / steps.length) * 100;
  const eventLabel = EVENT_TYPES.find(e => e.id===form.eventType)?.label || "—";
  const venueLabel = VENUE_TYPES.find(v => v.id===form.venueType)?.label || "—";
  const fmtD = (d) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" });
  const prettyDate = form.date ? (form.multiDay && form.endDate ? fmtD(form.date) + " to " + fmtD(form.endDate) : fmtD(form.date)) : "—";

  if (submitted) {
    return (
      <div style={{ minHeight:"100vh", background:PAPER, display:"flex", alignItems:"center", justifyContent:"center", padding:20 }}>
        <div style={{ background:"#fff", border:`1px solid ${LINE}`, borderRadius:16, padding:"32px 24px", textAlign:"center", maxWidth:420, width:"100%" }}>
          <div style={{ width:64, height:64, borderRadius:"50%", background:"#E7F3EC", color:"#0F7B45", display:"grid", placeItems:"center", fontSize:30, margin:"0 auto 14px" }}>✓</div>
          <h1 style={{ fontFamily:"Marcellus,Georgia,serif", fontWeight:400, fontSize:28, color:MAROON, margin:"0 0 8px" }}>{editing ? "Request updated" : "Request sent"}</h1>
          <p style={{ color:MUTED, fontSize:15, lineHeight:1.6, margin:"0 0 18px" }}>
            {editing
              ? `Thank you, ${form.name.split(" ")[0]}. Your changes are saved on the same request. We will reply on WhatsApp with your updated package price.`
              : `Thank you, ${form.name.split(" ")[0]}. We have your request and will reply on WhatsApp within 2 hours with your package price.`}
          </p>
          <div style={{ border:`1.5px dashed ${TEMPLE}`, borderRadius:12, padding:"14px 16px", marginBottom:16 }}>
            <div style={{ fontSize:13, color:MUTED }}>Your reference</div>
            <div style={{ fontSize:24, fontWeight:700, color:MAROON, letterSpacing:"0.06em" }}>{form.quoteCode}</div>
          </div>
          {waUrl && (
            <a href={waUrl} target="_blank" rel="noopener noreferrer"
              style={{ display:"block", background:"#0F7B45", color:"#fff", textDecoration:"none", borderRadius:12, padding:"14px 16px", fontWeight:700, fontSize:16, marginBottom:10 }}>
              Also send it on WhatsApp
            </a>
          )}
          <p style={{ fontSize:13, color:MUTED, margin:"0 0 18px" }}>Questions? Call <a href="tel:+918778667396" style={{ color:MAROON }}>+91 87786 67396</a></p>
          {!editing && <button onClick={() => { setSubmitted(false); setSaveError(""); setWaUrl(""); setStep(0); setFood(""); setMenuTab("breakfast"); setForm({ name:"",phone:"",personName:"",date:"",location:"",budget:"",venueType:"",venueNote:"",eventType:"",selected:{},vegMenus:emptyVegMenus(),nonVegCount:"",vegCount:"",notes:"",customBudget:"",quoteCode:"",multiDay:false,endDate:"",schedule:"",mealCounts:emptyMealCounts(),giftCount:"",inviteCount:"" }); }}
            style={{ background:"none", color:MAROON, border:`1.5px solid ${MAROON}`, borderRadius:12, padding:"12px 24px", fontSize:15, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
            Start a new enquiry
          </button>}
        </div>
      </div>
    );
  }

  if (editState === "loading" || editState === "error") {
    return (
      <div style={{ minHeight:"100vh", background:PAPER, display:"flex", alignItems:"center", justifyContent:"center", padding:20 }}>
        <div style={{ background:"#fff", border:`1px solid ${LINE}`, borderRadius:16, padding:"28px 22px", textAlign:"center", maxWidth:420, width:"100%" }}>
          {editState === "loading"
            ? <p style={{ color:MUTED, fontSize:16, margin:0 }}>Opening your request…</p>
            : <>
                <h1 style={{ fontFamily:"Marcellus,Georgia,serif", fontWeight:400, fontSize:24, color:MAROON, margin:"0 0 10px" }}>Can't open this link</h1>
                <p style={{ color:MUTED, fontSize:15, lineHeight:1.6, margin:"0 0 16px" }}>{editError}</p>
                <a href={`https://wa.me/${WA_NUMBER}`} style={{ display:"block", background:"#0F7B45", color:"#fff", textDecoration:"none", borderRadius:12, padding:"13px 16px", fontWeight:700, marginBottom:10 }}>Message us on WhatsApp</a>
                <a href="./" style={{ color:MAROON, fontSize:14 }}>Start a new enquiry instead</a>
              </>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight:"100vh", background:PAPER, fontFamily:"'Mukta Malar',system-ui,sans-serif", paddingBottom:110 }}>

      {/* PROGRESS */}
      <div style={{ position:"sticky", top:0, zIndex:20, background:PAPER, borderBottom:`1px solid ${LINE}`, padding:"12px 18px 10px" }}>
        <div style={{ maxWidth:560, margin:"0 auto" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", fontSize:14, marginBottom:8 }}>
            <span style={{ color:MAROON, fontWeight:600 }}>{steps[step]}</span>
            <span style={{ color:MUTED }}>Step {step + 1} of {steps.length}</span>
          </div>
          <div role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1} aria-label="Booking progress"
            style={{ height:6, background:"#EDE2CF", borderRadius:99 }}>
            <div style={{ height:"100%", background:MAROON, borderRadius:99, width:`${progress}%`, transition:"width .35s" }} />
          </div>
        </div>
      </div>

      <div style={{ padding:"22px 18px", maxWidth:560, margin:"0 auto" }}>

        {editing && (
          <div role="status" style={{ background:"#FFF7E6", border:`1.5px solid ${TEMPLE}`, borderRadius:12, padding:"12px 14px", marginBottom:18, fontSize:15, color:INK, lineHeight:1.5 }}>
            You are updating your request <strong>{form.quoteCode}</strong>. Tap <strong>Edit</strong> on any section, then <strong>Update My Request</strong>.
          </div>
        )}

        {step === 0 && (
          <div>
            <PackageCard />
            <StepTitle title="What are you celebrating?" sub={PKG ? "We have picked this for you. Change it if needed, then continue." : "Pick one. We will show only what fits your event."} />
            <div style={tileGrid}>
              {EVENT_TYPES.map(e => (
                <Tile key={e.id} label={e.label} sub={e.sub} selected={form.eventType===e.id}
                  onClick={() => { setEventType(e.id); setTimeout(() => goTo(1), 220); }} />
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <StepTitle title="Your details" sub="We use these only to send your quote on WhatsApp." />
            <Field label="Your name *" value={form.name} onChange={v => set("name",v)} placeholder="Full name" autoComplete="name" />
            <Field label="WhatsApp number *" value={form.phone} onChange={v => set("phone",v)} placeholder="+91 98765 43210" type="tel" inputMode="tel" autoComplete="tel"
              error={form.phone.trim() && !window.MaxxLeads.isValidPhone(form.phone) ? "Enter a 10-digit mobile number, or include the country code." : ""} />
            <label style={labelStyle}>How many days is the event? *</label>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:14 }}>
              <RadioPill small label="One day" selected={!form.multiDay} onClick={() => setForm(f => ({ ...f, multiDay:false, endDate:"", schedule:"" }))} />
              <RadioPill small label="More than one day" selected={form.multiDay} onClick={() => set("multiDay", true)} />
            </div>
            <Field label={form.multiDay ? "First day *" : "Event date *"} value={form.date} onChange={v => set("date",v)} type="date" />
            {form.multiDay && (
              <>
                <Field label="Last day *" value={form.endDate} onChange={v => set("endDate",v)} type="date"
                  error={form.endDate && form.date && form.endDate <= form.date ? "The last day must be after the first day." : ""} />
                <div style={{ marginBottom:16 }}>
                  <label htmlFor="f-schedule" style={labelStyle}>Which function on which day? (optional)</label>
                  <textarea id="f-schedule" value={form.schedule} onChange={e => set("schedule", e.target.value)}
                    placeholder={"e.g. 6 June evening: Reception\n7 June morning: Wedding (Muhurtham)"}
                    style={{ width:"100%", border:`1.5px solid ${LINE}`, borderRadius:10, padding:"12px 14px", fontSize:16, color:INK, minHeight:84, resize:"vertical", outline:"none", fontFamily:"inherit", boxSizing:"border-box", background:"#fff" }} />
                </div>
              </>
            )}
            <Field label="City or location *" value={form.location} onChange={v => set("location",v)} placeholder="e.g. Chengalpet, Chennai" autoComplete="address-level2" />
            {!showPerson && !form.personName ? (
              <button type="button" onClick={() => setShowPerson(true)}
                style={{ background:"none", border:0, color:TEMPLE, fontWeight:600, fontSize:15, padding:"4px 0 14px", cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>
                + Add the name of the person being celebrated
              </button>
            ) : (
              <Field label="Name of the person being celebrated (optional)" value={form.personName} onChange={v => set("personName",v)} placeholder="Bride, groom, birthday child…" />
            )}
            <p style={{ fontSize:13, color:MUTED, lineHeight:1.6, margin:"4px 0 0" }}>By continuing, you agree that MAXX Events may contact you on this number about your enquiry.</p>
          </div>
        )}

        {step === 2 && (
          <div>
            <StepTitle title="Venue and budget" sub="A rough idea is enough. Your quote is itemised later." />
            <label style={labelStyle}>Where will it be held?</label>
            <div style={{ ...tileGrid, marginBottom:12 }}>
              {VENUE_TYPES.map(v => <Tile key={v.id} compact label={v.label} selected={form.venueType===v.id} onClick={() => set("venueType", v.id)} />)}
            </div>
            <Field label="Venue name (optional)" value={form.venueNote} onChange={v => set("venueNote",v)} placeholder="e.g. Sri Murugan Kalyana Mandapam" />
            <label style={{ ...labelStyle, marginTop:6 }}>Budget</label>
            {form.eventType === "haldi" && (
              <p style={{ fontSize:14, color:TEMPLE, margin:"0 0 10px" }}>Haldi packages start from ₹50,000.</p>
            )}
            <div style={tileGrid}>
              {budgetRanges.map(b => (
                <Tile key={b} compact label={b} selected={form.budget===b} onClick={() => { set("budget",b); if (b !== "₹15,00,000+") set("customBudget",""); }} />
              ))}
            </div>
            {form.budget === "₹15,00,000+" && (
              <div style={{ marginTop:14 }}>
                <Field label="Your budget in rupees" value={form.customBudget} onChange={v => set("customBudget", v)} placeholder="e.g. 18,00,000" inputMode="numeric" hint="We will plan a custom package around it." />
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div>
            <StepTitle title="Services and food" sub="Pick at least one service and tell us about food, so we can price your package." />

            <Section title="Services *" open={openSec.services} onToggle={() => setOpenSec(o => ({ ...o, services: !o.services }))}
              summary={totalSelected ? `${totalSelected} selected` : "Decoration, photography, entries and more"}>
              {Object.entries(filteredServices).map(([cat, items]) => (
                <div key={cat} style={{ marginBottom:14 }}>
                  <div style={{ fontSize:14, fontWeight:600, color:MAROON, marginBottom:8 }}>{cat}</div>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
                    {items.map(item => <RadioPill key={item} small label={item} selected={isSelected(cat, item)} onClick={() => toggleService(cat, item)} />)}
                  </div>
                </div>
              ))}
            </Section>

            {(needGifts || needInvites) && (
              <div style={{ background:"#fff", border:`1.5px solid ${TEMPLE}`, borderRadius:12, padding:"14px 14px 2px", marginBottom:14 }}>
                <div style={{ fontSize:15, fontWeight:600, color:MAROON, marginBottom:10 }}>How many do you need?</div>
                {needGifts && <Field label="Return gifts / thambulam bags *" value={form.giftCount} onChange={v => set("giftCount", v.replace(/[^0-9]/g, "").slice(0, 5))} placeholder="e.g. 500" inputMode="numeric" />}
                {needInvites && <Field label="Printed invitations *" value={form.inviteCount} onChange={v => set("inviteCount", v.replace(/[^0-9]/g, "").slice(0, 5))} placeholder="e.g. 800" inputMode="numeric" />}
              </div>
            )}

            <Section title="Food and catering *" open={openSec.food} onToggle={() => setOpenSec(o => ({ ...o, food: !o.food }))}
              summary={food === "veg" ? `Veg${form.vegCount ? ", " + form.vegCount : ""}` : food === "nonveg" ? `Non-veg${form.nonVegCount ? ", " + form.nonVegCount : ""}` : food === "both" ? "Veg and non-veg" : food === "none" ? "Not needed" : "Do you need catering?"}>
              <div style={{ ...tileGrid, marginBottom:14 }}>
                {[["none","Not needed"],["veg","Veg"],["nonveg","Non-Veg"],["both","Both"]].map(([id,l]) =>
                  <Tile key={id} compact label={l} selected={food===id} onClick={() => chooseFood(id)} />)}
              </div>
              {(wantsVeg || wantsNonVeg) && (
                <div style={{ marginBottom:16 }}>
                  <div style={labelStyle}>Guests per meal *</div>
                  <p style={{ fontSize:13, color:MUTED, margin:"0 0 10px" }}>Fill only the meals you need. Leave a meal empty if it's not needed.</p>
                  <div role="table" aria-label="Guests per meal" style={{ border:`1px solid ${LINE}`, borderRadius:12, background:"#fff", overflow:"hidden" }}>
                    <div role="row" style={{ display:"grid", gridTemplateColumns:`1.2fr ${wantsVeg ? "1fr " : ""}${wantsNonVeg ? "1fr" : ""}`, gap:8, padding:"10px 12px", background:"#FBF5EA", fontSize:13, fontWeight:600, color:MUTED }}>
                      <span role="columnheader">Meal</span>
                      {wantsVeg && <span role="columnheader">Veg guests</span>}
                      {wantsNonVeg && <span role="columnheader">Non-veg guests</span>}
                    </div>
                    {MEALS.map(([id, label, icon]) => (
                      <div role="row" key={id} style={{ display:"grid", gridTemplateColumns:`1.2fr ${wantsVeg ? "1fr " : ""}${wantsNonVeg ? "1fr" : ""}`, gap:8, padding:"8px 12px", alignItems:"center", borderTop:`1px solid ${LINE}` }}>
                        <span role="rowheader" style={{ fontSize:15, color:INK }}>{icon} {label}</span>
                        {wantsVeg && <input aria-label={`${label} veg guests`} inputMode="numeric" placeholder="e.g. 400" value={form.mealCounts[id].veg}
                          onChange={e => setMealCount(id, "veg", e.target.value)}
                          style={{ width:"100%", minWidth:0, border:`1.5px solid ${LINE}`, borderRadius:10, padding:"10px 10px", fontSize:16, fontFamily:"system-ui, sans-serif", boxSizing:"border-box", minHeight:44 }} />}
                        {wantsNonVeg && <input aria-label={`${label} non-veg guests`} inputMode="numeric" placeholder="e.g. 200" value={form.mealCounts[id].nonveg}
                          onChange={e => setMealCount(id, "nonveg", e.target.value)}
                          style={{ width:"100%", minWidth:0, border:`1.5px solid ${LINE}`, borderRadius:10, padding:"10px 10px", fontSize:16, fontFamily:"system-ui, sans-serif", boxSizing:"border-box", minHeight:44 }} />}
                      </div>
                    ))}
                  </div>
                  {form.multiDay && <p style={{ fontSize:13, color:MUTED, margin:"8px 0 0" }}>If counts change day to day, add the details in "Anything we should know?" below.</p>}
                </div>
              )}
              {wantsVeg && (
                <div style={{ marginBottom:14 }}>
                  <label style={labelStyle}>Veg menus (optional)</label>
                  <div style={{ display:"flex", gap:8, marginBottom:10, flexWrap:"wrap" }}>
                    {MENU_CATEGORIES.map(cat => (
                      <RadioPill key={cat.id} small selected={menuTab===cat.id} onClick={() => setMenuTab(cat.id)}
                        label={`${cat.label}${(form.vegMenus[cat.id] || []).length ? " (" + form.vegMenus[cat.id].length + ")" : ""}`} />
                    ))}
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                    {vegMenusFor(menuTab).map(menu => (
                      <MenuCard key={menu.name} menu={menu} selected={(form.vegMenus[menuTab] || []).includes(menu.name)} onToggle={() => toggleVegMenu(menuTab, menu.name)} />
                    ))}
                  </div>
                </div>
              )}
              {wantsNonVeg && (
                <div style={{ marginBottom:14 }}>
                  <label style={labelStyle}>Non-veg menus (optional)</label>
                  <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:14 }}>
                    {NONVEG_MENUS.map(menu => (
                      <MenuCard key={menu.name} menu={menu} selected={(form.vegMenus.nonveg || []).includes(menu.name)} onToggle={() => toggleVegMenu("nonveg", menu.name)} />
                    ))}
                  </div>
                  <div id="nv-extras-label" style={labelStyle}>Add more non-veg items (optional)</div>
                  <p style={{ fontSize:13, color:MUTED, margin:"0 0 10px" }}>Pick any items you want on top of the menu, or to build your own.</p>
                  <div role="group" aria-labelledby="nv-extras-label" style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
                    {NONVEG_EXTRAS.map(item => (
                      <RadioPill key={item} small label={item} selected={(form.vegMenus.nonveg_extras || []).includes(item)} onClick={() => toggleVegMenu("nonveg_extras", item)} />
                    ))}
                  </div>
                </div>
              )}
              {food && food !== "none" && <p style={{ fontSize:13, color:MUTED, margin:"10px 0 0" }}>Minimum 300 plates for catering. We'll confirm the final menu with you.</p>}
            </Section>

            <label htmlFor="f-notes" style={{ ...labelStyle, marginTop:8 }}>Anything we should know? (optional)</label>
            <textarea id="f-notes" value={form.notes} onChange={e => set("notes",e.target.value)}
              placeholder="Theme ideas, timings, Jain food, special requests…"
              style={{ width:"100%", border:`1.5px solid ${LINE}`, borderRadius:10, padding:"12px 14px", fontSize:16, color:INK, minHeight:96, resize:"vertical", outline:"none", fontFamily:"inherit", boxSizing:"border-box", background:"#fff" }} />
          </div>
        )}

        {step === 4 && (
          <div>
            <StepTitle title="Check and send" sub="Tap Edit to change anything." />
            <ReviewCard label="Event" onEdit={() => goTo(0)}>
              <ReviewRow k="Celebration" v={eventLabel} />
              {PKG && <ReviewRow k="Package" v={PKG_NAME} />}
              {form.personName && <ReviewRow k="For" v={form.personName} />}
            </ReviewCard>
            <ReviewCard label="Your details" onEdit={() => goTo(1)}>
              <ReviewRow k="Name" v={form.name} />
              <ReviewRow k="WhatsApp" v={form.phone} />
              <ReviewRow k="Date" v={prettyDate} />
              {form.multiDay && form.schedule.trim() && <ReviewRow k="Schedule" v={form.schedule.trim()} />}
              <ReviewRow k="Location" v={form.location} />
            </ReviewCard>
            <ReviewCard label="Venue and budget" onEdit={() => goTo(2)}>
              <ReviewRow k="Venue" v={venueLabel} />
              {form.venueNote && <ReviewRow k="Venue name" v={form.venueNote} />}
              <ReviewRow k="Budget" v={budgetDisplay} />
            </ReviewCard>
            <ReviewCard label="Services &amp; food" onEdit={() => goTo(3)}>
              <ReviewRow k="Services" v={totalSelected ? `${totalSelected} selected` : "Suggest for me"} />
              <ReviewRow k="Food" v={food === "none" ? "Not needed" : food === "both" ? "Veg and non-veg" : food === "veg" ? "Veg" : food === "nonveg" ? "Non-veg" : "Not decided"} />
              {MEALS.map(([id, label]) => {
                const v = parseInt(form.mealCounts[id].veg, 10) || 0, nv = parseInt(form.mealCounts[id].nonveg, 10) || 0;
                return (v || nv) ? <ReviewRow key={id} k={label} v={[v ? `Veg ${v}` : "", nv ? `Non-veg ${nv}` : ""].filter(Boolean).join(", ") + " guests"} /> : null;
              })}
              {needGifts && form.giftCount && <ReviewRow k="Return gifts" v={form.giftCount} />}
              {needInvites && form.inviteCount && <ReviewRow k="Printed invitations" v={form.inviteCount} />}
              {vegMenuCount > 0 && <ReviewRow k="Veg menus" v={`${vegMenuCount} chosen`} />}
              {(form.vegMenus.nonveg || []).length > 0 && <ReviewRow k="Non-veg menu" v={form.vegMenus.nonveg.join(", ")} />}
              {(form.vegMenus.nonveg_extras || []).length > 0 && <ReviewRow k="Extra non-veg" v={`${form.vegMenus.nonveg_extras.length} items`} />}
              {form.notes && <ReviewRow k="Notes" v={form.notes} />}
            </ReviewCard>
            {saveError && (
              <div role="alert" style={{ background:"#FDECEA", border:"1px solid #F5C6C2", borderRadius:12, padding:"14px 16px", marginBottom:12, fontSize:15, color:"#B3261E", lineHeight:1.6 }}>
                {saveError}
                <div style={{ marginTop:10 }}>
                  <button onClick={() => buildWhatsApp(true)} disabled={saving}
                    style={{ background:"#fff", border:"1.5px solid #B3261E", color:"#B3261E", borderRadius:10, padding:"10px 14px", fontSize:14, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
                    Send on WhatsApp anyway
                  </button>
                </div>
              </div>
            )}
            <p style={{ fontSize:14, color:MUTED, lineHeight:1.6, margin:"4px 0 0" }}>Confirming saves your request with MAXX Events. WhatsApp then opens so you can also send the details to +91 87786 67396.</p>
          </div>
        )}
      </div>

      {/* BOTTOM ACTION BAR */}
      <div style={{ position:"fixed", left:0, right:0, bottom:0, zIndex:30, background:"rgba(251,248,242,.97)", borderTop:`1px solid ${LINE}`, padding:"10px 18px calc(10px + env(safe-area-inset-bottom))" }}>
        <div style={{ maxWidth:560, margin:"0 auto" }}>
          {step < steps.length - 1 && !canNext() && step > 0 && (
            <div style={{ fontSize:13, color:MUTED, marginBottom:6, textAlign:"center" }}>{missing()}</div>
          )}
          <div style={{ display:"flex", gap:10 }}>
            {step > 0 && (
              <button type="button" onClick={() => goTo(step - 1)}
                style={{ flex:"0 0 auto", background:"#fff", border:`1.5px solid ${LINE}`, color:INK, borderRadius:12, padding:"0 18px", minHeight:52, fontSize:15, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
                Back
              </button>
            )}
            {step < steps.length - 1 && (
              <button type="button" aria-disabled={!canNext()} onClick={goNext}
                style={{ flex:1, background:canNext() ? MAROON : "#D9C7AE", color:canNext() ? "#fff" : MUTED, border:"none", borderRadius:12, minHeight:52, fontSize:16, fontWeight:600, cursor:canNext() ? "pointer" : "not-allowed", fontFamily:"inherit" }}>
                Continue
              </button>
            )}
            {step === steps.length - 1 && (
              <button type="button" onClick={() => buildWhatsApp(false)} disabled={saving}
                style={{ flex:1, background:"#0F7B45", border:"none", borderRadius:12, minHeight:52, fontSize:16, fontWeight:700, color:"#fff", cursor:"pointer", fontFamily:"inherit", opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving your request…" : (editing ? "Update My Request" : "Confirm My Request")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
