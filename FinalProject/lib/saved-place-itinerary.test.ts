import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignPlaceDays, planTripPlaces, sampleSchedule } from './saved-place-itinerary.ts';
const places = Array.from({ length: 20 }, (_, i) => ({ id: String(i), label: `Place ${i}` }));
test('saved places receive balanced days and recompute for the trip length', () => {
  assert.deepEqual(assignPlaceDays(places.slice(0, 5), 3, 'Balanced').scheduled.map(p => p.day), [1, 2, 3, 1, 2]);
  assert.deepEqual(assignPlaceDays(places.slice(0, 4), 2, 'Balanced').scheduled.map(p => p.day), [1, 2, 1, 2]);
  assert.deepEqual(assignPlaceDays([], 3, 'Balanced'), { scheduled: [], unscheduled: [] });
  assert.throws(() => assignPlaceDays(places, 0, 'Balanced'));
});
test('pace limits never discard overflow or exceed a daily budget', () => {
  for (const [pace, capacity, buffer] of [['Chill', 360, 30], ['Balanced', 450, 20], ['Packed', 540, 10]] as const) {
    const plan = assignPlaceDays(places, 2, pace);
    assert.equal(plan.scheduled.length + plan.unscheduled.length, places.length);
    assert.equal(new Set([...plan.scheduled, ...plan.unscheduled].map(p => p.id)).size, places.length);
    for (const day of [1, 2]) {
      const count = plan.scheduled.filter(p => p.day === day).length;
      assert.ok(count * 90 + Math.max(0, count - 1) * (20 + buffer) <= capacity);
    }
  }
});


test('Google and catalog places share capacity and catalog projections keep all catalog entries', () => {
  const trip = { id: 'trip', title: 'Mixed', days: 1, start: '', pace: 'Chill' as const, selected: ['hanok', 'nambu'] };
  const google = [{ id: 'hanok', label: 'Lunch' }, { id: 'lunch', label: 'Garden' }];
  const plan = planTripPlaces(trip, google);
  assert.equal(new Set([...plan.scheduled, ...plan.unscheduled].map(p => p.id)).size, 4);
  const total = plan.scheduled.reduce((sum, p, i) => sum + p.duration + (i ? 50 : 0), 0);
  assert.ok(total <= 360);
  const projection = sampleSchedule(plan);
  assert.deepEqual([...projection.stops, ...projection.unscheduled].map(p => p.placeId).sort(), ['hanok', 'nambu']);
  assert.deepEqual(planTripPlaces(trip, google), planTripPlaces({ ...trip, schedule: projection }, google, true));
});

test('catalog removal survives reopening while a fresh preview can restore it', () => {
  const trip = { id: 'trip', title: 'Mixed', days: 2, start: '', pace: 'Balanced' as const, selected: ['hanok'], schedule: { stops: [], unscheduled: [{ placeId: 'hanok', reason: 'Removed from schedule.' }], review: false } };
  const google = [{ id: 'google', label: 'Lunch' }];
  assert.equal(planTripPlaces(trip, google, true).scheduled.length, 1);
  assert.equal(planTripPlaces(trip, google).scheduled.length, 2);
});

test('edited visit durations change the shared daily budget without losing places', () => {
  const trip = { id: 'trip', title: 'Edited', days: 1, start: '', pace: 'Balanced' as const, selected: [] };
  const google = [{ id: 'a', label: 'Long visit', minutes: 330 }, { id: 'b', label: 'Lunch', minutes: 90 }];
  const plan = planTripPlaces(trip, google);
  assert.deepEqual(plan.scheduled.map(p => [p.originalId, p.duration]), [['a', 330]]);
  assert.deepEqual(plan.unscheduled.map(p => p.originalId), ['b']);
  const shorter = planTripPlaces(trip, [{ ...google[0], minutes: 150 }, google[1]]);
  assert.equal(shorter.scheduled.length, 2);
  assert.equal(shorter.unscheduled.length, 0);
});
