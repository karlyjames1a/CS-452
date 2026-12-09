import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupNearbyStops, loadTripCoordinates, validCoordinate } from './proximity-planner.ts';
import { validateAIPlacements } from './ai-itinerary.ts';
import type { Trip } from './planner.ts';
const trip: Trip = { id: 'trip', title: 'Trip', days: 2, start: '', pace: 'Balanced', selected: [] };
const places = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id, minutes: 90 }));
const layout = places.map((p, i) => ({ id: p.id, planned_day: i < 2 ? 1 : 2, stop_order: i % 2 }));
const coordinates = new Map([
  ['a', { latitude: 35, longitude: 127 }], ['b', { latitude: 35, longitude: 129 }],
  ['c', { latitude: 35.001, longitude: 127 }], ['d', { latitude: 35.001, longitude: 129 }],
]);
test('nearby grouping separates distant clusters while preserving daily counts, capacity and all identities', () => {
  const result = groupNearbyStops(trip, places, layout, coordinates);
  const day = (id: string) => result.find(p => p.id === id)!.planned_day;
  assert.equal(day('a'), day('c'));
  assert.equal(day('b'), day('d'));
  assert.notEqual(day('a'), day('b'));
  assert.equal(result.filter(p => p.planned_day === 1).length, 2);
  validateAIPlacements(result, trip, places);
  assert.deepEqual(layout.map(p => p.planned_day), [1, 1, 2, 2]);
  assert.equal(groupNearbyStops(trip, places, layout, new Map()), layout);
});
test('nearby grouping cannot exchange stops when different daily capacities would be exceeded', () => {
  const varied = places.map((p, i) => ({ ...p, minutes: [300, 170, 40, 40][i] }));
  const dailyTrip = { ...trip, dayPaces: { '1': 'Packed' as const, '2': 'Chill' as const } };
  const result = groupNearbyStops(dailyTrip, varied, layout, coordinates);
  validateAIPlacements(result, dailyTrip, varied);
  assert.equal(result.find(p => p.id === 'a')!.planned_day, 1);
  assert.equal(result.length, 4);
  const overflow = [...layout.slice(0, 3), { id: 'd', planned_day: 0, stop_order: 0 }];
  assert.equal(groupNearbyStops(trip, places, overflow, coordinates).find(p => p.id === 'd')!.planned_day, 0);
});
test('within-day ordering keeps nearby pairs together instead of backtracking', () => {
  const oneDay = { ...trip, days: 1, pace: 'Packed' as const };
  const original = places.map((p, i) => ({ id: p.id, planned_day: 1, stop_order: i }));
  const result = groupNearbyStops(oneDay, places, original, coordinates);
  const index = (id: string) => result.findIndex(p => p.id === id);
  assert.equal(Math.abs(index('a') - index('c')), 1);
  assert.equal(Math.abs(index('b') - index('d')), 1);
  validateAIPlacements(result, oneDay, places);
});
test('location lookup reserves existing quota before each minimal-field request and safely handles failures', async () => {
  const original = globalThis.fetch;
  let claims = 0, calls = 0, allowed = false, malformed = false;
  try {
    globalThis.fetch = async (_input, init) => {
      calls++;
      assert.ok(claims >= calls);
      assert.equal(new Headers(init?.headers).get('X-Goog-FieldMask'), 'location');
      assert.equal(init?.cache, 'no-store');
      return Response.json({ location: malformed ? { latitude: 999, longitude: 0 } : { latitude: 35, longitude: 127 } });
    };
    const saved = places.slice(0, 2).map(p => ({ ...p, place_id: p.id }));
    const claim = async () => { claims++; return allowed; };
    assert.equal((await loadTripCoordinates(saved, 'private-key', claim)).size, 0);
    assert.equal(calls, 0);
    allowed = true;
    assert.equal((await loadTripCoordinates(saved, 'private-key', claim)).size, 2);
    malformed = true;
    assert.equal((await loadTripCoordinates(saved, 'private-key', claim)).size, 0);
    const before = calls;
    assert.equal((await loadTripCoordinates(Array.from({ length: 21 }, () => saved[0]), 'private-key', claim)).size, 0);
    assert.equal(calls, before);
    assert.equal(validCoordinate({ latitude: NaN, longitude: 127 }), false);
    assert.equal(validCoordinate(null), false);
  } finally { globalThis.fetch = original; }
});
