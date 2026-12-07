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


test('legacy demo selections never enter the real-place itinerary', () => {
  const trip = { id: 'trip', title: 'Real trip', days: 1, start: '', pace: 'Balanced' as const, selected: ['hanok', 'nambu'] };
  const plan = planTripPlaces(trip, [{ id: 'saved', label: 'My saved place' }]);
  assert.deepEqual(plan.scheduled.map(p => p.originalId), ['saved']);
  assert.deepEqual(sampleSchedule(plan), { stops: [], unscheduled: [], review: false });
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
