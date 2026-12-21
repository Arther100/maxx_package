# MAXX Admin (Login + Profile Bootstrap)

Static admin pages for Supabase Auth login and profile loading via `get_me()`.

## Setup

1. Run DB migration:
   - `db/migrations/004_get_me_rpc.sql`

2. Copy config:
```bash
cp admin/config.example.js admin/config.js
```

3. Fill `admin/config.js` with your Supabase values:
   - Project URL
   - Anon public key

4. Open pages locally:
   - `admin/login.html`
   - `admin/index.html`

## Test accounts

- `platform.owner@maxxevents.local`
- `superadmin@maxxevents.local`

Use the passwords you set in Supabase Auth.

## Files

- `admin/login.html` - sign in page
- `admin/index.html` - protected dashboard, loads profile via `get_me()`
- `admin/events.html` - Events create + list (org-scoped via RLS)
- `admin/users.html` - User management (create Auth users + assign roles from UI)
- `admin/operations.html` - CRUD for event operations (Decor, Food, Photography, …)
- `admin/event-assign.html` - assign managers/clients to events (managers require an operation)
- `admin/event-feed.html` - per-event live feed (all managers' posts in one list); managers post here
- `admin/js/auth.js` - shared auth helpers + role module access
- `admin/js/events.js` - events create/list helpers
- `admin/js/users.js` - user create/list/update/delete helpers
- `admin/js/operations.js` - operations CRUD helpers
- `admin/js/event-feed.js` - event member assignment + uploads/feed helpers
- `admin/config.example.js` - template config (copy to `config.js`)
- `supabase/functions/admin-create-user/` - Edge Function used by Users page to create Auth logins

## Create users from UI (one-time deploy)

Browser cannot safely hold the service-role key, so user creation goes through an Edge Function.

1. Install Supabase CLI: https://supabase.com/docs/guides/cli
2. From repo root:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy admin-create-user
```
3. Open User Management → enter email, password, name, role → **Create User**

## GitHub Pages note

`admin/config.js` is gitignored. For Pages deploy, force-add the anon config once:

```bash
git add -f admin/config.js
git commit -m "Add Supabase anon config for GitHub Pages"
git push
```

Never commit the **service_role** key. Anon key in the browser is expected for Supabase client apps.


- `config.js` should not be committed (contains project keys).
- Login verifies both Auth session and `public.users` profile mapping.
- Events page requires login. Create allowed for `platform_owner`, `superadmin`, `opsadmin`, `manager`.
- Users page: create email/password/role from UI (after Edge Function deploy).
- Event Feed page: click an event to see one combined feed from all managers; managers post on that screen.
- Assign Users page: SuperAdmin/OpsAdmin assign managers/clients to events (separate from feed).

## December 2026 additions

### 1. Run DB migration 015 (lead channel tracking)
In Supabase → SQL Editor, run `db/migrations/015_lead_channel_tracking.sql` (after 014).
It adds `leads.channel` and `leads.utm`. Until it is run, everything keeps working;
channels just are not saved.

### 2. Tag your links so the dashboard knows where leads came from
| Where | Link to use |
| --- | --- |
| Instagram bio | `https://<your-site>/?utm_source=instagram&utm_medium=bio` |
| Meta (Instagram/Facebook) ads | `...?utm_source=instagram&utm_medium=paid&utm_campaign=<name>` |
| Google Business Profile | `...?utm_source=google&utm_medium=gbp` |
| Referral / Partner Programme | `...?ref=referral` |
| Vendor partners | `...?ref=vendor` |

The first channel a visitor arrives with is kept for 30 days on their phone.
Leads you add by hand: pick "Customer came from" on Manual Entry, or change it in the lead drawer.

### 3. Dashboard (`admin/index.html`)
Month view: enquiries, quoted, bookings, estimated value (midpoint of customer budgets),
the 3–5 bookings target, channels, "Reply now", upcoming confirmed events and unfinished bookings.

### 4. New-lead alerts
Tap "Turn on new-lead alerts" on the dashboard or Leads page and allow notifications.
Alerts arrive while an admin screen is open (also in a background tab or the installed app).
Needs Realtime on the `leads` table: Supabase → Database → Replication → enable `leads`.
Alerts when every app is closed would need Web Push (server keys + an Edge Function) — not set up.

### 5. Offline at the venue
Open the dashboard, Events, Event Feed and Leads once while online. Without internet they then
show the last saved copy with an "Offline" banner. Changes need internet. Sign Out wipes the copy.

### 6. City pages + sitemap
`python3 scripts/gen-city-pages.py` rebuilds `city/*.html`.
Once you know the live address: `SITE_URL=https://your-domain python3 scripts/gen-city-pages.py`
also writes `sitemap.xml` and adds it to `robots.txt`. Submit the sitemap in Google Search Console.

### 7. After each deploy
Bump `VERSION` in `sw.js` so phones pick up the new files.

### 8. Tests
`npm ci && npx playwright install chromium && npx playwright test` — 76 tests, phone + desktop.
They fake Supabase and Google Sheets, so no test data reaches the real database.
GitHub Actions runs them on every push.
