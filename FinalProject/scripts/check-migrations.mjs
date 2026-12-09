// npm install --prefix /private/tmp/sori-migration-check @electric-sql/pglite
// node scripts/check-migrations.mjs /private/tmp/sori-migration-check/node_modules/@electric-sql/pglite/dist/index.js
// Uses an ephemeral PostgreSQL engine; never connects to the hosted database.
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

if (!process.argv[2]) throw new Error('Pass the path to an installed PGlite module; see the comments in this script.');
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])).href);
const db = new PGlite();
try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  const folder = new URL('../supabase/', import.meta.url);
  const migrations = (await readdir(new URL('migrations/', folder))).filter(f => f.endsWith('.sql')).sort();
  for (const file of [...migrations.map(f => `migrations/${f}`), 'seed.sql', 'tests/fixtures/demo_catalog.sql', 'tests/authorization.sql', 'tests/connected_planner.sql', 'tests/google_places.sql', 'tests/google_wishlist.sql']) {
    await db.exec(await readFile(new URL(file, folder), 'utf8'));
    console.log(`PASS ${file}`);
  }
  await db.exec(await readFile(new URL('tests/blog_translation.sql', folder), 'utf8'));
  console.log('PASS translation quota boundary and access checks');
  await db.exec(await readFile(new URL('tests/route_limits.sql', folder), 'utf8'));
  console.log('PASS route month/day/user quota boundaries and private counter access');
  await db.exec(await readFile(new URL('tests/ai_itinerary.sql', folder), 'utf8'));
  console.log('PASS AI month/day/user quotas and private counter access');
  await db.exec(await readFile(new URL('tests/trip_budgets.sql', folder), 'utf8'));
  console.log('PASS trip costs, budget ownership, validation and cascade checks');
  await db.exec(await readFile(new URL('tests/trip_sharing.sql', folder), 'utf8'));
  console.log('PASS invitation acceptance, shared editing, private wishlists, stale writes and member removal');
  await db.exec(await readFile(new URL('tests/stop_order.sql', folder), 'utf8'));
  console.log('PASS manual day/order persistence, capacity, stale saves and member access');
  await db.exec(await readFile(new URL('tests/day_paces.sql', folder), 'utf8'));
  console.log('PASS daily pace capacity, shared edits, stale settings and outsider isolation');
  await db.exec(await readFile(new URL('tests/trip_destinations.sql', folder), 'utf8'));
  console.log('PASS trip destination ownership, editor access, validation and cascade');
  await db.exec(await readFile(new URL('tests/calendar_subscriptions.sql', folder), 'utf8'));
  console.log('PASS private calendar feeds, owner access, live updates, rotation and revocation');
  await db.exec(await readFile(new URL('tests/blog_source_links.sql', folder), 'utf8'));
  console.log('PASS article URL validation, wishlist privacy, shared editing and outsider isolation');
  const tables = await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`);
  if (tables.rows.length) throw new Error('Application tables without RLS');
  await db.exec(`
    insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000099');
    insert into public.trips(id,owner_id,city_id,title,day_count,starting_location_id) values
      ('b0000000-0000-4000-8000-000000000099','a0000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000001','Keep my trip',3,'40000000-0000-4000-8000-000000000001');
    insert into public.trip_locations(trip_id,location_id,added_by) values
      ('b0000000-0000-4000-8000-000000000099','40000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000099');
    insert into public.wishlist_items(user_id,location_id) values ('a0000000-0000-4000-8000-000000000099','40000000-0000-4000-8000-000000000001');
    insert into public.google_trip_stops(trip_id,place_id,label) values ('b0000000-0000-4000-8000-000000000099','real_saved_id','Keep my activity');
    insert into public.google_wishlist_items(user_id,place_id,label) values ('a0000000-0000-4000-8000-000000000099','real_saved_id','Keep my wish');
    insert into public.itineraries(trip_id,input_revision,input_snapshot,generation_method) values
      ('b0000000-0000-4000-8000-000000000099',1,'{"selected":["40000000-0000-4000-8000-000000000001"]}','fixture');
  `);
  await db.exec(await readFile(new URL('migrations/202612060003_remove_demo_places.sql', folder), 'utf8'));
  const preserved = await db.query(`select
    (select count(*) from public.trips)::int as trips,
    (select count(*) from public.google_trip_stops)::int as stops,
    (select count(*) from public.google_wishlist_items)::int as wishes,
    (select count(*) from public.wishlist_items)::int as demo_wishes,
    (select count(*) from public.trip_locations)::int as demo_selections,
    (select input_snapshot->'selected' from public.itineraries limit 1) as snapshot`);
  const row = preserved.rows[0];
  if (row.trips !== 1 || row.stops !== 1 || row.wishes !== 1 || row.demo_wishes || row.demo_selections || JSON.stringify(row.snapshot) !== '[]') throw new Error('Demo cleanup lost real data or kept demo selections');
  await db.exec(await readFile(new URL('seed.sql', folder), 'utf8'));
  const result = await db.query('select count(*)::int as count from public.locations');
  if (result.rows[0].count !== 0) throw new Error('Seed restored dummy attractions');
  console.log('PASS cleanup preserves real trip and Google data; all public tables have RLS; seed never restores demo places');
} finally { await db.close(); }
