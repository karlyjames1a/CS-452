// Google hours stay in component memory, never in saved trip data.
type Point = { day?: number; hour?: number; minute?: number; date?: { year: number; month: number; day: number } };
type Hours = { periods?: { open?: Point; close?: Point }[] };
export type PlaceHours = { checkedDate: string; businessStatus?: string; timeZone?: { id?: string }; regularOpeningHours?: Hours; currentOpeningHours?: Hours; attributions?: { provider?: string; providerUri?: string }[] };
const DAY = 1440;
function dateNumber(value: string) { return Date.parse(`${value}T00:00:00Z`) / 86400000; }
function dated(p: Point) { const d = p.date; return d ? Date.UTC(d.year, d.month - 1, d.day) / 86400000 : NaN; }
function minute(p: Point) { return (p.hour ?? 0) * 60 + (p.minute ?? 0); }
export function checkVisit(hours: PlaceHours | undefined, date: string, start: number, duration: number): { status: 'open' | 'warning' | 'unknown'; text: string } {
  const unknown = (text: string) => ({ status: 'unknown' as const, text });
  const warning = (text: string) => ({ status: 'warning' as const, text });
  if (!hours) return unknown('Hours not checked');
  if (hours.businessStatus === 'CLOSED_PERMANENTLY') return warning('Reported permanently closed');
  if (hours.businessStatus === 'CLOSED_TEMPORARILY') return warning('Reported temporarily closed; confirm before visiting');
  if (!date || !Number.isFinite(dateNumber(date))) return unknown('Set a trip start date to check opening hours');
  if (hours.timeZone?.id !== 'Asia/Seoul') return unknown('Local time zone unavailable or outside Korea; check Google Maps');
  const day = dateNumber(date), checked = dateNumber(hours.checkedDate);
  const current = day >= checked && day < checked + 7 && Array.isArray(hours.currentOpeningHours?.periods);
  const source = current ? hours.currentOpeningHours : hours.regularOpeningHours;
  const suffix = current ? ' (reported hours)' : ' (regular hours; holiday exceptions may apply)';
  if (!Array.isArray(source?.periods)) return unknown('Hours unavailable—please check Google Maps');
  const intervals: [number, number][] = [];
  for (const period of source.periods) {
    const o = period.open, c = period.close;
    if (!o) return unknown('Incomplete opening hours—please check Google Maps');
    if (!c && o.day === 0 && minute(o) === 0) { intervals.push([0, DAY]); continue; }
    if (!c) return unknown('Incomplete opening hours—please check Google Maps');
    if (current) {
      const a = dated(o), b = dated(c);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return unknown('Incomplete dated hours—please check Google Maps');
      intervals.push([(a - day) * DAY + minute(o), (b - day) * DAY + minute(c)]);
    } else {
      if (o.day == null || c.day == null) return unknown('Incomplete weekly hours—please check Google Maps');
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const length = ((c.day - o.day + 7) % 7) * DAY + minute(c) - minute(o);
      const span = length <= 0 ? length + 7 * DAY : length;
      for (const week of [-7, 0, 7]) {
        const a = (o.day - weekday + week) * DAY + minute(o);
        intervals.push([a, a + span]);
      }
    }
  }
  if (intervals.some(([a, b]) => start >= a && start + duration <= b)) return { status: 'open', text: 'Open during planned visit' + suffix };
  if (!intervals.some(([a, b]) => b > 0 && a < DAY)) return warning('Closed on this day' + suffix);
  if (intervals.some(([a, b]) => start >= a && start < b)) return warning('Visit extends past closing or into a break' + suffix);
  return warning('Closed at planned arrival time' + suffix);
}
