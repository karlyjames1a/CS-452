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
  for (const file of [...migrations.map(f => `migrations/${f}`), 'seed.sql', 'tests/authorization.sql', 'tests/connected_planner.sql', 'tests/google_places.sql', 'tests/google_wishlist.sql']) {
    await db.exec(await readFile(new URL(file, folder), 'utf8'));
    console.log(`PASS ${file}`);
  }
  const tables = await db.query(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`);
  if (tables.rows.length) throw new Error('Application tables without RLS');
  await db.exec(await readFile(new URL('seed.sql', folder), 'utf8'));
  const result = await db.query('select count(*)::int as count from public.locations');
  if (result.rows[0].count !== 6) throw new Error('Demo seed is not idempotent');
  console.log('PASS all public tables have RLS; demo seed reruns without duplicates');
} finally { await db.close(); }
