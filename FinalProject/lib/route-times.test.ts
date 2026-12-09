import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeLegs, routeMinutes, routeKey, travelMinutes } from './route-times.ts';
import { todayPlan } from './today.ts';
import { exportTripCalendar } from './calendar-export.ts';
import type { Trip } from './planner.ts';
test('Google seconds round up; invalid durations retain the fallback and zero remains valid', () => {
  assert.equal(routeMinutes('61.5s'), 2);
  assert.equal(routeMinutes('0s'), 0);
  for (const bad of [undefined, 'NaNs', '-1s', '123', '999999999s']) assert.equal(routeMinutes(bad), null);
  assert.equal(travelMinutes({}, 'a', 'b'), 20);
  assert.equal(travelMinutes({ [routeKey('a', 'b')]: 0 }, 'a', 'b'), 0);
});
test('legs connect adjacent stops within each day, including interleaved automatic assignments', () => {
  const stops = [{ day: 1, place_id: 'a' }, { day: 2, place_id: 'b' }, { day: 1, place_id: 'c' }, { day: 2, place_id: 'd' }];
  assert.deepEqual(routeLegs(stops).map(p => [p.from.place_id, p.to.place_id]), [['a', 'c'], ['b', 'd']]);
});
test('route estimates update times and exports without changing saved days or order', () => {
  const trip: Trip = { id: 'trip', title: 'Korea', start: '2026-12-07', days: 1, pace: 'Balanced', selected: [] };
  const places = ['a', 'b'].map((id, i) => ({ id, place_id: id, label: id, minutes: 90, planned_day: 1, stop_order: i }));
  const times = { [routeKey('a', 'b')]: 60 };
  assert.deepEqual(todayPlan(trip, places, trip.start, times).stops.map(p => [p.label, p.start, p.finish]), [['a', 540, 630], ['b', 710, 800]]);
  const content = exportTripCalendar(trip, places, new Date('2026-12-07T00:00:00Z'), false, times).content;
  assert.ok(content.includes('DTSTART:20261207T025000Z'));
  assert.equal(todayPlan(trip, places, trip.start).stops[1].start, 670);
});
