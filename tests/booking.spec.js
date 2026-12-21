const { test, expect } = require('@playwright/test');
const { blockLiveServices, collectErrors } = require('./helpers');

// Walks the full 6-step booking form. Supabase and Google Sheets are faked,
// so no test lead ever reaches the real database or sheet.
test('customer can complete a booking and gets a quote reference', async ({ page }) => {
  const errors = collectErrors(page);
  const calls = await blockLiveServices(page, {
    onRpc: (name) => name === 'create_public_lead'
      ? { id: 'test-id', quote_code: 'MX-TEST01', status: 'New' }
      : { quote_code: 'MX-DRAFT', status: 'Incomplete', token: 'draft-token' },
  });
  await page.goto('/booking_form/');
  const next = page.getByRole('button', { name: /Continue/ });

  // 1 Event
  await page.getByRole('button', { name: /Wedding \/ Reception/ }).click();
  await next.click();
  // 2 Details
  await page.getByPlaceholder('Full name').fill('Test Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
  await page.locator('input[type="date"]').fill('2027-02-14');
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Madurai');
  await page.getByText('₹2,00,000 – ₹3,00,000', { exact: true }).click();
  await next.click();
  // 3 Venue
  await page.getByRole('button', { name: /Marriage Hall/ }).click();
  await next.click();
  // 4 Services: pick the first service shown
  await page.locator('h2, div').filter({ hasText: /^Select Services$/ }).first().waitFor();
  await page.locator('button[style*="border-radius:2"], button').filter({ hasNotText: /Continue|Back|Menu|Veg/ })
    .filter({ visible: true }).nth(0).click();
  await expect(page.getByText(/service.? selected/)).toBeVisible();
  await next.click();
  // 5 Menu: non-veg plate count only
  await page.getByRole('button', { name: /Non-Veg/ }).click();
  await page.getByText('300 – 400', { exact: true }).last().click();
  await next.click();
  // 6 Review → confirm
  await page.getByRole('button', { name: /Confirm My Request/ }).click();
  await expect(page.getByText('MX-TEST01')).toBeVisible({ timeout: 15000 });

  const lead = calls.find((c) => c.name === 'create_public_lead');
  expect(lead, 'lead was sent to Supabase').toBeTruthy();
  expect(JSON.stringify(lead.body)).toContain('Test Customer');
  expect(JSON.stringify(lead.body)).toContain('9876543210');
  expect(calls.some((c) => c.name === 'save_public_lead_draft')).toBeTruthy();
  expect(errors).toEqual([]);
});

test('Continue stays disabled until required details are filled', async ({ page }) => {
  await blockLiveServices(page);
  await page.goto('/booking_form/');
  const next = page.getByRole('button', { name: /Continue/ });
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: /Birthday/ }).click();
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  await next.click();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByPlaceholder('+91 98765 43210').fill('123');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
});

test('if saving fails, the customer sees a clear error and a WhatsApp fallback', async ({ page }) => {
  await blockLiveServices(page, { onRpc: () => ({ quote_code: 'MX-DRAFT', token: 't' }) });
  await page.context().route(/rest\/v1\/rpc\/create_public_lead/, (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"db down"}' }));
  await page.goto('/booking_form/');
  const next = page.getByRole('button', { name: /Continue/ });
  await page.getByRole('button', { name: /Birthday/ }).click(); await next.click();
  await page.getByPlaceholder('Full name').fill('Test Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
  await page.locator('input[type="date"]').fill('2027-02-14');
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Madurai');
  await page.locator('button, div[role="button"]').filter({ hasText: /^₹/ }).first().click();
  await next.click();
  await page.getByRole('button', { name: /Own Venue/ }).click(); await next.click();
  await page.locator('button').filter({ hasNotText: /Continue|Back/ }).filter({ visible: true }).nth(0).click();
  await next.click();
  await page.getByRole('button', { name: /Non-Veg/ }).click();
  await page.getByText('Below 50', { exact: true }).last().click();
  await next.click();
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
  const next = page.getByRole('button', { name: /Continue/ });
  await page.getByRole('button', { name: /Birthday/ }).click(); await next.click();
  await page.getByPlaceholder('Full name').fill('Ad Customer');
  await page.getByPlaceholder('+91 98765 43210').fill('9876543211');
  await page.locator('input[type="date"]').fill('2027-03-01');
  await page.getByPlaceholder('e.g. Chengalpet, Chennai').fill('Madurai');
  await page.locator('button, div[role="button"]').filter({ hasText: /^₹/ }).first().click();
  await next.click();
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
