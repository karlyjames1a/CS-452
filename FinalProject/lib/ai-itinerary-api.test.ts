import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POST } from '../app/api/itinerary/route.ts';
test('AI endpoint checks access and quota, protects provider content, and rejects invalid plans without writes', async () => {
  const names = ['OPENAI_API_KEY', 'OPENAI_MODEL', 'AI_ENABLED', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
  const original = names.map(n => process.env[n]), originalFetch = globalThis.fetch;
  const id = 'a0000000-0000-4000-8000-000000000001';
  let allowed = true, accessible = true, calls = 0, invalid = false, incomplete = false;
  try {
    names.forEach((n, i) => { process.env[n] = ['server-secret', 'gpt-4.1-mini', 'true', 'https://ai-test.supabase.co', 'public-test'][i]; });
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) return Response.json({ id });
      if (url.includes('/rest/v1/trips?')) return accessible ? Response.json({ id, title: 'My trip', day_count: 1, start_date: null, pace: 'Balanced' }) : Response.json({ message: 'denied' }, { status: 403 });
      if (url.includes('/rest/v1/google_trip_stops?')) return Response.json([{ id, label: 'PRIVATE GOOGLE TITLE', minutes: 90, planned_day: null, stop_order: null, category_id: 'food', use_place_title: true }]);
      if (url.includes('/rest/v1/trip_day_paces?')) return Response.json([]);
      if (url.includes('/rest/v1/categories?')) return Response.json([{ id: 'food', name_en: 'Food' }]);
      if (url.includes('/rest/v1/rpc/claim_ai_itinerary')) return Response.json(allowed);
      assert.equal(url, 'https://api.openai.com/v1/responses');
      calls++;
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer server-secret');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.equal(body.model, 'gpt-4.1-mini');
      assert.equal(body.text.format.strict, true);
      assert.equal(JSON.stringify(body).includes('PRIVATE GOOGLE TITLE'), false);
      assert.equal(JSON.parse(body.input).stops[0].category, 'Food');
      return Response.json({ status: incomplete ? 'incomplete' : 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ placements: [{ id: invalid ? 'invented' : id, planned_day: 1, stop_order: 0 }] }) }] }] });
    };
    const request = (auth = true) => new Request('http://localhost/api/itinerary', { method: 'POST', headers: auth ? { Authorization: 'Bearer token' } : {}, body: JSON.stringify({ tripId: id, preferences: 'Food first' }) });
    assert.equal((await POST(request(false))).status, 401);
    accessible = false;
    assert.equal((await POST(request())).status, 403);
    accessible = true; allowed = false;
    assert.equal((await POST(request())).status, 429);
    assert.equal(calls, 0);
    allowed = true;
    const response = await POST(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).placements[0].id, id);
    invalid = true;
    assert.equal((await POST(request())).status, 502);
    invalid = false; incomplete = true;
    assert.equal((await POST(request())).status, 502);
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
    names.forEach((n, i) => { if (original[i] === undefined) delete process.env[n]; else process.env[n] = original[i]; });
  }
});
