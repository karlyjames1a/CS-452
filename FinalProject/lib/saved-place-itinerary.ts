import { paceConfig, places as samplePlaces, type Schedule, type Trip } from './planner.ts';
export type ItineraryPlace = { id: string; label: string; minutes?: number; place_id?: string; use_place_title?: boolean; category_id?: string; category?: string };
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

export function combinedItineraryPlaces(trip: Trip, googlePlaces: ItineraryPlace[]) {
  return [
    ...googlePlaces.map(p => ({ ...p, id: `google:${p.id}`, originalId: p.id, source: 'google' as const })),
    ...[...new Set(trip.selected)].map(id => {
      const p = samplePlaces.find(p => p.id === id);
      return { id: `sample:${id}`, originalId: id, label: p?.name ?? id, minutes: p?.minutes ?? 90, source: 'sample' as const, category: p?.category, category_id: undefined, use_place_title: false, place_id: undefined };
    }),
  ];
}
export function planTripPlaces(trip: Trip, googlePlaces: ItineraryPlace[], keepRemoved = false) {
  const selected = combinedItineraryPlaces(trip, googlePlaces);
  const removed = new Set(keepRemoved ? trip.schedule?.unscheduled.filter(p => p.reason === 'Removed from schedule.').map(p => p.placeId) : []);
  const excluded = selected.filter(p => p.source === 'sample' && removed.has(p.originalId));
  const plan = assignPlaceDays(selected.filter(p => !excluded.includes(p)), trip.days, trip.pace);
  return { scheduled: plan.scheduled, unscheduled: [
    ...plan.unscheduled.map(p => ({ ...p, reason: 'Does not fit. Add days or select fewer places.' })),
    ...excluded.map(p => ({ ...p, reason: 'Removed from schedule.' })),
  ] };
}
// Catalog schedules use the existing catalog-only RPC. Google place membership
// is already saved in google_trip_stops; its day assignments are reconstructed
// deterministically with catalog stops when the itinerary is opened again.
export function sampleSchedule(plan: ReturnType<typeof planTripPlaces>): Schedule {
  return {
    stops: plan.scheduled.filter(p => p.source === 'sample').map(p => ({ placeId: p.originalId, day: p.day, duration: p.duration })),
    unscheduled: plan.unscheduled.filter(p => p.source === 'sample').map(p => ({ placeId: p.originalId, reason: p.reason })),
    review: false,
  };
}
