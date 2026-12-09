import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAIPlacements } from './ai-itinerary.ts';
import type { Trip } from './planner.ts';
const trip: Trip = { id: 'trip', title: 'Trip', days: 2, start: '', pace: 'Balanced', dayPaces: { '1': 'Chill', '2': 'Packed' }, selected: [] };
const places = Array.from({ length: 4 }, (_, i) => ({ id: String(i), label: 'Stop', minutes: 90 }));
const placements = places.map((p, i) => ({ id: p.id, planned_day: 2, stop_order: i }));
test('AI placements enforce daily pace, exact saved identities and unique positions', () => {
  assert.deepEqual(validateAIPlacements(placements, trip, places), placements);
  assert.throws(() => validateAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), trip, places));
  assert.throws(() => validateAIPlacements(placements.slice(1), trip, places));
  assert.throws(() => validateAIPlacements(placements.map(p => ({ ...p, id: 'invented' })), trip, places));
  assert.throws(() => validateAIPlacements(placements.map(p => ({ ...p, stop_order: 0 })), trip, places));
  assert.throws(() => validateAIPlacements(placements.map(p => ({ ...p, planned_day: null })), trip, places));
  assert.deepEqual(validateAIPlacements(placements.map(p => ({ ...p, planned_day: 0 })), trip, places).length, 4);
});
