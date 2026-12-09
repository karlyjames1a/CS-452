import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitAIPlacements, validateAIPlacements } from './ai-itinerary.ts';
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
test('overfilled AI days are redistributed within per-day pace limits', () => {
  const result = fitAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), trip, places);
  assert.equal(result.filter(p => p.planned_day === 1).length, 3);
  assert.equal(result.filter(p => p.planned_day === 2).length, 1);
  assert.doesNotThrow(() => validateAIPlacements(result, trip, places));
  assert.deepEqual(new Set(result.map(p => p.id)), new Set(places.map(p => p.id)));
});
test('capacity repair retains intentional overflow and rejects invalid identities', () => {
  const shortTrip = { ...trip, days: 1 };
  const result = fitAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), shortTrip, places);
  assert.equal(result.filter(p => p.planned_day === 0).length, 1);
  assert.throws(() => fitAIPlacements(placements.slice(1), trip, places));
  assert.throws(() => fitAIPlacements(placements.map(p => ({ ...p, id: 'invented' })), trip, places));
  assert.throws(() => fitAIPlacements(placements.map(p => ({ ...p, id: '0' })), trip, places));
  const intentional = placements.map(p => ({ ...p, planned_day: 0 }));
  assert.ok(fitAIPlacements(intentional, trip, places).every(p => p.planned_day === 0));
  const longStops = places.map(p => ({ ...p, minutes: 540 }));
  assert.ok(fitAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), shortTrip, longStops).every(p => p.planned_day === 0));
});
