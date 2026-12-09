import { dateFor, type Trip } from './planner.ts';
import { datedTrips } from './trip-calendar.ts';
import { todayPlan } from './today.ts';
import type { ItineraryPlace } from './saved-place-itinerary.ts';
import type { RouteTimes } from './route-times.ts';
import { costLabel } from './trip-costs.ts';
import { googlePlaceLink } from './google-places.ts';

function text(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}
// Fold by UTF-8 octets without splitting a multibyte character (RFC 5545).
function fold(line: string) {
  const encoder = new TextEncoder();
  let output = '', length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) { output += '\r\n '; length = 1; }
    output += char; length += bytes;
  }
  return output;
}
function timestamp(date: Date) { return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'); }
function visitTime(day: string, minutes: number) {
  // Current trips use Korean local time (UTC+09:00). Export absolute instants
  // so Google/Outlook can display them in the calendar's chosen time zone.
  return timestamp(new Date(Date.parse(`${day}T00:00:00+09:00`) + minutes * 60_000));
}
export function exportTripCalendar(trip: Trip, places: ItineraryPlace[], now = new Date(), allowEmpty = false, times: RouteTimes = {}) {
  const validDates = datedTrips([trip]).length > 0;
  if (!validDates && !allowEmpty) throw new Error('Set a valid trip start date before exporting.');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bom Voyage//Trip itinerary//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${text(trip.title)}`, 'X-WR-TIMEZONE:Asia/Seoul'];
  let eventCount = 0, unscheduledCount = 0;
  for (let day = 0; day < (validDates ? trip.days : 0); day++) {
    const date = dateFor(trip.start, day);
    const plan = todayPlan(trip, places, date, times);
    unscheduledCount = plan.unscheduled;
    for (const stop of plan.stops) {
      const link = stop.place_id ? googlePlaceLink(stop.place_id) : '';
      const description = [trip.title, `Day ${day + 1} of ${trip.days}`, `${stop.duration} minute visit`, `${costLabel(stop.cost_won)} per person`, 'Times planned in Korea (Asia/Seoul). Travel allowances are estimates. Confirm opening hours and routes.', ...(trip.schedule?.review ? ['This itinerary needs review.'] : []), ...(link ? [link] : [])].join('\n');
      lines.push('BEGIN:VEVENT', `UID:${encodeURIComponent(trip.id)}.${encodeURIComponent(stop.originalId)}@bom-voyage`, `DTSTAMP:${timestamp(now)}`, `DTSTART:${visitTime(date, stop.start)}`, `DTEND:${visitTime(date, stop.finish)}`, `SUMMARY:${text(stop.label)}`, `DESCRIPTION:${text(description)}`, ...(link ? [`URL:${link}`] : []), 'END:VEVENT');
      eventCount++;
    }
  }
  if (!eventCount && !allowEmpty) throw new Error('Schedule at least one stop before exporting.');
  lines.push('END:VCALENDAR');
  return { content: lines.map(fold).join('\r\n') + '\r\n', eventCount, unscheduledCount };
}
export function calendarFilename(title: string) {
  return `${title.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 70) || 'trip'}-itinerary.ics`;
}
