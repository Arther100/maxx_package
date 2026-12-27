// Quotation builder (admin only), client quote link, rate card page.
const { test, expect } = require('@playwright/test');
const { signInAsAdmin, blockLiveServices, collectErrors, sampleLeads } = require('./helpers');

const LEAD_ID = '11111111-2222-4333-8444-555555555555';
const TOKEN = 'a'.repeat(64);

function rates() {
  const r = (id, category, name, unit, rate, extra = {}) => ({ id, kind: 'service', category, name, unit, rate, low: rate / 2, high: rate * 2, active: true, ...extra });
  return [
    r('r1', 'Decoration', 'Stage / Mandap decoration – Small hall (under 300 guests)', 'Event', 25000, { form_service: 'Stage / Mandap Decoration', tier: 'small' }),
    r('r2', 'Decoration', 'Stage / Mandap decoration – Medium hall (300–700)', 'Event', 50000, { form_service: 'Stage / Mandap Decoration', tier: 'medium' }),
    r('r3', 'Decoration', 'Stage / Mandap decoration – Large hall (700+)', 'Event', 100000, { form_service: 'Stage / Mandap Decoration', tier: 'large' }),
    r('r4', 'Decoration', 'Backdrop decoration', 'Event', 15000, { form_service: 'Backdrop Decoration' }),
    r('r5', 'Photography & Video', 'Candid photography', 'Day', 25000, { form_service: 'Candid Photography' }),
    r('r6', 'Catering & Food', 'Lunch – veg (basic menu)', 'Plate', 150),
    r('r7', 'Catering & Food', 'Dinner – veg', 'Plate', 220),
    r('r8', 'Catering & Food', 'Lunch / dinner – non-veg (basic)', 'Plate', 300),
    r('r9', 'Gifts & Thambulam', 'Return gift bag (bag only)', 'Piece', 25, { form_service: 'Return Gift Bags' }),
    { id: 'm1', kind: 'menu', category: 'Menus – Biryani Collection', name: 'Biryani 2', unit: 'Plate', rate: 380, dishes: 'Dindigul mutton biryani, Chicken 65', active: true },
    { id: 'm2', kind: 'menu', category: 'Menus – Biryani packages', name: 'Chicken Biryani Menu', unit: 'Plate', rate: 250, low: 123, notes: 'Our cost ₹123/plate', dishes: 'Chicken Biryani, Chicken 65', active: true },
    { id: 'm3', kind: 'menu', category: 'Menus – Biryani packages', name: 'Veg Biryani Menu', unit: 'Plate', rate: 200, low: 99, dishes: 'Veg Biryani, Gobi 65', active: true },
    { id: 'm4', kind: 'menu', category: 'Menus – Non-veg add-ons', name: 'Fish Fry (add-on)', unit: 'Plate', rate: 90, active: true },
  ];
}
const BUSINESS = {
  name: 'MAXX Events & Planners', tagline: 'Wedding & event planners', phones: ['+91 87786 67396', '+91 63696 87944'],
  whatsapp: '918778667396', email: 'hello@maxx.test', website: 'maxxeventsplanners.in', instagram: '@maxxeventsplanners',
  address: 'Madurai, Tamil Nadu', validity_days: 15, advance_percent: 40, terms: ['40% advance confirms your date.'],
};
function lead(extra = {}) {
  return {
    id: LEAD_ID, organization_id: 'org-1', quote_code: 'MX261227-AB12', name: 'Rahul Kumar', phone: '9876543210', phone_e164: '919876543210',
    event_type: 'wedding', event_date: '2027-06-06', event_end_date: '2027-06-07', event_schedule: '6 June: Reception\n7 June: Wedding',
    location: 'Madurai', venue_note: 'Sri Murugan Mahal', status: 'New',
    services: { '🎀 Decoration': ['Stage / Mandap Decoration', 'Backdrop Decoration'], '📸 Photography & Video': ['Candid Photography'], '🍽️ Catering & Food': ['Veg Catering', 'Non-Veg Catering'], '🎁 Gifts & Thambulam': ['Return Gift Bags'] },
    meal_counts: { lunch: { veg: 400, nonveg: 0 }, dinner: { veg: 800, nonveg: 200 } },
    extra_counts: { return_gifts: 500 }, veg_menus: { lunch: ['Lunch 5'] },
    ...extra,
  };
}

async function openBuilder(page, { role = 'superadmin', saved = null, onSave, leadExtra = {} } = {}) {
  let version = saved ? saved.version : 0;
  const session = await signInAsAdmin(page, {
    role,
    rpc: (name, body) => {
      if (name === 'admin_quote_rate_card') return { items: rates(), business: BUSINESS };
      if (name === 'admin_get_lead_quote') return { lead: lead(leadExtra), quote: saved };
      if (name === 'admin_save_lead_quote') {
        version += 1;
        if (onSave) onSave(body);
        return { version, share_token: TOKEN, status: body.p_send ? 'sent' : 'draft', updated_at: new Date().toISOString(), total: body.p_quote.total };
      }
      return null;
    },
  });
  await page.goto('/admin/quote.html?lead=' + LEAD_ID);
  return session;
}

test('builds a draft from what the client picked, priced for the hall size and guest counts', async ({ page }) => {
  const errors = collectErrors(page);
  await openBuilder(page);
  await expect(page.locator('#title')).toContainText('Rahul Kumar');
  // 1000 guests at dinner → large hall stage.
  await expect(page.locator('.ln-name').first()).toHaveValue(/Large hall/);
  const names = await page.locator('.ln-name').evaluateAll((els) => els.map((e) => e.value));
  expect(names).toEqual(expect.arrayContaining(['Backdrop decoration', 'Candid photography', 'Lunch – veg (basic menu)', 'Dinner – veg', 'Dinner – non-veg (basic)', 'Return gift bag (bag only)']));
  // Candid for 2 days, return gifts 500, dinner veg 800 plates.
  const qty = (n) => page.locator('.ln', { has: page.locator(`.ln-name[value="${n}"]`) }).locator('[data-f="qty"]');
  await expect(qty('Candid photography')).toHaveValue('2');
  await expect(qty('Return gift bag (bag only)')).toHaveValue('500');
  await expect(qty('Dinner – veg')).toHaveValue('800');
  // 100000 + 15000 + 50000 + 60000 + 176000 + 60000 + 12500 = 473500
  await expect(page.locator('#dockTotal')).toHaveText('₹4,73,500');
  await expect(page.locator('#ctx')).toContainText('1000 guests');
  await expect(page.locator('#ctx')).toContainText('2 days');
  expect(errors).toEqual([]);
});

test('changing a price or removing an item updates the total and the preview', async ({ page }) => {
  await openBuilder(page);
  const row = page.locator('.ln', { has: page.locator('.ln-name[value="Backdrop decoration"]') });
  await row.locator('[data-f="rate"]').fill('20000');
  await expect(page.locator('#dockTotal')).toHaveText('₹4,78,500');
  await page.locator('.ln', { has: page.locator('.ln-name[value="Candid photography"]') }).locator('.ln-del').click();
  await expect(page.locator('#dockTotal')).toHaveText('₹4,28,500');
  await page.locator('#disc').fill('28500');
  await expect(page.locator('#dockTotal')).toHaveText('₹4,00,000');
  if (await page.locator('[data-view="preview"]').isVisible()) await page.locator('[data-view="preview"]').click();
  await expect(page.locator('#preview .q-total')).toContainText('₹4,00,000');
  await expect(page.locator('#preview')).not.toContainText('Candid photography');
});

test('a menu from the rate card can be added', async ({ page }) => {
  await openBuilder(page);
  await page.locator('#addSel').selectOption('m1');
  await page.locator('#addBtn').click();
  const row = page.locator('.ln', { has: page.locator('.ln-name[value="Biryani 2"]') });
  await expect(row.locator('[data-f="qty"]')).toHaveValue('1000');
  await expect(row.locator('.ln-desc')).toHaveValue(/Dindigul mutton biryani/);
});

test('templates change only the look; the quote lines stay the same', async ({ page }) => {
  const saves = [];
  await openBuilder(page, { onSave: (b) => saves.push(b) });
  if (await page.locator('[data-view="preview"]').isVisible()) await page.locator('[data-view="preview"]').click();
  const linesBefore = await page.locator('#preview .q-line').allTextContents();
  for (const t of ['ivory', 'temple', 'noir', 'classic', 'royal']) {
    await page.locator(`[data-tpl="${t}"]`).click();
    await expect(page.locator('#preview .q-doc')).toHaveClass(new RegExp('q-' + t));
    expect(await page.locator('#preview .q-line').allTextContents()).toEqual(linesBefore);
  }
  await page.locator('[data-tpl="temple"]').click();
  await page.locator('#saveBtn').click();
  await expect(page.locator('#savedNote')).toHaveText('Saved v1');
  expect(saves[0].p_quote.template).toBe('temple');
  expect(saves[0].p_send).toBe(false);
  expect(saves[0].p_quote.items.length).toBe(7);
});

test('the preview shows MAXX contact details, the event and the client', async ({ page }) => {
  await openBuilder(page);
  if (await page.locator('[data-view="preview"]').isVisible()) await page.locator('[data-view="preview"]').click();
  const doc = page.locator('#preview .q-doc');
  for (const t of ['MAXX Events & Planners', '+91 87786 67396', '+91 63696 87944', 'hello@maxx.test', 'maxxeventsplanners.in', '@maxxeventsplanners', 'Rahul Kumar', 'Sri Murugan Mahal', '7 June: Wedding', 'Advance to confirm (40%)', '40% advance confirms your date.']) {
    await expect(doc).toContainText(t);
  }
  await expect(doc).not.toContainText('market');
});

test('send saves the quote as sent and opens WhatsApp to the client with the link', async ({ page, context }) => {
  const saves = [];
  await openBuilder(page, { onSave: (b) => saves.push(b) });
  const popup = context.waitForEvent('page');
  await page.locator('#sendBtn').click();
  const wa = await popup;
  await wa.waitForURL(/wa\.me/);
  const url = decodeURIComponent(wa.url());
  expect(url).toContain('wa.me/919876543210');
  expect(url).toContain('/quote/?t=' + TOKEN);
  expect(url).toContain('Total: *₹4,73,500*');
  expect(saves[0].p_send).toBe(true);
});

test('a saved quote opens as saved, not rebuilt', async ({ page }) => {
  await openBuilder(page, { saved: { version: 3, share_token: TOKEN, status: 'sent', sent_at: '2026-12-27T08:00:00Z', updated_at: '2026-12-27T08:00:00Z', template: 'noir',
    items: [{ k: 'x1', cat: 'Decoration', name: 'Custom stage', unit: 'Event', qty: 1, rate: 90000, desc: '' }], options: { discountType: 'amount', discount: 0, showPrices: true } } });
  await expect(page.locator('.ln-name')).toHaveCount(1);
  await expect(page.locator('#dockTotal')).toHaveText('₹90,000');
  await expect(page.locator('[data-tpl="noir"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#draftNote')).toContainText('v3');
});

test('managers and ops admins cannot open quotations', async ({ page }) => {
  await openBuilder(page, { role: 'opsadmin' });
  await expect(page.locator('#errorBox')).toContainText('only visible to the owner');
  await expect(page.locator('#app')).toBeHidden();
});

test('client link shows the saved quote in its template, without market prices', async ({ page }) => {
  const errors = collectErrors(page);
  await blockLiveServices(page, {
    onRpc: (name, body) => name === 'get_public_quote' && body.p_token === TOKEN ? {
      business: BUSINESS,
      lead: { quote_code: 'MX261227-AB12', name: 'Rahul Kumar', event_type: 'wedding', event_date: '2027-06-06', location: 'Madurai' },
      quote: { version: 2, template: 'ivory', updated_at: '2026-12-27T08:00:00Z', subtotal: 100000, total: 100000,
        items: [{ k: 'a', cat: 'Decoration', name: 'Stage decoration', unit: 'Event', qty: 1, rate: 100000 }], options: { showPrices: false } },
    } : null,
  });
  await page.goto('/quote/?t=' + TOKEN);
  await expect(page.locator('.q-doc')).toHaveClass(/q-ivory/);
  await expect(page.locator('.q-doc')).toContainText('MX261227-AB12-v2');
  await expect(page.locator('.q-doc')).toContainText('Decoration total');
  await expect(page.locator('.q-total')).toContainText('₹1,00,000');
  await expect(page.locator('.q-rate')).toHaveCount(0);
  await expect(page.locator('#waBtn')).toHaveAttribute('href', /wa\.me\/918778667396/);
  expect(errors).toEqual([]);
});

test('a broken client link explains itself', async ({ page }) => {
  await blockLiveServices(page);
  await page.goto('/quote/?t=short');
  await expect(page.locator('h1')).toHaveText("Can't open this quotation");
});

test('lead drawer links to the quotation for the owner only', async ({ page }) => {
  await signInAsAdmin(page, { role: 'superadmin' });
  await page.goto('/bookers-details.html');
  await page.locator('.lead', { hasText: 'Ravi Waiting' }).first().click();
  await expect(page.locator('#quoteLink')).toHaveAttribute('href', 'admin/quote.html?lead=l4');
});

test('ops admins do not see the quotation section', async ({ page }) => {
  await signInAsAdmin(page, { role: 'opsadmin' });
  await page.goto('/bookers-details.html');
  await page.locator('.lead', { hasText: 'Ravi Waiting' }).first().click();
  await expect(page.locator('#drawer')).toContainText('Client edit link');
  await expect(page.locator('#quoteLink')).toHaveCount(0);
});

test('rate card saves a changed price and the business email', async ({ page }) => {
  const saves = [];
  await signInAsAdmin(page, {
    role: 'superadmin',
    rpc: (name, body) => {
      if (name === 'admin_quote_rate_card') return { items: rates(), business: BUSINESS };
      if (name.startsWith('admin_quote_save')) { saves.push({ name, body }); return 1; }
      return null;
    },
  });
  await page.goto('/admin/rates.html');
  const row = page.locator('.ri', { hasText: 'Backdrop decoration' });
  await row.locator('[data-f="rate"]').fill('18000');
  await page.locator('[data-tab="business"]').click();
  await page.locator('#bEmail').fill('bookings@maxx.test');
  await expect(page.locator('#dockNote')).toHaveText('2 unsaved changes');
  await page.locator('#saveBtn').click();
  await expect(page.locator('#dockNote')).toContainText('Saved');
  const rateSave = saves.find((s) => s.name === 'admin_quote_save_rates');
  expect(rateSave.body.p_items).toEqual([{ id: 'r4', name: 'Backdrop decoration', rate: 18000 }]);
  expect(saves.find((s) => s.name === 'admin_quote_save_business').body.p_business.email).toBe('bookings@maxx.test');
});

test('a chosen biryani menu and extra non-veg items are priced from the rate card', async ({ page }) => {
  await openBuilder(page, { leadExtra: { veg_menus: { lunch: ['Veg Biryani Menu'], nonveg: ['Chicken Biryani Menu', 'Mutton Biryani Menu'], nonveg_extras: ['Fish Fry', 'Prawn Masala'] } } });
  const line = (n) => page.locator('.ln', { has: page.locator(`.ln-name[value="${n}"]`) });
  await expect(line('Dinner – Chicken Biryani Menu').locator('[data-f="rate"]')).toHaveValue('250');
  await expect(line('Dinner – Chicken Biryani Menu').locator('[data-f="qty"]')).toHaveValue('200');
  await expect(line('Dinner – Chicken Biryani Menu').locator('.ln-hint')).toContainText('Our cost ₹123/plate');
  await expect(line('Lunch – Veg Biryani Menu').locator('[data-f="rate"]')).toHaveValue('200');
  await expect(line('Fish Fry (add-on)').locator('[data-f="qty"]')).toHaveValue('200');
  await expect(line('Prawn Masala (add-on)').locator('.ln-hint')).toContainText('No price yet');
  if (await page.locator('[data-view="preview"]').isVisible()) await page.locator('[data-view="preview"]').click();
  await expect(page.locator('#preview')).toContainText('Also asked for: Mutton Biryani Menu');
  await expect(page.locator('#preview')).not.toContainText('Our cost');
});
