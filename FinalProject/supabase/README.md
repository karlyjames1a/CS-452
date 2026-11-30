# Supabase database setup

The SQL files prepare the database. The current frontend still uses browser storage; applying these files alone does not switch the app to Supabase.

## Apply through the dashboard

In your newly created project's **SQL Editor**, click **New query**. Copy the entire contents of each file, including `begin` and `commit`, and run these files **one at a time in this order**:

1. `migrations/202611290001_core.sql` — catalog, profiles, wishlists, trips, sharing and schedule tables, RLS, and explicit grants.
2. `migrations/202611290002_invitations.sql` — narrowly scoped invitation operations with exact username lookup and throttling.
3. `seed.sql` — six clearly labeled sample Jeonju places.
4. `tests/authorization.sql` — authorization regression checks. These create temporary test accounts and records inside a transaction, then roll them back. Run as the default `postgres` role. Success ends with “Authorization checks passed; test fixtures rolled back.”

Run each migration once. The seed can be rerun. A migration error rolls back its transaction; fix the reported error before proceeding. Do not delete your project or disable RLS to resolve an error. SQL Editor execution does not add entries to the Supabase CLI migration-history table; do not later run `db push` blindly against the same project.

The scripts do not access credentials, configure billing, or delete existing user data. They are intended for this new project, not an unrelated existing application database.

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

## Deliberate next integration work

Schedule tables are readable by participants but **not writable through the client API** yet. A later validated save function/server endpoint must enforce revision conflicts, day/date bounds, time arithmetic, enabled modes, every selected place accounted for, and transactional replacement. No half-validated schedule write API is exposed by these migrations. Scheduled-selection removal confirmation belongs in the frontend.

Application connection, browser-data import, and invitation UI are separate work. No live OpenAI, Naver, or Kakao integrations are enabled here. Demo coordinates remain unresolved and cannot be represented as provider-verified routing coordinates.

## Verification

`tests/authorization.sql` checks owner/editor/outsider isolation, pending invitations, acceptance, duplicate invites, editor restrictions, profile privacy, catalog restrictions, removed-member access, and cross-trip schedule references.

The migration files can be tested offline with `scripts/check-migrations.mjs` and a temporary PGlite installation (see that script). This provides a real PostgreSQL engine with minimal Supabase Auth stubs, not a full hosted Auth/API integration test. Run the SQL checks in Supabase too.
