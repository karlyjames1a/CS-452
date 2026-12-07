import { paceConfig, type Schedule, type Trip } from './planner.ts';
export type ItineraryPlace = { id: string; label: string; minutes?: number; place_id?: string; use_place_title?: boolean; category_id?: string; category?: string; cost_won?: number | null };
// Derive day assignments from saved user labels and trip settings. Provider data
// and the legacy google_trip_stops.day field are not used for scheduling.
export function assignPlaceDays<T extends ItineraryPlace>(places: T[], days: number, pace: Trip['pace']) {
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error('Choose between 1 and 14 days.');
  const config = paceConfig[pace];
  const used = Array<number>(days).fill(0);
  const scheduled: (T & { day: number; duration: number })[] = [];
  const unscheduled: T[] = [];
  for (const place of places) {
    const duration = place.minutes ?? 90;
    const day = used.reduce((best, total, index) => total < used[best] ? index : best, 0);
    const cost = duration + (used[day] ? 20 + config.buffer : 0);
    if (used[day] + cost > config.capacity) unscheduled.push(place);
    else { used[day] += cost; scheduled.push({ ...place, day: day + 1, duration }); }
  }
  return { scheduled, unscheduled };
}

export function combinedItineraryPlaces(_trip: Trip, googlePlaces: ItineraryPlace[]) {
  return googlePlaces.map(p => ({ ...p, id: `google:${p.id}`, originalId: p.id, source: 'google' as const }));
}
export function planTripPlaces(trip: Trip, googlePlaces: ItineraryPlace[], _keepRemoved = false) {
  const plan = assignPlaceDays(combinedItineraryPlaces(trip, googlePlaces), trip.days, trip.pace);
  return { scheduled: plan.scheduled, unscheduled: plan.unscheduled.map(p => ({ ...p, reason: 'Does not fit. Add days or select fewer places.' })) };
}
// The existing planner RPC persists the preview marker and trip settings.
// Google membership and durations are saved separately; assignments are derived.
export function sampleSchedule(_plan: ReturnType<typeof planTripPlaces>): Schedule {
  return { stops: [], unscheduled: [], review: false };
}
