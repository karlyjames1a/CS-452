import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../app/api/routes/route.ts';

test('routes endpoint authenticates, checks membership and reserves quota before a basic provider request', async () => {
  const names = ['GOOGLE_ROUTES_API_KEY', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] as const;
  const savedEnv = names.map(name => process.env[name]);
  const savedFetch = globalThis.fetch;
  let providerCalls = 0, allowed = true, accessible = true;
  const from = 'a0000000-0000-4000-8000-000000000001';
  const to = 'a0000000-0000-4000-8000-000000000002';
  try {
    process.env.GOOGLE_ROUTES_API_KEY = 'test-server-key';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://routes-test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-public-key';
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) return Response.json({ id: from });
      if (url.includes('/rest/v1/google_trip_stops')) return Response.json(accessible ? [{ id: from, place_id: 'place_a' }, { id: to, place_id: 'place_b' }] : []);
      if (url.includes('/rest/v1/rpc/claim_google_route')) return Response.json(allowed);
      assert.equal(url, 'https://routes.googleapis.com/directions/v2:computeRoutes');
      providerCalls++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.travelMode, 'DRIVE');
      assert.equal(body.routingPreference, 'TRAFFIC_UNAWARE');
      assert.equal(body.optimizeWaypointOrder, undefined);
      assert.equal(body.departureTime, undefined);
      assert.equal(new Headers(init?.headers).get('X-Goog-FieldMask'), 'routes.duration');
      return Response.json({ routes: [{ duration: '125s' }] });
    };
    const request = (auth = true) => new Request('http://localhost/api/routes', { method: 'POST', headers: auth ? { Authorization: 'Bearer test-token' } : {}, body: JSON.stringify({ tripId: from, from, to, mode: 'DRIVE' }) });
    assert.equal((await POST(request(false))).status, 401);
    assert.equal(providerCalls, 0);
    accessible = false;
    assert.equal((await POST(request())).status, 403);
    assert.equal(providerCalls, 0);
    accessible = true; allowed = false;
    assert.equal((await POST(request())).status, 429);
    assert.equal(providerCalls, 0);
    allowed = true;
    const response = await POST(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { minutes: 3 });
    assert.equal(providerCalls, 1);
  } finally {
    globalThis.fetch = savedFetch;
    names.forEach((name, i) => { if (savedEnv[i] === undefined) delete process.env[name]; else process.env[name] = savedEnv[i]; });
  }
});
