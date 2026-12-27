const { test, expect } = require('@playwright/test');
const { blockLiveServices, collectErrors } = require('./helpers');

// The 5-step booking form. Supabase and Google Sheets are faked, so no test lead reaches real data.
async function fillToExtras(page, { event = /Wedding \/ Reception/, venue = /Marriage Hall/ } = {}) {
  const next = page.getByRole('button', { name: /^Continue$/ });
  await page.getByRole('button', { name: event }).click();          // picking an event moves on by itself
  await expect(page.getByPlaceholder('Full name')).toBeVisible();
  await page.getByPlaceholder('Full name').fill('Test Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
  await page.locator('input[type="date"]').fill('2027-02-14');
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Madurai');
  await next.click();
  await page.getByRole('button', { name: venue }).click();
  await page.getByRole('button', { name: /^₹/ }).first().click();
  await next.click();
  await expect(page.getByRole('heading', { name: 'Services and food' })).toBeVisible();
}

// Services and food are required: pick one service and "Not needed" for food.
async function pickMinimumExtras(page) {
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await page.getByRole('button', { name: 'Not needed', exact: true }).click();
}

test('customer can book in 5 steps, picking food and a service', async ({ page }) => {
  const errors = collectErrors(page);
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead'
      ? { id: 'test-id', quote_code: 'MX-TEST01', status: 'New' }
      : { quote_code: 'MX-DRAFT', status: 'Incomplete', token: 'draft-token' },
  });
  await page.goto('/booking_form/');
  await expect(page.getByText('Step 1 of 5')).toBeVisible();
  await fillToExtras(page);
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await expect(page.getByText(/1 selected/)).toBeVisible();
  await page.getByRole('button', { name: 'Non-Veg', exact: true }).click();
  await page.getByLabel('Dinner non-veg guests').fill('800');
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await expect(page.getByText('Step 5 of 5')).toBeVisible();
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  await expect(page.getByText('MX-TEST01')).toBeVisible({ timeout: 15000 });

  const lead = calls.find((c) => c.name === 'create_public_lead');
  expect(lead, 'lead was sent to Supabase').toBeTruthy();
  const body = JSON.stringify(lead.body);
  expect(body).toContain('Test Customer');
  expect(body).toContain('9876543210');
  expect(body).toContain('D800');
  expect(lead.body.payload.meal_counts).toEqual({ dinner: { veg: 0, nonveg: 800 } });
  expect(calls.some((c) => c.name === 'save_public_lead_draft')).toBeTruthy();
  expect(errors).toEqual([]);
});

test('services and food are required: no skip, and Continue explains what is missing', async ({ page }) => {
  await blockLiveServices(page, { onRpc: () => ({ quote_code: 'D', token: 't' }) });
  await page.goto('/booking_form/');
  await fillToExtras(page, { event: /Birthday/, venue: /Own Venue/ });
  const next = page.getByRole('button', { name: /^Continue$/ });
  await expect(page.getByRole('button', { name: /Skip/ })).toHaveCount(0);
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Pick at least one service.')).toBeVisible();
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await expect(page.getByText(/Choose a food option/)).toBeVisible();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Not needed', exact: true }).click();
  await expect(next).toHaveAttribute('aria-disabled', 'false');
});

test('Continue explains what is missing until required details are filled', async ({ page }) => {
  await blockLiveServices(page);
  await page.goto('/booking_form/');
  await page.getByRole('button', { name: /Birthday/ }).click();
  const next = page.getByRole('button', { name: /^Continue$/ });
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('Add your name.')).toBeVisible();
  await page.getByPlaceholder('Full name').fill('Test Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('123');
  await expect(page.getByText('Add a valid WhatsApp number.')).toBeVisible();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
});

test('choosing veg food requires guests for at least one meal', async ({ page }) => {
  await blockLiveServices(page, { onRpc: () => ({ quote_code: 'D', token: 't' }) });
  await page.goto('/booking_form/');
  await fillToExtras(page);
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await page.getByRole('button', { name: 'Veg', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Continue$/ })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText(/Enter guests for at least one meal/)).toBeVisible();
  await page.getByLabel('Breakfast veg guests').fill('400');
  await expect(page.getByRole('button', { name: /^Continue$/ })).toHaveAttribute('aria-disabled', 'false');
});

test('Edit on the confirm page jumps back to that step', async ({ page }) => {
  await blockLiveServices(page, { onRpc: () => ({ quote_code: 'D', token: 't' }) });
  await page.goto('/booking_form/');
  await fillToExtras(page);
  await pickMinimumExtras(page);
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: 'Edit' }).nth(1).click();
  await expect(page.getByText('Step 2 of 5')).toBeVisible();
  await expect(page.getByPlaceholder('Full name')).toHaveValue('Test Customer');
});

test('if saving fails, the customer sees a clear error and a WhatsApp fallback', async ({ page }) => {
  await blockLiveServices(page, { onRpc: () => ({ quote_code: 'MX-DRAFT', token: 't' }) });
  await page.context().route(/rest\/v1\/rpc\/create_public_lead/, (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"db down"}' }));
  await page.goto('/booking_form/');
  await fillToExtras(page, { event: /Birthday/, venue: /Own Venue/ });
  await pickMinimumExtras(page);
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  await expect(page.getByText(/could not save your request/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Send on WhatsApp anyway/ })).toBeVisible();
});

test('the lead records where the customer came from (Instagram ad link)', async ({ page }) => {
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead' ? { id: 'x', quote_code: 'MX-TEST02', status: 'New' } : { quote_code: 'D', token: 't' },
  });
  await page.goto('/index.html?utm_source=instagram&utm_medium=paid&utm_campaign=dec_wedding');
  await page.goto('/booking_form/');
  await fillToExtras(page, { event: /Birthday/ });
  await expect.poll(() => calls.find((c) => c.name === 'save_public_lead_draft')).toBeTruthy();
  const draft = calls.find((c) => c.name === 'save_public_lead_draft').body.payload;
  expect(draft.channel).toBe('meta_ad');
  expect(draft.utm.utm_campaign).toBe('dec_wedding');
});

test('channel rules classify common links correctly', async ({ page }) => {
  await blockLiveServices(page);
  await page.goto('/index.html');
  const r = await page.evaluate(() => {
    const c = window.MaxxAttribution.classify;
    return [
      c({ utm_source: 'instagram', utm_medium: 'bio' }, ''),
      c({ utm_source: 'ig', utm_medium: 'paid' }, ''),
      c({ gclid: 'x' }, ''),
      c({ ref: 'referral' }, ''),
      c({ ref: 'vendor' }, ''),
      c({}, 'https://l.instagram.com/'),
      c({}, 'https://www.google.com/'),
      c({}, ''),
    ];
  });
  expect(r).toEqual(['instagram', 'meta_ad', 'google_ad', 'referral', 'vendor', 'instagram', 'google', 'direct']);
});

test('a package card shows a taste, and its button opens the booking form with highlights only', async ({ page }) => {
  await blockLiveServices(page);
  await page.goto('/index.html');
  const gold = page.locator('.tier.featured');
  await expect(gold.locator('> ul > li')).toHaveCount(4);
  await expect(gold.locator('.tease')).toHaveAttribute('aria-hidden', 'true');
  // the blurred part holds placeholder bars, not the real inclusions
  await expect(gold.locator('.tease')).not.toContainText(/\w/);
  const src = await (await page.request.get('/index.html')).text();
  expect(src).not.toContain('Candid photography all days');
  await gold.getByRole('link', { name: 'Get a Gold quote' }).click();
  await expect(page).toHaveURL(/booking_form\/\?package=Gold/);
  await expect(page.getByText('Gold package')).toBeVisible();
  await expect(page.getByText('Plus 24 more inclusions.', { exact: false })).toBeVisible();
  // never the full list: only the 4 highlights appear
  await expect(page.getByText('Candid photography all days')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Wedding \/ Reception/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await expect(page.getByText('Step 2 of 5')).toBeVisible();
});

test('a client edit link opens the saved request and updates the same lead', async ({ page }) => {
  const token = 'b'.repeat(64);
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'get_lead_for_client_edit'
      ? { quote_code: 'MX261225-ABCD', name: 'Anitha R', phone: '9876543210', event_type: '💍 Wedding / Reception', event_date: '2027-03-10',
          location: 'Madurai', venue_type: '🏛️ Marriage Hall', budget: '₹2,00,000 – ₹3,00,000', veg_count: '', non_veg_count: '',
          notes: 'Need flowers', veg_menus: {}, services: { Decoration: ['Stage Decoration'] } }
      : name === 'client_update_lead' ? { quote_code: 'MX261225-ABCD', status: 'New' } : null,
  });
  await page.goto('/booking_form/?edit=' + token);
  await expect(page.getByText(/You are updating your request/)).toContainText('MX261225-ABCD');
  await expect(page.getByText('Step 5 of 5')).toBeVisible();
  await expect(page.getByText('Anitha R')).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).nth(1).click();
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Coimbatore');
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /Update My Request/ }).click();
  await expect(page.getByRole('heading', { name: 'Request updated' })).toBeVisible({ timeout: 15000 });
  const upd = calls.find((c) => c.name === 'client_update_lead');
  expect(upd.body.p_token).toBe(token);
  expect(upd.body.payload.location).toBe('Coimbatore');
  expect(JSON.stringify(upd.body.payload.services)).toContain('Stage Decoration');
  expect(calls.some((c) => c.name === 'create_public_lead' || c.name === 'save_public_lead_draft')).toBeFalsy();
});

test('an expired client edit link shows a friendly message', async ({ page }) => {
  await blockLiveServices(page);
  await page.context().route(/rest\/v1\/rpc\/get_lead_for_client_edit/, (r) =>
    r.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"invalid_link"}' }));
  await page.goto('/booking_form/?edit=' + 'c'.repeat(64));
  await expect(page.getByRole('heading', { name: "Can't open this link" })).toBeVisible();
  await expect(page.getByText(/not valid any more/)).toBeVisible();
});

test('a multi-day event (e.g. reception and wedding on different days) saves both dates and the schedule', async ({ page }) => {
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead' ? { id: 'x', quote_code: 'MX-MULTI', status: 'New' } : { quote_code: 'D', token: 't' },
  });
  await page.goto('/booking_form/');
  await page.getByRole('button', { name: /Wedding \/ Reception/ }).click();
  await page.getByPlaceholder('Full name').fill('Test Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
  await page.getByRole('button', { name: 'More than one day' }).click();
  await page.locator('input[type="date"]').first().fill('2027-06-06');
  const next = page.getByRole('button', { name: /^Continue$/ });
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Madurai');
  await expect(page.getByText('Pick the last day.')).toBeVisible();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.locator('input[type="date"]').nth(1).fill('2027-06-05');
  await expect(page.getByText('The last day must be after the first day.').first()).toBeVisible();
  await page.locator('input[type="date"]').nth(1).fill('2027-06-07');
  await page.locator('#f-schedule').fill('6 June evening: Reception\n7 June morning: Wedding');
  await next.click();
  await page.getByRole('button', { name: /Marriage Hall/ }).click();
  await page.getByRole('button', { name: /^₹/ }).first().click();
  await next.click();
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await page.getByRole('button', { name: 'Not needed', exact: true }).click();
  await next.click();
  await expect(page.getByText(/6 Jun 2027 to 7 Jun 2027/)).toBeVisible();
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  await expect(page.getByText('MX-MULTI')).toBeVisible({ timeout: 15000 });
  const lead = calls.find((c) => c.name === 'create_public_lead').body.payload;
  expect(lead.event_date).toBe('2027-06-06');
  expect(lead.event_end_date).toBe('2027-06-07');
  expect(lead.event_schedule).toContain('Reception');
});

test('guests can differ per meal (breakfast, lunch, dinner) for veg and non-veg', async ({ page }) => {
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead' ? { id: 'x', quote_code: 'MX-MEALS', status: 'New' } : { quote_code: 'D', token: 't' },
  });
  await page.goto('/booking_form/');
  await fillToExtras(page);
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await page.getByRole('button', { name: 'Both', exact: true }).click();
  await page.getByLabel('Breakfast veg guests').fill('400');
  await page.getByLabel('Lunch veg guests').fill('150');
  await page.getByLabel('Lunch non-veg guests').fill('50');
  await page.getByLabel('Dinner veg guests').fill('500');
  await page.getByLabel('Dinner non-veg guests').fill('300');
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await expect(page.locator('text=Dinner').locator('..')).toContainText('Veg 500, Non-veg 300 guests');
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  await expect(page.getByText('MX-MEALS')).toBeVisible({ timeout: 15000 });
  const p = calls.find((c) => c.name === 'create_public_lead').body.payload;
  expect(p.meal_counts).toEqual({ breakfast: { veg: 400, nonveg: 0 }, lunch: { veg: 150, nonveg: 50 }, dinner: { veg: 500, nonveg: 300 } });
  expect(p.veg_count).toBe('B400 L150 D500');
  expect(p.non_veg_count).toBe('L50 D300');
});

test('return gifts and printed invitations ask for a count, and the WhatsApp quote uses the new layout', async ({ page }) => {
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead' ? { id: 'x', quote_code: 'MX-QTY', status: 'New' } : { quote_code: 'D', token: 't' },
  });
  await page.goto('/booking_form/');
  await fillToExtras(page);
  const next = page.getByRole('button', { name: /^Continue$/ });
  await page.getByRole('button', { name: /Return Gift Bags/ }).click();
  await page.getByRole('button', { name: /Printed Invitation Card/ }).click();
  await page.getByRole('button', { name: 'Not needed', exact: true }).click();
  await expect(page.getByText('Enter how many return gifts / thambulam you need.')).toBeVisible();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByLabel('Return gifts / thambulam bags *').fill('500');
  await expect(page.getByText('Enter how many printed invitations you need.')).toBeVisible();
  await page.getByLabel('Printed invitations *').fill('800');
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  await next.click();
  await expect(page.locator('text=Printed invitations').locator('..')).toContainText('800');
  const waReq = page.waitForRequest(/wa\.me/);
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  const msg = decodeURIComponent(new URL((await waReq).url()).searchParams.get('text') || '');
  expect(msg).toContain('*MAXX Events & Planners*');
  expect(msg).toContain('Ref: *MX-QTY*');
  expect(msg).toContain('🎁 Return gifts / thambulam: 500');
  expect(msg).toContain('💌 Printed invitations: 800');
  expect(msg).not.toContain('╔');
  const p = calls.find((c) => c.name === 'create_public_lead').body.payload;
  expect(p.extra_counts).toEqual({ return_gifts: 500, printed_invitations: 800 });
});

test('non-veg menus and extra non-veg items can be picked, with no prices shown', async ({ page }) => {
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead' ? { id: 'x', quote_code: 'MX-NV', status: 'New' } : { quote_code: 'D', token: 't' },
  });
  await page.goto('/booking_form/');
  await fillToExtras(page);
  await page.locator('[aria-pressed]').filter({ visible: true }).nth(0).click();
  await page.getByRole('button', { name: 'Both', exact: true }).click();
  await page.getByLabel('Lunch veg guests').fill('200');
  await page.getByLabel('Dinner non-veg guests').fill('300');
  // Veg Biryani Menu sits with the lunch and dinner veg menus.
  await page.getByRole('button', { name: 'Lunch', exact: true }).click();
  await page.getByRole('button', { name: /Veg Biryani Menu/ }).click();
  await expect(page.getByText('Non-veg menus (optional)')).toBeVisible();
  const chicken = page.getByRole('button', { name: /Chicken Biryani Menu/ });
  await chicken.click();
  await page.getByRole('button', { name: 'Fish Fry' }).click();
  await page.getByRole('button', { name: 'Mutton Chukka' }).click();
  // Nothing in the food section shows a rupee price.
  const food = page.locator('text=Food and catering *').locator('xpath=ancestor::div[1]/..');
  await expect(food).not.toContainText('₹');
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await expect(page.locator('text=Non-veg menu').locator('..')).toContainText('Chicken Biryani Menu');
  const waReq = page.waitForRequest(/wa\.me/);
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  const msg = decodeURIComponent(new URL((await waReq).url()).searchParams.get('text') || '');
  expect(msg).toContain('Non-veg menu: Chicken Biryani Menu');
  expect(msg).toContain('Extra non-veg items: Fish Fry, Mutton Chukka');
  const p = calls.find((c) => c.name === 'create_public_lead').body.payload;
  expect(p.veg_menus.nonveg).toEqual(['Chicken Biryani Menu']);
  expect(p.veg_menus.nonveg_extras).toEqual(['Fish Fry', 'Mutton Chukka']);
  expect(p.veg_menus.lunch).toEqual(['Veg Biryani Menu']);
});
