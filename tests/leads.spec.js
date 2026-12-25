const { test, expect } = require('@playwright/test');
const { signInAsAdmin, sampleLeads } = require('./helpers');

const ymd = (o) => new Date(Date.now() + o * 864e5).toISOString().slice(0, 10);
const iso = (o) => new Date(Date.now() + o * 864e5).toISOString();
function datedLeads() {
  const l = sampleLeads();
  l[0].submitted_at = iso(0);   l[0].event_date = ymd(3);    // Priya: today, event in 3 days
  l[1].submitted_at = iso(-1);  l[1].event_date = ymd(60);   // Karthik: yesterday
  l[2].submitted_at = iso(-45); l[2].event_date = ymd(-10);  // Divya: 45 days ago, past event
  l[3].submitted_at = iso(0);   l[3].event_date = null;      // Ravi: today, no event date
  return l;
}

test('leads are grouped under plain date headings', async ({ page }) => {
  await signInAsAdmin(page, { leads: datedLeads() });
  await page.goto('/bookers-details.html');
  const heads = page.locator('.dgroup-title');
  await expect(heads.first()).toHaveText('Today');
  await expect(page.locator('.dgroup').filter({ hasText: 'Yesterday' })).toContainText('Karthik Booked');
  await page.getByRole('button', { name: 'Event date' }).click();
  await expect(page.locator('.dgroup').filter({ hasText: 'Next 7 days' })).toContainText('Priya Booked');
  await expect(page.locator('.dgroup').last()).toContainText('No event date yet');
  await expect(page.locator('.dgroup').filter({ hasText: 'Past' })).toContainText('Divya Quoted');
});

test('date chips and a custom range filter the list', async ({ page }) => {
  await signInAsAdmin(page, { leads: datedLeads() });
  await page.goto('/bookers-details.html');
  await page.locator('#dateChips').getByRole('button', { name: 'Today' }).click();
  await expect(page.locator('.lead')).toHaveCount(3);       // Priya, Ravi, Meena (sample default is today)
  await page.locator('#dateChips').getByRole('button', { name: 'Last 7 days' }).click();
  await expect(page.getByText('Karthik Booked')).toBeVisible();
  await expect(page.getByText('Divya Quoted')).toHaveCount(0);
  await page.locator('#dateChips').getByRole('button', { name: 'Custom' }).click();
  await page.locator('#dFrom').fill(ymd(-50)); await page.locator('#dFrom').dispatchEvent('change');
  await page.locator('#dTo').fill(ymd(-40)); await page.locator('#dTo').dispatchEvent('change');
  await expect(page.locator('.lead')).toHaveCount(1);
  await expect(page.getByText('Divya Quoted')).toBeVisible();
  await page.locator('#clearBtn').click();
  await expect(page.locator('.lead')).toHaveCount(5);
});

test('status chips, channel filter and the lead panel', async ({ page }) => {
  const { writes } = await signInAsAdmin(page);
  await page.goto('/bookers-details.html');
  await expect(page.getByText('via Meta ad').first()).toBeVisible();
  await page.locator('#statusSeg').getByRole('button', { name: /^Confirmed/ }).click();
  await expect(page.locator('.lead')).toHaveCount(2);
  await page.locator('#statusSeg').getByRole('button', { name: /^All/ }).click();
  await page.locator('#channelSel').selectOption('instagram');
  await expect(page.getByText('Ravi Waiting')).toHaveCount(0);
  await page.locator('#channelSel').selectOption('all');

  await page.locator('.lead[data-id="l4"]').click();
  await expect(page.locator('#drawer')).toHaveClass(/open/);
  await expect(page.locator('.facts-grid')).toContainText('Birthday');
  await page.locator('#dChannel').selectOption('referral');
  await expect.poll(() => writes.find((w) => w.table === 'leads' && w.body.channel === 'referral')).toBeTruthy();
});

test('admin deletes a test lead, it moves to Deleted and can be restored', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  const leads = sampleLeads();
  leads.push({ ...leads[3], id: 'l9', quote_code: 'MX-009', name: 'Old Test', deleted_at: iso(-1) });
  const { rpcCalls } = await signInAsAdmin(page, {
    leads,
    rpc: (name, body) => name === 'admin_soft_delete_lead' ? { id: body.p_lead_id, deleted_at: iso(0) }
      : name === 'admin_restore_lead' ? { id: body.p_lead_id, deleted_at: null } : null,
  });
  await page.goto('/bookers-details.html');
  await expect(page.locator('.lead')).toHaveCount(5);              // the deleted one is hidden
  await expect(page.getByText('Old Test')).toHaveCount(0);
  await expect(page.locator('#trashBtn')).toHaveText('🗑 Deleted (1)');

  await page.locator('.lead[data-id="l4"]').click();
  await page.locator('#deleteBtn').click();
  await expect.poll(() => rpcCalls.find((c) => c.name === 'admin_soft_delete_lead')).toBeTruthy();
  await expect(page.locator('.lead')).toHaveCount(4);
  await expect(page.locator('#trashBtn')).toHaveText('🗑 Deleted (2)');

  await page.locator('#trashBtn').click();
  await expect(page.locator('.lead')).toHaveCount(2);
  await page.locator('.lead[data-id="l9"]').click();
  await page.locator('#restoreBtn').click();
  await expect.poll(() => rpcCalls.find((c) => c.name === 'admin_restore_lead' && c.body.p_lead_id === 'l9')).toBeTruthy();
  await expect(page.locator('.lead')).toHaveCount(1);
});

test('staff can copy and send a private client edit link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const token = 'a'.repeat(64);
  const { rpcCalls } = await signInAsAdmin(page, {
    rpc: (name) => name === 'admin_lead_edit_token' ? { token, quote_code: 'MX-004' } : null,
  });
  await page.goto('/bookers-details.html');
  await page.locator('.lead[data-id="l4"]').click();
  await page.locator('#editLinkCopy').click();
  await expect(page.getByText('Client edit link copied.')).toBeVisible();
  const popup = page.waitForEvent('popup');
  await page.locator('#editLinkWa').click();
  const wa = await popup;
  await wa.waitForURL(/wa\.me/);
  expect(decodeURIComponent(wa.url())).toContain('/booking_form/?edit=' + token);
  expect(wa.url()).toContain('wa.me/919876500004');
  expect(rpcCalls.some((c) => c.name === 'admin_lead_edit_token')).toBeTruthy();
});
