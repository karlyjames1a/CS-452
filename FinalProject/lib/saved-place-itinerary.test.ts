import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignPlaceDays, planTripPlaces, sampleSchedule, moveTripStop, stopLayout } from './saved-place-itinerary.ts';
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

test('manual days and order survive reload and new automatic additions', () => {
  const custom = [
    { id: 'a', label: 'First added', planned_day: 2, stop_order: 0 },
    { id: 'b', label: 'Second added', planned_day: 1, stop_order: 1 },
    { id: 'c', label: 'Third added', planned_day: 1, stop_order: 0 },
    { id: 'd', label: 'Not scheduled', planned_day: 0, stop_order: 0 },
    { id: 'e', label: 'New automatic stop' },
  ];
  const plan = assignPlaceDays(JSON.parse(JSON.stringify(custom)), 2, 'Balanced');
  assert.deepEqual(plan.scheduled.filter(p => p.day === 1).map(p => p.id), ['c', 'b']);
  assert.deepEqual(plan.scheduled.filter(p => p.day === 2).map(p => p.id), ['a', 'e']);
  assert.deepEqual(plan.unscheduled.map(p => p.id), ['d']);
  assert.deepEqual(assignPlaceDays(custom, 1, 'Balanced').unscheduled.map(p => p.id), ['d', 'a']);
});

test('moving a stop freezes the plan, preserves unscheduled items, and reorders a single day', () => {
  const trip = { id: 'trip', title: 'Moving', days: 2, start: '', pace: 'Balanced' as const, selected: [] };
  const google = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id }));
  const moved = moveTripStop(trip, google, 'c', 2);
  const after = google.map(p => ({ ...p, ...moved.find(m => m.id === p.id) }));
  assert.deepEqual(planTripPlaces(trip, after).scheduled.filter(p => p.day === 1).map(p => p.originalId), ['a']);
  assert.deepEqual(planTripPlaces(trip, after).scheduled.filter(p => p.day === 2).map(p => p.originalId), ['b', 'd', 'c']);
  const reordered = moveTripStop(trip, after, 'c', 2, -1);
  assert.deepEqual(reordered.filter(p => p.planned_day === 2).map(p => p.id), ['b', 'c', 'd']);
  const removed = moveTripStop(trip, after, 'c', 0);
  const custom = after.map(p => ({ ...p, ...removed.find(m => m.id === p.id) }));
  assert.deepEqual(planTripPlaces(trip, custom).unscheduled.map(p => p.originalId), ['c']);
  assert.equal(moveTripStop(trip, custom, 'c', 1).find(p => p.id === 'c')?.planned_day, 1);
  assert.throws(() => moveTripStop(trip, google, 'a', 3), /within this trip/);
  const full = google.map(p => ({ ...p, minutes: 300 }));
  assert.throws(() => moveTripStop(trip, full, 'a', 2), /day is full/);
  assert.deepEqual(stopLayout([{ id: 'z', label: 'z' }, { id: 'a', label: 'a', planned_day: 2, stop_order: 1 }]).map(p => [p.id, p.planned_day, p.stop_order, p.minutes]), [['a', 2, 1, 90], ['z', null, null, 90]]);
});
