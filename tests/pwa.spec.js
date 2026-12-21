const { test, expect } = require('@playwright/test');
const { blockLiveServices, goOffline, goOnline } = require('./helpers');

test.beforeEach(async ({ page }) => { await blockLiveServices(page); });

test('manifest is installable', async ({ page, request }) => {
  await page.goto('/index.html');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const m = await (await request.get('/' + href)).json();
  expect(m.name).toContain('MAXX');
  expect(m.display).toBe('standalone');
  for (const size of ['192x192', '512x512']) expect(m.icons.some((i) => i.sizes === size)).toBeTruthy();
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBeTruthy();
  for (const i of m.icons) expect((await request.get('/' + i.src)).ok()).toBeTruthy();
});

test('service worker installs and the site opens offline', async ({ page, context }) => {
  await page.goto('/index.html');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();                       // let the worker control the page
  await goOffline(context);
  await page.reload();
  await expect(page.locator('.hero-title')).toBeVisible();
  await page.goto('/admin/users.html', { waitUntil: 'commit', timeout: 20000 }).catch(() => {});
  await expect(page.getByRole('heading', { name: /offline/i })).toBeVisible({ timeout: 15000 });
  await goOnline(context);
});

test('every page links the manifest and registers the worker', async ({ request }) => {
  const pages = ['/index.html', '/booking_form/index.html', '/admin/login.html', '/admin/index.html', '/bookers-details.html'];
  for (const p of pages) {
    const html = await (await request.get(p)).text();
    expect(html, p).toContain('manifest.webmanifest');
    expect(html, p).toContain("serviceWorker.register(");
  }
});
