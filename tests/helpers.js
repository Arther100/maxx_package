// Shared helpers: block every request that would touch real data.
const WA = '918778667396';
async function blockLiveServices(page, { onRpc } = {}) {
  const calls = [];
  // Playwright checks the newest route first, so register the catch-all before the RPC fake.
  await page.context().route(/supabase\.co\/(auth|rest)\/.*/, (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"blocked in tests"}' }));
  await page.context().route(/supabase\.co\/rest\/v1\/rpc\/.*/, async (route) => {
    const name = route.request().url().split('/rpc/')[1].split('?')[0];
    let body = {}; try { body = route.request().postDataJSON() || {}; } catch {}
    calls.push({ name, body });
    const data = onRpc ? onRpc(name, body) : null;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.context().route(/script\.google\.com|wa\.me|api\.whatsapp\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: 'blocked in tests' }));
  return calls;
}
function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
module.exports = { WA, blockLiveServices, collectErrors };
