const { test, expect } = require('@playwright/test');
const { signInAsAdmin } = require('./helpers');

test('admin pages prepare the next tab in the background (never login or booking form)', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  await expect(page.locator('#kpis .kpi')).toHaveCount(5);
  const rules = await page.evaluate(() => {
    const s = document.querySelector('script[type="speculationrules"]');
    return s ? JSON.parse(s.textContent) : null;
  });
  if (rules) {
    const urls = rules.prerender[0].urls.join(' ');
    expect(urls).toContain('bookers-details.html');
    expect(urls).toContain('events.html');
    expect(urls).not.toMatch(/login\.html|booking_form/);
  } else {
    expect(await page.evaluate(() => window.MaxxAdminNav.supportsRules)).toBe(false);
  }
});

test('switching tabs does not wait for the profile check again', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  await expect(page.locator('#kpis .kpi')).toHaveCount(5);
  // From now on the server answers the profile check slowly (3 s).
  await page.context().route(/rpc\/get_me/, async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', email: 'owner@test.local', full_name: 'Test Owner', role: 'superadmin', organization_id: 'org-1', organization_name: 'MAXX Events' }) });
  });
  const t0 = Date.now();
  await page.locator('#topNav a[href*="bookers-details"], .tabbar a[href*="bookers-details"]').locator('visible=true').first().click();
  await expect(page.getByText('Ravi Waiting').first()).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(2500);
});

test('the page fade is on, and off for reduced motion', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  const css = await page.evaluate(async () => (await fetch('css/admin-theme.css')).text());
  expect(css).toContain('@view-transition { navigation: auto; }');
  expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*@view-transition \{ navigation: none; \}/);
});

test('phones get a bottom tab bar with a More sheet; closed lead drawer casts no shadow', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout only');
  await signInAsAdmin(page);
  await page.goto('/bookers-details.html');
  await expect(page.getByText('Ravi Waiting').first()).toBeVisible();
  await expect(page.locator('#topNav')).toBeHidden();
  await expect(page.locator('.tabbar .tab.on')).toHaveText('Leads');
  await page.locator('.tab-more').click();
  await expect(page.locator('.more-sheet')).toBeVisible();
  await expect(page.locator('.more-sheet .sheet-out')).toHaveText('Sign out');
  await page.keyboard.press('Escape');
  await expect(page.locator('.more-sheet')).toBeHidden();
  const d = await page.locator('#drawer').evaluate((el) => [getComputedStyle(el).boxShadow, getComputedStyle(el).visibility]);
  expect(d).toEqual(['none', 'hidden']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
