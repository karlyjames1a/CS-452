import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarFilename, exportTripCalendar } from './calendar-export.ts';
import type { Trip } from './planner.ts';
const trip: Trip = { id: 'trip-1', title: 'Winter trip', days: 2, start: '2026-12-31', pace: 'Balanced', selected: [] };
const now = new Date('2026-12-06T12:34:56Z');
const unfold = (s: string) => s.replace(/\r\n /g, '');
test('exports Korea visit times as absolute UTC instants across year boundaries with costs and maps', () => {
  const result = exportTripCalendar(trip, [
    { id: 'a', label: 'Museum', planned_day: 2, stop_order: 0, minutes: 120, cost_won: 15000, place_id: 'museum' },
    { id: 'b', label: 'Market', planned_day: 2, stop_order: 1, minutes: 90, cost_won: 0 },
    { id: 'c', label: 'Later', planned_day: 0, stop_order: 0 },
  ], now);
  const content = unfold(result.content);
  assert.equal(result.eventCount, 2); assert.equal(result.unscheduledCount, 1);
  assert.match(content, /DTSTAMP:20261206T123456Z/);
  assert.match(content, /DTSTART:20270101T000000Z/); // 09:00 Korea
  assert.match(content, /DTEND:20270101T020000Z/);
  assert.match(content, /DTSTART:20270101T024000Z/); // 11:40 after travel/buffer
  assert.match(content, /₩15\\,000 estimated per person/);
  assert.match(content, /Free per person/);
  assert.match(content, /URL:https:\/\/www.google.com\/maps\/search/);
  assert.ok(!content.includes('SUMMARY:Later'));
  assert.equal((content.match(/BEGIN:VEVENT/g) ?? []).length, 2);
  assert.ok(content.endsWith('END:VCALENDAR\r\n'));
});
test('escapes injected content and folds Korean text to 75 UTF-8 octets with stable UIDs', () => {
  const places = [{ id: 'a', label: '한글'.repeat(50) + ',;\\\r\nBEGIN:VEVENT', cost_won: null }];
  const result = exportTripCalendar(trip, places, now);
  const unfolded = unfold(result.content);
  assert.equal(unfolded.split('\r\n').filter(l => l === 'BEGIN:VEVENT').length, 1);
  assert.ok(unfolded.includes('\\,\\;\\\\\\nBEGIN:VEVENT'));
  for (const line of result.content.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
  assert.match(unfolded, /Cost unknown per person/);
  const uid = (s: string) => unfold(s).split('\r\n').find(l => l.startsWith('UID:'));
  assert.equal(uid(result.content), uid(exportTripCalendar(trip, [{ ...places[0], planned_day: 2, stop_order: 0 }], new Date()).content));
  assert.equal(calendarFilename('../../한글\r\n'), 'trip-itinerary.ics');
});
test('requires a real start date and scheduled stops', () => {
  for (const start of ['', '2026-02-30', 'invalid']) assert.throws(() => exportTripCalendar({ ...trip, start }, [{ id: 'a', label: 'A' }]), /start date/);
  assert.throws(() => exportTripCalendar(trip, []), /at least one/);
  assert.throws(() => exportTripCalendar(trip, [{ id: 'a', label: 'A', planned_day: 0, stop_order: 0 }]), /at least one/);
});

test('subscription feeds stay valid when all stops or dates are removed', () => {
  assert.equal(exportTripCalendar(trip, [], now, true).eventCount, 0);
  const cleared = exportTripCalendar({ ...trip, start: '' }, [{ id: 'a', label: 'Museum' }], now, true);
  assert.equal(cleared.eventCount, 0);
  assert.match(cleared.content, /END:VCALENDAR/);
  assert.ok(!cleared.content.includes('BEGIN:VEVENT'));
});
