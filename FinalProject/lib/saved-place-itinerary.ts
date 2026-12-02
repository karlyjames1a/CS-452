import { paceConfig, type Trip } from './planner.ts';
export type ItineraryPlace = { id: string; label: string };
// Derive day assignments from saved user labels and trip settings. Provider data
// and the legacy google_trip_stops.day field are not used for scheduling.
export function assignPlaceDays<T extends ItineraryPlace>(places: T[], days: number, pace: Trip['pace']) {
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error('Choose between 1 and 14 days.');
  const config = paceConfig[pace];
  const used = Array<number>(days).fill(0);
  const scheduled: (T & { day: number; duration: number })[] = [];
  const unscheduled: T[] = [];
  for (const place of places) {
    const duration = 90;
    const day = used.reduce((best, total, index) => total < used[best] ? index : best, 0);
    const cost = duration + (used[day] ? 20 + config.buffer : 0);
    if (used[day] + cost > config.capacity) unscheduled.push(place);
    else { used[day] += cost; scheduled.push({ ...place, day: day + 1, duration }); }
  }
  return { scheduled, unscheduled };
}
