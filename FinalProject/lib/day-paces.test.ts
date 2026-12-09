import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayPace, type Trip } from './planner.ts';
import { assignPlaceDays, moveTripStop, planTripPlaces } from './saved-place-itinerary.ts';
import { todayPlan } from './today.ts';
import { exportTripCalendar } from './calendar-export.ts';
const trip: Trip = { id: 'trip', title: 'Mixed pace', days: 2, start: '2026-12-08', pace: 'Balanced', dayPaces: { '1': 'Chill', '2': 'Packed' }, selected: [] };
test('daily capacities balance stops into available days without discarding overflow', () => {
  const places = Array.from({ length: 10 }, (_, i) => ({ id: String(i), label: String(i) }));
  const plan = assignPlaceDays(places, 2, trip.pace, trip.dayPaces);
  assert.equal(plan.scheduled.filter(p => p.day === 1).length, 2);
  assert.equal(plan.scheduled.filter(p => p.day === 2).length, 4);
  assert.equal(plan.unscheduled.length, 4);
  assert.equal(dayPace({ pace: 'Chill' }, 3), 'Chill');
  assert.equal(dayPace(trip, 3), 'Balanced');
});
test('day pace sets visit buffers consistently in Today and exported calendars', () => {
  const places = Array.from({ length: 4 }, (_, i) => ({ id: String(i), label: String(i) }));
  assert.equal(todayPlan(trip, places, trip.start).stops[1].start, 680);
  assert.equal(todayPlan(trip, places, '2026-12-09').stops[1].start, 660);
  const content = exportTripCalendar(trip, places, new Date('2026-12-08T00:00:00Z')).content;
  assert.ok(content.includes('DTSTART:20261208T022000Z'));
  assert.ok(content.includes('DTSTART:20261209T020000Z'));
});
test('manual moves use the destination day pace and lower pace preserves overflow stops', () => {
  const places = Array.from({ length: 4 }, (_, i) => ({ id: String(i), label: String(i), planned_day: i === 3 ? 2 : 1, stop_order: i }));
  const packed = { ...trip, dayPaces: { '1': 'Packed' as const, '2': 'Chill' as const } };
  assert.equal(moveTripStop(packed, places, '3', 1).filter(p => p.planned_day === 1).length, 4);
  assert.throws(() => moveTripStop(trip, places, '3', 1), /day is full/);
  const plan = planTripPlaces(trip, places);
  assert.equal(plan.scheduled.length + plan.unscheduled.length, 4);
  assert.equal(plan.unscheduled.length, 1);
});
