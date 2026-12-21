const { test, expect } = require('@playwright/test');
const { WA, blockLiveServices, collectErrors } = require('./helpers');
const CITIES = ['madurai', 'tirunelveli', 'coimbatore', 'thoothukudi', 'dindigul', 'nagercoil'];

test.beforeEach(async ({ page }) => { await blockLiveServices(page); });

for (const slug of CITIES) {
  test(`city page ${slug} loads with booking + WhatsApp links`, async ({ page, request }) => {
    const errors = collectErrors(page);
    await page.goto(`/city/${slug}.html`);
    await expect(page.locator('h1')).toContainText(/Event Planner in/);
    for (const h of await page.locator('a[href*="wa.me"]').evaluateAll((as) => as.map((a) => a.href))) expect(h).toContain(`wa.me/${WA}`);
    for (const src of await page.locator('img').evaluateAll((is) => is.map((i) => i.currentSrc || i.src))) {
      expect((await request.get(src)).ok(), src).toBeTruthy();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test('homepage city list links to every city page', async ({ page }) => {
  await page.goto('/index.html');
  const hrefs = await page.locator('a.city-pill').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.sort()).toEqual(CITIES.map((c) => `city/${c}.html`).sort());
});

test('robots.txt keeps admin pages out of Google', async ({ request }) => {
  const txt = await (await request.get('/robots.txt')).text();
  expect(txt).toContain('Disallow: /admin/');
});
