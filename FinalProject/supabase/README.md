# Supabase database setup

The frontend uses Supabase when its URL and publishable key are configured. Apply the migrations below before starting the connected app. Without cloud configuration, a browser-only demo remains available.

## Apply through the dashboard

In your newly created project's **SQL Editor**, click **New query**. Copy the entire contents of each file, including `begin` and `commit`, and run these files **one at a time in this order**:

1. `migrations/202611290001_core.sql` — catalog, profiles, wishlists, trips, sharing and schedule tables, RLS, and explicit grants.
2. `migrations/202611290002_invitations.sql` — narrowly scoped invitation operations with exact username lookup and throttling.
3. `migrations/202612010001_connected_planner.sql` — versioned private planner load/save RPCs and database-backed blog-search limits. If the original migrations are already installed, start here.
4. `seed.sql` — required geographic and category reference records only.
5. `tests/authorization.sql` — authorization regression checks. These create temporary test accounts and records inside a transaction, then roll them back. Run as the default `postgres` role. Success ends with “Authorization checks passed; test fixtures rolled back.”

6. `tests/connected_planner.sql` — planner round trips, conflict/rollback checks, ownership, search limits, and delete cascades; fixtures are rolled back.

Run each migration once. The seed can be rerun. A migration error rolls back its transaction; fix the reported error before proceeding. Do not delete your project or disable RLS to resolve an error. SQL Editor execution does not add entries to the Supabase CLI migration-history table; do not later run `db push` blindly against the same project.

The cleanup migration removes only demo catalog data and its selections; real trips and Google saves remain intact. The scripts do not access credentials or configure billing. They are intended for this new project, not an unrelated existing application database.

## Authentication

Keep anonymous sign-ins enabled. New Auth users receive a `profiles` row automatically; existing users are backfilled. The username initially stays null until onboarding. Updating one's own username requires 3–30 ASCII letters, digits, or underscores, unique regardless of capitalization. A username is not a login credential. Anonymous sessions use the `authenticated` database role, not the unauthenticated `anon` role.

Do not create accounts by inserting directly into `auth.users` for normal use. Only the rollback test uses synthetic IDs; the application will use Supabase Auth.

## Access rules

- Signed-in users can read catalog data but cannot rewrite it.
- Profiles and wishlists are private to their user. Invitations do not expose a profile directory or email addresses.
- Owners create/delete trips and invite/remove editors; editors may edit planning inputs and selections and leave trips.
- Pending invitations provide no access to trip contents. Acceptance checks the invitee and current owner's authority atomically.
- Invitation metadata contains IDs and status, not the trip's contents. Use `invite_to_trip`, `respond_to_invitation`, and `revoke_trip_invitation` via an authenticated client. Invitation creation returns `{id}` or `{error}`; the app must inspect the result.
- API grants are explicit, so “Grant API access to new tables automatically” can stay disabled.
- Itinerary child tables use composite foreign keys to reject references across different trips. Removing a trip selection cascades to its stops. Deleting trips preserves catalog and wishlist data.
- Planning/selection changes increment the trip revision and flag saved itineraries for review.

## Connected planner

`get_planner_state()` loads only the caller's profile, wishlist, and owned trips. `save_planner_state(payload, expected_version, expected_trip_revisions)` replaces that owned snapshot atomically using normalized tables. It derives identity from `auth.uid()`, locks the profile and trips, rejects stale versions and cross-owner IDs, validates schedules, and preserves wishlist data when a trip is removed. Direct itinerary writes remain revoked; the scoped RPC performs them. Planner-version updates cannot be made through profile column grants.

This milestone accepts the seeded demo catalog only. It does not write provider blog results or claim verified routes. The UI does not yet display/edit shared trips; invitations remain a separate integration milestone. Review-marked schedules may retain times beyond the normal daily window until regenerated.

`claim_blog_search()` uses a private RLS-enabled counter table to cap calls per user and across the project, including provider failures. Only signed-in sessions can use it. No Kakao credentials or blog content are stored in that table.

## Verification

`tests/authorization.sql` checks owner/editor/outsider isolation, pending invitations, acceptance, duplicate invites, editor restrictions, profile privacy, catalog restrictions, removed-member access, and cross-trip schedule references.

The migration files can be tested offline with `scripts/check-migrations.mjs` and a temporary PGlite installation (see that script). This provides a real PostgreSQL engine with minimal Supabase Auth stubs, not a full hosted Auth/API integration test. Run the SQL checks in Supabase too.

## Remove sample attractions

Apply `migrations/202612060003_remove_demo_places.sql` after the editing and category migrations. It deletes catalog locations marked `is_demo`, their wishlist/trip selections and associated sample schedule stops, and removes sample IDs from itinerary snapshots. Real trips, Google wishlist items, Google trip stops, categories, and required geography stay intact. The production seed no longer inserts sample attractions. Offline authorization tests load `tests/fixtures/demo_catalog.sql` as synthetic fixtures; do not run that fixture file in your live database.

Apply `migrations/202612060005_trip_budgets.sql` for per-stop `cost_won` estimates and the owner-only `trip_budgets` table. Amounts are per person, in whole KRW, between 0 and 1,000,000,000. A null cost means unknown; zero means free. A null budget means no budget set. Budgets cascade with their trip and are independent of planner snapshot writes. Test coverage is in `tests/trip_budgets.sql`.

`202612060007_stop_order.sql` adds nullable manual day/order overrides and an atomic `save_trip_stop_order` RPC. Apply after trip sharing; layout updates require trip access and compare the existing stop layout, visit durations, and trip day count/pace before saving. Day zero means explicitly unscheduled; null resets automatic assignment. Existing `day` values remain legacy data.

Apply `migrations/202612060008_trip_destinations.sql` for shared destination settings and city-mismatch warnings before adding Google places.

Apply `migrations/202612070001_calendar_subscriptions.sql` to enable owner-managed private calendar feeds. No additional environment variables are required.

Apply `migrations/202612070002_blog_sources.sql` for optional article URLs on Google wishlist and trip items. Existing wishlist owner and trip member access policies apply.
