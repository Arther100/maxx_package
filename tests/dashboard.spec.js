const { test, expect } = require('@playwright/test');
const { signInAsAdmin, goOffline, goOnline } = require('./helpers');

test('dashboard shows this month\'s numbers, target and to-do lists', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  await expect(page.locator('#welcomeName')).toHaveText('Test Owner');
  const kpis = page.locator('#kpis .kpi');
  await expect(kpis).toHaveCount(5);
  await expect(kpis.nth(0)).toContainText('4');        // enquiries (draft not counted)
  await expect(kpis.nth(1)).toContainText('1');        // quoted
  await expect(kpis.nth(2)).toContainText('2');        // bookings
  await expect(kpis.nth(2)).toContainText('50%');
  await expect(kpis.nth(3)).toContainText('₹4L');      // 2.5L + 1.5L budget midpoints
  await expect(page.locator('#targetText')).toHaveText('2 of 3–5 bookings');
  await expect(page.locator('#channels')).toContainText('Instagram');
  await expect(page.locator('#channels')).toContainText('Meta ad');
  await expect(page.locator('#trend svg')).toBeVisible();
  await expect(page.locator('#trend .hit')).toHaveCount(6);
  await expect(page.locator('#funnel .funnel-row')).toHaveCount(4);
  await expect(page.locator('#funnel .funnel-row').last()).toContainText('2');   // booked
  await page.locator('#trend .hit').last().hover();
  await expect(page.locator('#trend .tip')).toContainText('4 enquiries');
  await expect(page.locator('#replyList')).toContainText('Ravi Waiting');
  await expect(page.locator('#replyList a.wa')).toHaveAttribute('href', /wa\.me\/919876500004/);
  await expect(page.locator('#upcoming .item')).toHaveCount(2);
  await expect(page.locator('#drafts')).toContainText('Meena Draft');
});

test('managers are sent to the event feed, not the dashboard', async ({ page }) => {
  await signInAsAdmin(page, { role: 'manager' });
  await page.goto('/admin/index.html');
  await expect(page).toHaveURL(/event-feed\.html/);
});

test('dashboard opens offline from the last saved copy', async ({ page, context }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  await expect(page.locator('#kpis .kpi')).toHaveCount(5);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.unrouteAll({ behavior: 'ignoreErrors' }); // fakes would still answer while "offline"
  await goOffline(context);
  await page.reload();
  await expect(page.locator('#maxxOfflineBanner')).toContainText('Offline');
  await expect(page.locator('#replyList')).toContainText('Ravi Waiting');
  await goOnline(context);
});

test('signing out wipes the offline copy', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  await expect(page.locator('#kpis .kpi')).toHaveCount(5);
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('maxx_off_v1:')))).toBeTruthy();
  await page.evaluate(() => window.MaxxOffline.clear());
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('maxx_off_v1:')))).toBeFalsy();
});

test('new-lead alert fires only for real new bookings', async ({ page }) => {
  await signInAsAdmin(page);
  await page.goto('/admin/index.html');
  const r = await page.evaluate(() => {
    const f = window.MaxxLeadAlerts._isNewBooking;
    return [
      f({ eventType: 'INSERT', new: { status: 'New' } }),
      f({ eventType: 'INSERT', new: { status: 'Incomplete' } }),
      f({ eventType: 'UPDATE', old: { status: 'Incomplete' }, new: { status: 'New' } }),
      f({ eventType: 'UPDATE', old: { status: 'New' }, new: { status: 'New' } }),
    ];
  });
  expect(r).toEqual([true, false, true, false]);
});
