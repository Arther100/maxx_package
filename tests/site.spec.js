const { test, expect } = require('@playwright/test');
const { WA, blockLiveServices, collectErrors } = require('./helpers');

test.beforeEach(async ({ page }) => { await blockLiveServices(page); });

test('home page loads without errors and shows key sections', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/index.html');
  await expect(page).toHaveTitle(/MAXX Events/);
  await expect(page.locator('.hero-title')).toBeVisible();
  for (const id of ['difference', 'services', 'packages', 'process', 'portfolio', 'reviews', 'faq']) {
    await expect(page.locator(`#${id}`)).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test('every WhatsApp link points to the MAXX number', async ({ page }) => {
  await page.goto('/index.html');
  const hrefs = await page.locator('a[href*="wa.me"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThan(3);
  // Main number everywhere; the second line (+91 63696 87944) appears only in the pricing note.
  for (const h of hrefs) expect(h).toMatch(new RegExp(`wa\\.me/(${WA}|916369687944)`));
  expect(hrefs.filter((h) => h.includes(`wa.me/${WA}`)).length).toBeGreaterThan(3);
  const blank = await page.locator('a[target="_blank"]:not([rel~="noopener"])').count();
  expect(blank).toBe(0);
});

test('portfolio photos are WebP, lazy-loaded and small', async ({ page, request }) => {
  await page.goto('/index.html');
  const imgs = page.locator('#portfolio picture img');
  await expect(imgs).toHaveCount(6);
  for (const img of await imgs.all()) {
    await expect(img).toHaveAttribute('loading', 'lazy');
    expect((await img.getAttribute('alt')) || '').not.toBe('');
  }
  for (let i = 1; i <= 6; i++) {
    const res = await request.get(`/images/portfolio-${i}.webp`);
    expect(res.ok()).toBeTruthy();
    expect((await res.body()).length).toBeLessThan(300 * 1024);
  }
});

test('nav link scrolls to packages', async ({ page, isMobile }) => {
  await page.goto('/index.html');
  if (isMobile) await page.locator('.hamburger').click();
  await page.locator('a[href="#packages"]:visible').first().click();
  await expect(page.locator('#packages')).toBeInViewport({ ratio: 0.1 });
});

test('layout fits the screen with no sideways scroll', async ({ page }) => {
  await page.goto('/index.html');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('mobile shows the Call / WhatsApp / Book bar; desktop shows the floating button', async ({ page, isMobile }) => {
  await page.goto('/index.html');
  if (isMobile) {
    await expect(page.locator('.mbar')).toBeVisible();
    await expect(page.locator('.mbar .m-call')).toHaveAttribute('href', `tel:+${WA}`);
    await expect(page.locator('.wa-float')).toBeHidden();
  } else {
    await expect(page.locator('.mbar')).toBeHidden();
    await expect(page.locator('.wa-float')).toBeVisible();
  }
});

test('gold buttons never overlap neighbours when their text wraps', async ({ page }) => {
  await page.goto('/index.html');
  const inline = await page.locator('.btn-gold, .btn-outline').evaluateAll((els) =>
    els.filter((e) => getComputedStyle(e).display === 'inline').length);
  expect(inline).toBe(0);
});

test('SEO and sharing tags are present', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('meta[name="description"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld['@type']).toBe('LocalBusiness');
});

test('preview slider moves with keyboard and pointer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/index.html');
  const slider = page.getByRole('slider', { name: /compare/i });
  await slider.focus();
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await expect.poll(() => page.locator('#compare').evaluate((el) => el.style.getPropertyValue('--pos'))).toBe('48%');
});

test('package and experience tabs switch panels', async ({ page }) => {
  await page.goto('/index.html');
  await page.getByRole('tab', { name: /Birthdays/ }).click();
  await expect(page.locator('#p-fam')).toBeVisible();
  await expect(page.locator('#p-wed')).toBeHidden();
  await page.getByRole('tab', { name: 'Catering' }).click();
  await expect(page.locator('#catering')).toBeVisible();
  await expect(page.locator('#catering')).toContainText('₹150 veg');
});

test('reviews step through all seven', async ({ page }) => {
  await page.goto('/index.html');
  await page.locator('#qNext').click();
  await expect(page.locator('#qCount')).toHaveText('2 of 7');
  await page.locator('#qPrev').click(); await page.locator('#qPrev').click();
  await expect(page.locator('#qCount')).toHaveText('7 of 7');
});

test('enquiry form opens WhatsApp with the details', async ({ page, context }) => {
  await page.goto('/index.html');
  await page.locator('#enquiry [name=name]').fill('Test Family');
  await page.locator('#enquiry [name=phone]').fill('9876543210');
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Send on WhatsApp' }).click();
  const p = await popup;
  await p.waitForURL(/wa\.me/);
  expect(decodeURIComponent(p.url())).toContain('Name: Test Family');
});
