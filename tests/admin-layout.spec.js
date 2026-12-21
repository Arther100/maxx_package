const { test, expect } = require('@playwright/test');
const { signInAsAdmin } = require('./helpers');

// Every admin screen fits the phone/desktop width (nav rows scroll inside themselves).
for (const p of ['admin/index.html', 'bookers-details.html', 'admin/events.html', 'admin/operations.html',
  'admin/event-assign.html', 'admin/event-feed.html', 'admin/users.html', 'manual-entry.html']) {
  test(`${p} fits the screen`, async ({ page }) => {
    await signInAsAdmin(page);
    await page.goto('/' + p);
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, vw: document.documentElement.clientWidth }));
    expect(r.sw - r.vw, JSON.stringify(r)).toBeLessThanOrEqual(1);
  });
}

test('admin uses the light MAXX theme', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(251, 248, 242)');
});
