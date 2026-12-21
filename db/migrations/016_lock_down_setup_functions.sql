-- 016: Stop anyone on the internet from running internal functions through the API.
-- Run AFTER 015. Safe to re-run. Nothing on the website or admin calls these.
--
-- align_seed_users_to_auth(): one-time setup from migration 003. It rewrites public.users and
--   gives the platform_owner role to the auth account platform.owner@maxxevents.local.
--   Today the anon role can call it via /rest/v1/rpc/align_seed_users_to_auth.
-- trg_leads_activity(): trigger function; the trigger keeps working after this revoke.

revoke execute on function public.align_seed_users_to_auth() from public, anon, authenticated;
revoke execute on function public.trg_leads_activity() from public, anon, authenticated;
