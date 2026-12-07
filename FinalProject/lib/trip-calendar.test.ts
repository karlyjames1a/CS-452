import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarDays, datedTrips, shiftMonth } from './trip-calendar.ts';
import type { Trip } from './planner.ts';
const trip = (id: string, start: string, days: number): Trip => ({ id, title: id, start, days, pace: 'Balanced', selected: [] });

test('calendar includes both ends of a trip across year boundaries and overlapping trips', () => {
  const trips = [trip('Winter break', '2026-12-30', 4), trip('New year', '2027-01-01', 1), trip('No dates', '', 3)];
  const days = calendarDays('2027-01-01', trips);
  assert.equal(days.length, 42);
  assert.equal(days[0].date, '2026-12-27');
  assert.deepEqual(days.find(d => d.date === '2027-01-01')?.trips.map(t => t.id), ['Winter break', 'New year']);
  assert.deepEqual(days.find(d => d.date === '2027-01-02')?.trips.map(t => t.id), ['Winter break']);
  assert.equal(days.find(d => d.date === '2027-01-03')?.trips.length, 0);
  assert.equal(days.find(d => d.date === '2026-12-30')?.inMonth, false);
});

test('leap dates, cleared dates and month navigation are calendar-safe', () => {
  const trips = [trip('Leap', '2028-02-28', 3), trip('Invalid', '2027-02-29', 1), trip('Cleared', '', 3)];
  assert.deepEqual(datedTrips(trips).map(t => t.id), ['Leap']);
  assert.equal(calendarDays('2028-02-01', trips).find(d => d.date === '2028-02-29')?.trips.length, 1);
  assert.equal(calendarDays('2028-03-01', trips).find(d => d.date === '2028-03-01')?.trips.length, 1);
  assert.equal(shiftMonth('2026-12-01', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-01', -1), '2026-12-01');
  assert.equal(calendarDays('2028-02-01', []).filter(d => d.inMonth).length, 29);
});
