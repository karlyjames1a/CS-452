import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiPreviewDay, previewClock, separateFoodStops, fitAIPlacements, validateAIPlacements } from './ai-itinerary.ts';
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
  assert.equal(result.filter(p => p.planned_day === 1).length, 2);
  assert.equal(result.filter(p => p.planned_day === 2).length, 2);
  assert.doesNotThrow(() => validateAIPlacements(result, trip, places));
  assert.deepEqual(new Set(result.map(p => p.id)), new Set(places.map(p => p.id)));
});
test('capacity repair retains intentional overflow and rejects invalid identities', () => {
  const shortTrip = { ...trip, days: 1 };
  const result = fitAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), shortTrip, places);
  assert.equal(result.filter(p => p.planned_day === 0).length, 2);
  assert.throws(() => fitAIPlacements(placements.slice(1), trip, places));
  assert.throws(() => fitAIPlacements(placements.map(p => ({ ...p, id: 'invented' })), trip, places));
  assert.throws(() => fitAIPlacements(placements.map(p => ({ ...p, id: '0' })), trip, places));
  const intentional = placements.map(p => ({ ...p, planned_day: 0 }));
  assert.ok(fitAIPlacements(intentional, trip, places).every(p => p.planned_day === 0));
  const longStops = places.map(p => ({ ...p, minutes: 540 }));
  assert.ok(fitAIPlacements(placements.map(p => ({ ...p, planned_day: 1 })), shortTrip, longStops).every(p => p.planned_day === 0));
});

test('food separation runs on the final order without changing days, capacity or overflow', () => {
  const foodPlaces = places.map((p, i) => ({ ...p, category: i < 2 ? 'Food' : 'Culture' }));
  const result = separateFoodStops(trip, foodPlaces, placements);
  assert.deepEqual(result.map(p => p.id), ['2', '0', '3', '1']);
  assert.ok(result.every(p => p.planned_day === 2));
  assert.doesNotThrow(() => validateAIPlacements(result, trip, foodPlaces));
  assert.deepEqual(separateFoodStops(trip, foodPlaces, result), result);
  const withOverflow = placements.map((p, i) => i === 3 ? { ...p, planned_day: 0 } : p);
  const separated = separateFoodStops(trip, foodPlaces, withOverflow);
  assert.equal(separated.find(p => p.id === '3')?.planned_day, 0);
  assert.deepEqual(separated.filter(p => p.planned_day === 2).map(p => p.id), ['0', '2', '1']);
  const allFood = foodPlaces.map(p => ({ ...p, category: 'Food' }));
  assert.equal(separateFoodStops(trip, allFood, placements).length, 4);
});
test('AI preview shows 9 AM visits, travel and the selected daily pace buffer', () => {
  const saved = places.map((p, i) => ({ ...p, planned_day: i < 2 ? 1 : 2, stop_order: i % 2 }));
  const first = aiPreviewDay(trip, saved, 1);
  const second = aiPreviewDay(trip, saved, 2);
  assert.deepEqual(first.map(p => [p.start, p.end]), [[540, 630], [680, 770]]);
  assert.deepEqual(second.map(p => [p.start, p.end]), [[540, 630], [660, 750]]);
  assert.equal(previewClock(first[0].start), '9:00 AM');
  assert.equal(previewClock(first[1].end), '12:50 PM');
  assert.equal(previewClock(720), '12:00 PM');
  assert.deepEqual(aiPreviewDay({ ...trip, days: 3 }, saved, 3), []);
});
