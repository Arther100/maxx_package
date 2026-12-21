const { test, expect } = require('@playwright/test');
const { signInAsAdmin } = require('./helpers');

test('leads page shows channel, filters by it, and saves a changed channel', async ({ page }) => {
  const { writes } = await signInAsAdmin(page);
  await page.goto('/bookers-details.html');
  await expect(page.getByText('Ravi Waiting').first()).toBeVisible();
  await expect(page.getByText('via Meta ad').first()).toBeVisible();

  await page.locator('#channelSel').selectOption('instagram');
  await expect(page.getByText('Priya Booked').first()).toBeVisible();
  await expect(page.getByText('Ravi Waiting')).toHaveCount(0);
  await page.locator('#channelSel').selectOption('all');

  await page.locator('tr[data-id="l4"] button[data-action="open"]').first().click();
  await page.locator('#dChannel').selectOption('referral');
  await expect.poll(() => writes.find((w) => w.table === 'leads' && w.body.channel === 'referral')).toBeTruthy();
});
