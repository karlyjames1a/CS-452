import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripDemoPlaces } from './demo-cleanup.ts';

test('old browser and cloud demo selections are removed without changing real trip inputs', () => {
  const original = { username: 'Reader', wishlist: ['hanok', 'real-catalog-id'], trips: [{
    id: 'my-trip', title: 'My trip', days: 3, start: '2026-12-20', pace: 'Balanced' as const,
    selected: ['40000000-0000-4000-8000-000000000001', 'real-catalog-id'],
    schedule: { review: true, stops: [{ placeId: 'hanok', day: 1, duration: 120 }, { placeId: 'real-catalog-id', day: 2, duration: 60 }], unscheduled: [{ placeId: 'nambu', reason: 'No room' }] },
  }] };
  const cleaned = stripDemoPlaces(original);
  assert.deepEqual(cleaned.wishlist, ['real-catalog-id']);
  assert.deepEqual(cleaned.trips[0].selected, ['real-catalog-id']);
  assert.deepEqual(cleaned.trips[0].schedule?.stops, [{ placeId: 'real-catalog-id', day: 2, duration: 60 }]);
  assert.deepEqual(cleaned.trips[0].schedule?.unscheduled, []);
  assert.equal(cleaned.trips[0].id, original.trips[0].id);
  assert.equal(cleaned.trips[0].start, original.trips[0].start);
  assert.equal(cleaned.trips[0].pace, original.trips[0].pace);
  assert.equal(original.trips[0].selected.length, 2);
  assert.deepEqual(stripDemoPlaces(cleaned), cleaned);
});
