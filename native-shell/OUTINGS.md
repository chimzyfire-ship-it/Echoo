# Outings: Local Source Handoff

## Experience

- Place detail opens plain outing preferences before making a request: two or three places, Low/Regular/High budget, Chill/Lively/Curious mood, and chosen-place position. Budget and mood start from onboarding.
- `/planner?quickPlan=...` renders `OutingScreen`, not the companion or its input. The unrelated companion remains available without that parameter.
- Cards use canonical venue images or approved place photos, with a text fallback. Prices are estimates; missing prices produce a partial subtotal, and missing hours never imply verified opening.
- Regeneration sends a new rotation key and up to 30 recent nonanchor IDs. Insufficient fresh inventory returns an explicit error without replacing the outing. Initial sparse inventory may return a clearly labeled shorter outing.
- Start an outing from the planner, a saved route or a calendar item with coordinates. Home resumes the next stop. The last arrival, skip or early finish saves a private recap. The active outing and latest 100 recaps stay on this device per account. City points and badges sync via Supabase.
- Google Maps handles directions. Only tapping “I’m here” requests a foreground GPS fix. Logging a visit manually works offline without points. The app never writes the device location sample to the journal or rewards tables.

## Rollout

The database requires the existing canonical places with Google IDs, mobile subscriptions and quotas, outing city scores and member place reactions. Test the migration `202612160001_native_outings.sql` and the `outing-visit` function together in staging before rolling out the native client. The migration revokes the old Ontario-only arrival RPC, so older binaries will lose verified arrivals at cutover. Coordinate the minimum supported version with the rollout. The Edge handler uses the existing Places secret and authenticates the member before accessing service-role data.

Runs are bound to a member and immutable stop IDs. The server accepts verification for 24 hours. Starting another run cleans up expired runs for that account. Only published canonical places, linked entities and Google IDs with trusted coordinates, country and local day information are eligible. Stops without resolvable records support manual visits. GPS must be within 150 m, accurate to 75 m, at most two minutes old and no more than 15 seconds ahead. Client GPS is a proximity signal and can be spoofed.

The database awards 10 points per member, venue and venue-local day. Retries return the same receipt. A second outing at the same venue that day receives zero. The existing badge claim consumes 100 city points. Likes are counted by listing across members and show interest, never live attendance. The aggregate RPC exposes only counts to active members and leaves the source rows private.

## Checks

Run `npm run typecheck` and `node --test --test-concurrency=2 tests/*.test.cjs` from native-shell. Local tests include a PGlite migration fixture and simulated venue and sensor responses. On release devices check map handoff, force-quit recovery, weak or denied location, duplicate submissions from two devices and local midnight in both markets.
