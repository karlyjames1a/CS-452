import { test } from 'node:test';
import assert from 'node:assert/strict';
import { koreaDate, todayPlan, tripsOnDate } from './today.ts';
import type { Trip } from './planner.ts';
const trip: Trip = { id: 'trip', title: 'Trip', start: '2026-12-06', days: 2, pace: 'Balanced', selected: [] };
test('today uses Korea midnight and includes overlapping trips on both boundary dates', () => {
  assert.equal(koreaDate(new Date('2026-12-06T14:59:59Z')), '2026-12-06');
  assert.equal(koreaDate(new Date('2026-12-06T15:00:00Z')), '2026-12-07');
  const trips = [trip, { ...trip, id: 'shared', access: 'editor' as const, start: '2026-12-07' }, { ...trip, id: 'undated', start: '' }, { ...trip, id: 'invalid', start: '2026-02-30' }];
  assert.deepEqual(tripsOnDate(trips, '2026-12-06').map(t => t.id), ['trip']);
  assert.deepEqual(tripsOnDate(trips, '2026-12-07').map(t => t.id), ['trip', 'shared']);
  assert.deepEqual(tripsOnDate(trips, '2026-12-08').map(t => t.id), ['shared']);
  assert.deepEqual(tripsOnDate(trips, '2026-12-09'), []);
});
test('today uses the full itinerary assignments and calculates matching start and finish times', () => {
  const places = ['First', 'Second', 'Third', 'Fourth'].map((label, index) => ({ id: String(index), label, minutes: 90, cost_won: index ? null : 10000 }));
  const first = todayPlan(trip, places, '2026-12-06');
  const second = todayPlan(trip, places, '2026-12-07');
  assert.equal(first.day, 1);
  assert.deepEqual(first.stops.map(s => [s.label, s.start, s.finish]), [['First', 540, 630], ['Third', 670, 760]]);
  assert.deepEqual(second.stops.map(s => s.label), ['Second', 'Fourth']);
  assert.deepEqual(todayPlan(trip, places, '2026-12-08').stops, []);
  const overflow = todayPlan({ ...trip, days: 1 }, places.map(p => ({ ...p, minutes: 450 })), trip.start);
  assert.equal(overflow.stops.length, 1);
  assert.equal(overflow.unscheduled, 3);
});

test('Today follows saved manual days and stop order', () => {
  const custom = [
    { id: 'a', label: 'A', planned_day: 2, stop_order: 1 },
    { id: 'b', label: 'B', planned_day: 2, stop_order: 0 },
    { id: 'c', label: 'C', planned_day: 0, stop_order: 0 },
  ];
  assert.deepEqual(todayPlan(trip, custom, '2026-12-07').stops.map(p => [p.label, p.start]), [['B', 540], ['A', 670]]);
  assert.equal(todayPlan(trip, custom, '2026-12-06').stops.length, 0);
});
