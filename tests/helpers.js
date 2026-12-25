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

// ---- Fake signed-in admin -------------------------------------------------
const PROJECT_REF = 'nykjnijgttylxqjxtbyj';
function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function fakeSession() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: '00000000-0000-4000-8000-000000000001', email: 'owner@test.local', aud: 'authenticated', role: 'authenticated' };
  const jwt = b64url({ alg: 'HS256', typ: 'JWT' }) + '.' + b64url({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated', email: user.email }) + '.sig';
  return { access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'fake-refresh', user };
}
function ymd(offsetDays) { return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10); }
function iso(offsetDays) { return new Date(Date.now() + offsetDays * 86400000).toISOString(); }

// Sample leads, all received "today" so they land in the current month.
function sampleLeads() {
  const base = { organization_id: 'org-1', services: {}, veg_menus: {}, source: 'form' };
  return [
    { ...base, id: 'l1', quote_code: 'MX-001', name: 'Priya Booked', phone: '9876500001', phone_e164: '919876500001', status: 'Confirmed', channel: 'instagram', budget: '₹2,00,000 – ₹3,00,000', event_type: 'Wedding / Reception', event_date: ymd(10), location: 'Madurai', submitted_at: iso(0) },
    { ...base, id: 'l2', quote_code: 'MX-002', name: 'Karthik Booked', phone: '9876500002', phone_e164: '919876500002', status: 'Confirmed', channel: 'meta_ad', budget: '₹1,00,000 – ₹2,00,000', event_type: 'Engagement', event_date: ymd(20), location: 'Tirunelveli', submitted_at: iso(0) },
    { ...base, id: 'l3', quote_code: 'MX-003', name: 'Divya Quoted', phone: '9876500003', phone_e164: '919876500003', status: 'Quoted', channel: 'instagram', budget: '₹3,00,000 – ₹4,00,000', submitted_at: iso(0) },
    { ...base, id: 'l4', quote_code: 'MX-004', name: 'Ravi Waiting', phone: '9876500004', phone_e164: '919876500004', status: 'New', channel: 'meta_ad', event_type: 'Birthday', submitted_at: iso(0) },
    { ...base, id: 'l5', quote_code: 'MX-005', name: 'Meena Draft', phone: '9876500005', phone_e164: '919876500005', status: 'Incomplete', last_step: 3, submitted_at: iso(0) },
  ];
}

async function signInAsAdmin(page, { leads = sampleLeads(), role = 'superadmin', rpc = null } = {}) {
  const writes = [];
  const rpcCalls = await blockLiveServices(page, {
    onRpc: (name, body) => name === 'get_me'
      ? { id: 'u1', email: 'owner@test.local', full_name: 'Test Owner', role, organization_id: 'org-1', organization_name: 'MAXX Events' }
      : (rpc ? rpc(name, body) : null),
  });
  await page.context().route(/supabase\.co\/rest\/v1\/(leads|lead_activity|events)(\?.*)?$/, async (route) => {
    const req = route.request();
    const table = req.url().split('/rest/v1/')[1].split('?')[0];
    if (req.method() === 'GET') {
      const body = table === 'leads' ? leads : [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    let patch = {}; try { patch = req.postDataJSON() || {}; } catch {}
    writes.push({ table, method: req.method(), url: req.url(), body: patch });
    const id = (req.url().match(/id=eq\.([^&]+)/) || [])[1];
    const row = { ...(leads.find((l) => l.id === id) || {}), ...patch };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) });
  });
  await page.addInitScript(([key, session]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
  }, [`sb-${PROJECT_REF}-auth-token`, fakeSession()]);
  return { writes, leads, rpcCalls };
}
module.exports.signInAsAdmin = signInAsAdmin;
module.exports.sampleLeads = sampleLeads;

// Real offline: the network switch alone does not stop service-worker requests to localhost
// on every Chromium build, so also refuse them at the network layer.
async function goOffline(context) {
  await context.setOffline(true);
  await context.route(/localhost:4173/, (r) => r.abort('internetdisconnected'));
}
async function goOnline(context) {
  await context.unroute(/localhost:4173/);
  await context.setOffline(false);
}
module.exports.goOffline = goOffline;
module.exports.goOnline = goOnline;
