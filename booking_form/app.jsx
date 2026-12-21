/* Source for app.js. Edit this file, then run: npm run build:form */
const { useState, useRef } = React;

const GOLD = "#E0BE7A"; // light temple gold: used on maroon
const NAVY = "#5B1020";
const NAVY2 = "#3E0A15";
const WA_NUMBER = "918778667396";
const SHEETS_URL = "https://script.google.com/macros/s/AKfycbxRPtvhaNhVA3w24b3lu2cf4dVxij_GxPCByX737xrulo1xyec2x9ntyRiZjSLMHcy4/exec";
const VEG_MENUS = window.VEG_MENUS || {};
const MENU_CATEGORIES = window.MENU_CATEGORIES || [];

const emptyVegMenus = () => ({ breakfast: [], lunch: [], dinner: [] });

function totalVegMenusSelected(vegMenus) {
  return Object.values(vegMenus || {}).flat().length;
}

function formatVegMenusText(vegMenus) {
  return MENU_CATEGORIES.map(cat => {
    const sel = (vegMenus || {})[cat.id] || [];
    if (!sel.length) return null;
    return `${cat.icon} ${cat.label}: ${sel.join(", ")}`;
  }).filter(Boolean).join(" | ");
}

function hasVegCatering(form) {
  return !!form.vegCount;
}

function hasNonVegCatering(form) {
  return !!form.nonVegCount;
}

function formatFoodWhatsAppBlock(form, vegMenuCount) {
  const lines = [];
  if (hasVegCatering(form, vegMenuCount)) {
    lines.push(`🥦 Veg Guests   : ${form.vegCount}`);
    MENU_CATEGORIES.forEach(cat => {
      const sel = (form.vegMenus || {})[cat.id] || [];
      if (sel.length) lines.push(`   ${cat.icon} ${cat.label}: ${sel.join(", ")}`);
    });
  }
  if (hasNonVegCatering(form)) {
    lines.push(`🍖 Non-Veg      : ${form.nonVegCount}`);
    lines.push(`   (Non-veg menu — MAXX team will confirm options)`);
  }
  if (!lines.length) lines.push("  Not specified");
  return lines.join("\n");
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

const steps = ["Event", "Your details", "Venue & budget", "Extras", "Confirm"];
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
      <span style={{ color:INK, fontWeight:600, textAlign:"right" }}>{v}</span>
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

function PackageCard() {
  const [open, setOpen] = useState(true);
  if (!PKG) return null;
  return (
    <div style={{ background:"#fff", border:`1.5px solid ${TEMPLE}`, borderRadius:14, marginBottom:22, overflow:"hidden" }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ width:"100%", display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, background:MAROON, color:"#fff", border:0, padding:"14px 16px", cursor:"pointer", fontFamily:"inherit", textAlign:"left" }}>
        <span>
          <span style={{ display:"block", fontFamily:"Marcellus,Georgia,serif", fontSize:22 }}>{PKG_NAME} package</span>
          <span style={{ display:"block", fontSize:14, color:"#EBD9C2" }}>{PKG.price ? "Starting from " + PKG.price + "+" : "Priced after a free consultation"}</span>
        </span>
        <span aria-hidden="true" style={{ fontSize:22, color:GOLD }}>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div style={{ padding:"14px 16px 16px" }}>
          <div style={{ fontSize:14, fontWeight:600, color:INK, marginBottom:6 }}>What's included ({PKG.items.length})</div>
          <ul style={{ margin:0, paddingLeft:18, color:INK, fontSize:15, lineHeight:1.7 }}>
            {PKG.items.map(i => <li key={i}>{i}</li>)}
          </ul>
          {PKG.extras && PKG.extras.length > 0 && (
            <>
              <div style={{ fontSize:14, fontWeight:600, color:INK, margin:"12px 0 6px" }}>Also available, charged separately</div>
              <ul style={{ margin:0, paddingLeft:18, color:MUTED, fontSize:14, lineHeight:1.7 }}>
                {PKG.extras.map(i => <li key={i}>{i}</li>)}
              </ul>
            </>
          )}
          <p style={{ fontSize:13, color:MUTED, margin:"12px 0 0" }}>Starting price only. The final amount depends on customisation, guest count, location and date. Fill in the steps below to get your exact quote.</p>
        </div>
      )}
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
  });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  // Draft capture: the lead is saved as "Incomplete" after each step so a customer who
  // leaves before the final Confirm is not lost. The token lives only in this browser tab.
  const draftToken = useRef((() => { try { return sessionStorage.getItem("maxx_draft") || null; } catch (_) { return null; } })());
  const draftChain = useRef(Promise.resolve());
  const [saveError, setSaveError] = useState("");
  const [waUrl, setWaUrl] = useState("");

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
    if (m.includes("rate_limited")) return "Too many requests from this number. Please try again later or call us on +91 87786 67396.";
    return "We could not save your request right now. Please check your internet and try again.";
  };

  // skipDb = true only for the "send on WhatsApp anyway" fallback when saving failed.
  const buildWhatsApp = async (skipDb) => {
    if (saving) return;
    setSaving(true);
    setSaveError("");

    // Open a blank tab NOW (inside the tap) so phone/browser popup blockers allow it.
    // It is pointed at WhatsApp once the request is saved.
    let popup = null;
    try { popup = window.open("", "_blank"); } catch (e) { popup = null; }

    const selectedEvent = EVENT_TYPES.find(e => e.id === form.eventType);
    const selectedVenue = VENUE_TYPES.find(v => v.id === form.venueType);
    const bookerData = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      personName: form.personName || "",
      eventType: selectedEvent?.label || form.eventType,
      date: form.date,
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
    if (skipDb) {
      code = "MXW-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    } else {
      try {
        const saved = await window.MaxxLeads.createPublicLead(bookerData, draftToken.current);
        code = saved && saved.quote_code;
        if (!code) throw new Error("No reference returned");
        draftToken.current = null;
        try { sessionStorage.removeItem("maxx_draft"); } catch (_) {}
      } catch (e) {
        console.error("Failed to save lead to Supabase:", e);
        if (popup) { try { popup.close(); } catch (_) {} }
        setSaveError(friendlyError(e));
        setSaving(false);
        return;
      }
    }

    const personLabel =
      form.eventType === "puberty" ? "Girl's Name" :
      form.eventType === "wedding" ? "Bride / Groom Name" :
      form.eventType === "birthday" ? "Birthday Person" : "Person's Name";

    const servicesBlock = Object.entries(form.selected)
      .filter(([, items]) => items.length > 0)
      .map(([cat, items]) => `  ${cat}\n${items.map(i => `    ➤ ${i}`).join("\n")}`)
      .join("\n\n");

    const msg = [
      `╔══════════════════════════╗`,
      `      🌟 MAXX EVENTS 🌟`,
      `      New Quote Request`,
      `╚══════════════════════════╝`,
      ``,
      `🔖 *Quote Code  : ${code}*`,
      ``,
      `📋 *CLIENT DETAILS*`,
      `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
      `👤 Name         : ${form.name}`,
      `📱 WhatsApp     : ${form.phone}`,
      `🎂 ${personLabel.padEnd(14)}: ${form.personName || "—"}`,
      ``,
      `📅 *EVENT INFO*`,
      `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
      `🎊 Event Type   : ${selectedEvent?.label || form.eventType}`,
      `📅 Event Date   : ${form.date}`,
      `📍 Location     : ${form.location}`,
      `🏛️ Venue Type   : ${selectedVenue?.label || form.venueType}`,
      form.venueNote ? `🏠 Venue Name   : ${form.venueNote}` : null,
      `💰 Budget       : ${budgetDisplay}`,
      ``,
      `✅ *SELECTED SERVICES* (${totalSelected} items)`,
      `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
      servicesBlock || "  No services selected",
      ``,
      `🍽️ *CATERING & MENUS*`,
      `┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄`,
      formatFoodWhatsAppBlock(form, vegMenuCount),
      form.notes ? `\n📝 *SPECIAL NOTES*\n┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄\n${form.notes}` : null,
      ``,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `_Sent via MAXX Events Booking Form_`,
    ].filter(v => v !== null).join("\n");

    // 2) Backup copy to the Google Sheet (write-only, fire and forget).
    if (SHEETS_URL && !skipDb) {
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
    if (popup) { try { popup.location.href = url; } catch (_) { window.open(url, "_blank"); } }
    setSubmitted(true);
    setSaving(false);
  };

  // reachedStep = 1-based number of the step the customer is about to open (Event=1 ... Review=6)
  const saveDraft = (reachedStep) => {
    if (!window.MaxxLeads || !window.MaxxLeads.saveDraft) return;
    if (form.name.trim().length < 2 || !window.MaxxLeads.isValidPhone(form.phone)) return;
    const selectedEvent = EVENT_TYPES.find(e => e.id === form.eventType);
    const selectedVenue = VENUE_TYPES.find(v => v.id === form.venueType);
    const data = {
      name: form.name.trim(), phone: form.phone.trim(), personName: form.personName || "",
      eventType: selectedEvent?.label || form.eventType, date: form.date, location: form.location,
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

  const [openSec, setOpenSec] = useState({ services:false, food:false });
  const [showPerson, setShowPerson] = useState(false);
  const [food, setFood] = useState(""); // "", "none", "veg", "nonveg", "both"
  const wantsVeg = food === "veg" || food === "both";
  const wantsNonVeg = food === "nonveg" || food === "both";

  const chooseFood = (v) => {
    setFood(v);
    setForm(f => ({ ...f,
      vegCount: (v === "veg" || v === "both") ? f.vegCount : "",
      vegMenus: (v === "veg" || v === "both") ? f.vegMenus : emptyVegMenus(),
      nonVegCount: (v === "nonveg" || v === "both") ? f.nonVegCount : "" }));
  };

  const detailsOk = form.name.trim().length >= 2 && window.MaxxLeads.isValidPhone(form.phone) && form.date && form.location.trim();
  const budgetOk = form.budget && (form.budget !== "₹15,00,000+" || form.customBudget.trim());
  const foodOk = (!wantsVeg || !!form.vegCount) && (!wantsNonVeg || !!form.nonVegCount);

  const canNext = () => {
    if (step === 0) return !!form.eventType;
    if (step === 1) return !!detailsOk;
    if (step === 2) return !!form.venueType && !!budgetOk;
    if (step === 3) return foodOk;
    return true;
  };
  const missing = () => {
    if (step === 0) return "Choose your event to continue.";
    if (step === 1) {
      if (form.name.trim().length < 2) return "Add your name.";
      if (!window.MaxxLeads.isValidPhone(form.phone)) return "Add a valid WhatsApp number.";
      if (!form.date) return "Pick the event date.";
      if (!form.location.trim()) return "Add the city or location.";
    }
    if (step === 2) return !form.venueType ? "Choose a venue type." : "Choose a budget range.";
    if (step === 3) return "Pick the guest count for the food you chose.";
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
  const prettyDate = form.date ? new Date(form.date + "T00:00:00").toLocaleDateString("en-IN", { day:"numeric", month:"short", year:"numeric" }) : "—";

  if (submitted) {
    return (
      <div style={{ minHeight:"100vh", background:PAPER, display:"flex", alignItems:"center", justifyContent:"center", padding:20 }}>
        <div style={{ background:"#fff", border:`1px solid ${LINE}`, borderRadius:16, padding:"32px 24px", textAlign:"center", maxWidth:420, width:"100%" }}>
          <div style={{ width:64, height:64, borderRadius:"50%", background:"#E7F3EC", color:"#0F7B45", display:"grid", placeItems:"center", fontSize:30, margin:"0 auto 14px" }}>✓</div>
          <h1 style={{ fontFamily:"Marcellus,Georgia,serif", fontWeight:400, fontSize:28, color:MAROON, margin:"0 0 8px" }}>Request sent</h1>
          <p style={{ color:MUTED, fontSize:15, lineHeight:1.6, margin:"0 0 18px" }}>
            Thank you, {form.name.split(" ")[0]}. We have your request and will reply on WhatsApp within 2 hours with your package price.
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
          <button onClick={() => { setSubmitted(false); setSaveError(""); setWaUrl(""); setStep(0); setFood(""); setMenuTab("breakfast"); setForm({ name:"",phone:"",personName:"",date:"",location:"",budget:"",venueType:"",venueNote:"",eventType:"",selected:{},vegMenus:emptyVegMenus(),nonVegCount:"",vegCount:"",notes:"",customBudget:"",quoteCode:"" }); }}
            style={{ background:"none", color:MAROON, border:`1.5px solid ${MAROON}`, borderRadius:12, padding:"12px 24px", fontSize:15, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
            Start a new enquiry
          </button>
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
            <Field label="Your name" value={form.name} onChange={v => set("name",v)} placeholder="Full name" autoComplete="name" />
            <Field label="WhatsApp number" value={form.phone} onChange={v => set("phone",v)} placeholder="+91 98765 43210" type="tel" inputMode="tel" autoComplete="tel"
              error={form.phone.trim() && !window.MaxxLeads.isValidPhone(form.phone) ? "Enter a 10-digit mobile number, or include the country code." : ""} />
            <Field label="Event date" value={form.date} onChange={v => set("date",v)} type="date" />
            <Field label="City or location" value={form.location} onChange={v => set("location",v)} placeholder="e.g. Chengalpet, Chennai" autoComplete="address-level2" />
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
            <StepTitle title="Anything else?" sub="All optional. Skip this and we will suggest the right services on WhatsApp." />

            <Section title="Services" open={openSec.services} onToggle={() => setOpenSec(o => ({ ...o, services: !o.services }))}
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

            <Section title="Food and catering" open={openSec.food} onToggle={() => setOpenSec(o => ({ ...o, food: !o.food }))}
              summary={food === "veg" ? `Veg${form.vegCount ? ", " + form.vegCount + " guests" : ""}` : food === "nonveg" ? `Non-veg${form.nonVegCount ? ", " + form.nonVegCount + " guests" : ""}` : food === "both" ? "Veg and non-veg" : food === "none" ? "Not needed" : "Do you need catering?"}>
              <div style={{ ...tileGrid, marginBottom:14 }}>
                {[["none","Not needed"],["veg","Veg"],["nonveg","Non-Veg"],["both","Both"]].map(([id,l]) =>
                  <Tile key={id} compact label={l} selected={food===id} onClick={() => chooseFood(id)} />)}
              </div>
              {wantsVeg && (
                <div style={{ marginBottom:14 }}>
                  <label style={labelStyle}>Veg guests</label>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:12 }}>
                    {FOOD_COUNTS.map(c => <RadioPill key={"v"+c} small label={c} selected={form.vegCount===c} onClick={() => set("vegCount",c)} />)}
                  </div>
                  <label style={labelStyle}>Veg menus (optional)</label>
                  <div style={{ display:"flex", gap:8, marginBottom:10, flexWrap:"wrap" }}>
                    {MENU_CATEGORIES.map(cat => (
                      <RadioPill key={cat.id} small selected={menuTab===cat.id} onClick={() => setMenuTab(cat.id)}
                        label={`${cat.label}${(form.vegMenus[cat.id] || []).length ? " (" + form.vegMenus[cat.id].length + ")" : ""}`} />
                    ))}
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                    {((window.VEG_MENUS || VEG_MENUS)[menuTab] || []).map(menu => (
                      <MenuCard key={menu.name} menu={menu} selected={(form.vegMenus[menuTab] || []).includes(menu.name)} onToggle={() => toggleVegMenu(menuTab, menu.name)} />
                    ))}
                  </div>
                </div>
              )}
              {wantsNonVeg && (
                <div style={{ marginBottom:6 }}>
                  <label style={labelStyle}>Non-veg guests</label>
                  <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:8 }}>
                    {FOOD_COUNTS.map(c => <RadioPill key={"nv"+c} small label={c} selected={form.nonVegCount===c} onClick={() => set("nonVegCount",c)} />)}
                  </div>
                  <p style={{ fontSize:13, color:MUTED, margin:0 }}>We share non-veg menu options on WhatsApp.</p>
                </div>
              )}
              {food && food !== "none" && <p style={{ fontSize:13, color:MUTED, margin:"10px 0 0" }}>Catering from ₹150 veg and ₹200 non-veg per plate. Minimum 300 plates.</p>}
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
              <ReviewRow k="Location" v={form.location} />
            </ReviewCard>
            <ReviewCard label="Venue and budget" onEdit={() => goTo(2)}>
              <ReviewRow k="Venue" v={venueLabel} />
              {form.venueNote && <ReviewRow k="Venue name" v={form.venueNote} />}
              <ReviewRow k="Budget" v={budgetDisplay} />
            </ReviewCard>
            <ReviewCard label="Extras" onEdit={() => goTo(3)}>
              <ReviewRow k="Services" v={totalSelected ? `${totalSelected} selected` : "Suggest for me"} />
              <ReviewRow k="Food" v={hasVeg && hasNonVeg ? `Veg ${form.vegCount}, non-veg ${form.nonVegCount}` : hasVeg ? `Veg, ${form.vegCount}` : hasNonVeg ? `Non-veg, ${form.nonVegCount}` : (food === "none" ? "Not needed" : "Not decided")} />
              {vegMenuCount > 0 && <ReviewRow k="Veg menus" v={`${vegMenuCount} chosen`} />}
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
                {step === 3 && !totalSelected && !food && !form.notes ? "Skip, I'll discuss on a call" : "Continue"}
              </button>
            )}
            {step === steps.length - 1 && (
              <button type="button" onClick={() => buildWhatsApp(false)} disabled={saving}
                style={{ flex:1, background:"#0F7B45", border:"none", borderRadius:12, minHeight:52, fontSize:16, fontWeight:700, color:"#fff", cursor:"pointer", fontFamily:"inherit", opacity: saving ? 0.7 : 1 }}>
                {saving ? "Saving your request…" : "Confirm My Request"}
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
