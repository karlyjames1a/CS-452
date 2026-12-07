import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkVisit, type PlaceHours } from './opening-hours.ts';
const base: PlaceHours = { checkedDate: '2026-12-06', timeZone: { id: 'Asia/Seoul' }, regularOpeningHours: { periods: [{ open: { day: 1, hour: 10 }, close: { day: 1, hour: 17 } }] } };
test('weekly hours check whole visits, closed days and unknown hours', () => {
  assert.equal(checkVisit(base, '2026-12-14', 600, 90).status, 'open');
  assert.match(checkVisit(base, '2026-12-14', 990, 90).text, /past closing/);
  assert.match(checkVisit(base, '2026-12-14', 540, 90).text, /arrival/);
  assert.match(checkVisit(base, '2026-12-15', 600, 90).text, /Closed on this day/);
  assert.equal(checkVisit({ ...base, regularOpeningHours: undefined }, '2026-12-14', 600, 90).status, 'unknown');
  assert.equal(checkVisit({ ...base, timeZone: undefined }, '2026-12-14', 600, 90).status, 'unknown');
});
test('dated exceptions override regular hours only within their seven-day window', () => {
  const h: PlaceHours = { ...base, currentOpeningHours: { periods: [] } };
  assert.match(checkVisit(h, '2026-12-07', 600, 90).text, /Closed on this day/);
  assert.equal(checkVisit(h, '2026-12-14', 600, 90).status, 'open');
  h.currentOpeningHours = { periods: [{ open: { date: { year: 2026, month: 12, day: 7 }, hour: 12 }, close: { date: { year: 2026, month: 12, day: 7 }, hour: 18 } }] };
  assert.equal(checkVisit(h, '2026-12-07', 720, 90).status, 'open');
  assert.match(checkVisit(h, '2026-12-07', 600, 90).text, /arrival/);
});
test('overnight and split hours, 24/7, permanent closure and missing dates', () => {
  const overnight: PlaceHours = { ...base, regularOpeningHours: { periods: [{ open: { day: 6, hour: 22 }, close: { day: 0, hour: 3 } }] } };
  assert.equal(checkVisit(overnight, '2026-12-20', 60, 90).status, 'open');
  const split: PlaceHours = { ...base, regularOpeningHours: { periods: [{ open: { day: 1, hour: 9 }, close: { day: 1, hour: 12 } }, { open: { day: 1, hour: 14 }, close: { day: 1, hour: 18 } }] } };
  assert.match(checkVisit(split, '2026-12-14', 690, 90).text, /break/);
  assert.equal(checkVisit({ ...base, regularOpeningHours: { periods: [{ open: { day: 0, hour: 0 } }] } }, '2026-12-14', 540, 90).status, 'open');
  assert.match(checkVisit({ ...base, businessStatus: 'CLOSED_PERMANENTLY' }, '2026-12-14', 600, 90).text, /permanently/);
  assert.equal(checkVisit(base, '', 600, 90).status, 'unknown');
});
