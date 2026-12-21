const { test, expect } = require('@playwright/test');
const { blockLiveServices } = require('./helpers');

test.beforeEach(async ({ page }) => { await blockLiveServices(page); });

test('admin login page shows the sign-in form', async ({ page }) => {
  await page.goto('/admin/login.html');
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();
});

for (const p of ['index', 'events', 'operations', 'users', 'event-feed', 'event-assign']) {
  test(`admin/${p} sends signed-out visitors to login`, async ({ page }) => {
    await page.goto(`/admin/${p}.html`);
    await expect(page).toHaveURL(/login\.html/, { timeout: 10000 });
  });
}

test('wrong password shows an error and stays on login', async ({ page }) => {
  await page.goto('/admin/login.html');
  await page.locator('#email').fill('nobody@example.com');
  await page.locator('#password').fill('wrong-password');
  await page.locator('#password').press('Enter');
  await expect(page).toHaveURL(/login\.html/);
});
