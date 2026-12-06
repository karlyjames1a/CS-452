import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../app/api/places/route.ts';
import { normalizeGooglePlace } from './google-places.ts';
test('Google search authenticates, caps usage, supports ID refresh and hides provider errors', async () => {
  const original = globalThis.fetch;
  const names = ['GOOGLE_PLACES_API_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
  const previous = names.map(n => process.env[n]);
  names.forEach((n, i) => { process.env[n] = ['synthetic-secret', 'https://supabase.test', 'synthetic-public'][i]; });
  let mode = 'ok', calls = 0;
  const place = { id: 'test_ID', displayName: { text: 'Shrine' }, formattedAddress: 'Jeonju', editorialSummary: { text: 'A historic shrine with peaceful grounds.' }, location: { latitude: 35.8, longitude: 127.1 } };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('/auth/v1/user')) return Response.json({ id: 'a0000000-0000-4000-8000-000000000001' });
    if (url.includes('claim_google_search')) return Response.json(mode !== 'quota');
    calls++;
    assert.ok(url.startsWith('https://places.googleapis.com/v1/places'));
    assert.equal(new Headers(init?.headers).get('X-Goog-Api-Key'), 'synthetic-secret');
    assert.equal(init?.cache, 'no-store');
    const fields = new Headers(init?.headers).get('X-Goog-FieldMask')?.split(',');
    if (mode === 'title') assert.deepEqual(fields, ['id', 'displayName']);
    else assert.ok(fields?.includes(url.includes('searchText') ? 'places.editorialSummary' : 'editorialSummary'));
    if (mode === 'failure') return Response.json({ error: 'synthetic-secret' }, { status: 403 });
    return Response.json(url.includes('searchText') ? { places: [place] } : place);
  };
  const req = (q: string, auth = true) => new Request(`https://example.test/api/places?${q}`, { headers: auth ? { Authorization: 'Bearer token' } : {} });
  try {
    assert.equal((await GET(req('id=../invalid'))).status, 400);
    assert.equal((await GET(req('q=Shrine', false))).status, 401);
    assert.equal(calls, 0);
    const result = await GET(req('q=Shrine'));
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    const found = (await result.json()).results[0];
    assert.equal(found.name, 'Shrine');
    assert.equal(found.description, place.editorialSummary.text);
    assert.equal(normalizeGooglePlace({ ...place, editorialSummary: undefined })?.description, undefined);
    assert.equal(normalizeGooglePlace({ ...place, editorialSummary: { text: 42 } })?.description, undefined);
    assert.equal(normalizeGooglePlace({ ...place, editorialSummary: { text: '  ' } })?.description, undefined);
    assert.equal((await (await GET(req('id=test_ID'))).json()).results[0].id, 'test_ID');
    mode = 'title';
    assert.deepEqual((await (await GET(req('id=test_ID&titleOnly=1'))).json()).results, [{ id: 'test_ID', name: 'Shrine' }]);
    mode = 'quota'; assert.equal((await GET(req('q=Shrine'))).status, 429); assert.equal(calls, 3);
    mode = 'failure'; const failed = await GET(req('q=Shrine')); assert.equal(failed.status, 502); assert.ok(!(await failed.text()).includes('synthetic-secret'));
    assert.equal(normalizeGooglePlace({ ...place, location: { latitude: NaN, longitude: 127 } }), null);
  } finally { globalThis.fetch = original; names.forEach((n, i) => { if (previous[i] === undefined) delete process.env[n]; else process.env[n] = previous[i]; }); }
});
