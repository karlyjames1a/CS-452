import { dayPace, paceConfig, type Schedule, type Trip } from './planner.ts';
export type ItineraryPlace = { source_url?: string | null; planned_day?: number | null; stop_order?: number | null; id: string; label: string; minutes?: number; place_id?: string; use_place_title?: boolean; category_id?: string; category?: string; cost_won?: number | null };
// Honor saved overrides first, then balance newly added automatic stops.
export function assignPlaceDays<T extends ItineraryPlace>(places: T[], days: number, pace: Trip['pace'], dayPaces: Trip['dayPaces'] = {}) {
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error('Choose between 1 and 14 days.');
  const used = Array<number>(days).fill(0);
  const scheduled: (T & { day: number; duration: number })[] = [];
  const unscheduled: T[] = [];
  const manual = places.filter(p => p.planned_day != null).sort((a, b) => (a.planned_day! - b.planned_day!) || ((a.stop_order ?? 0) - (b.stop_order ?? 0)) || a.id.localeCompare(b.id));
  function add(place: T, day: number) {
    const duration = place.minutes ?? 90;
    if (day < 0 || day >= days) { unscheduled.push(place); return; }
    const config = paceConfig[dayPace({ pace, dayPaces }, day + 1)];
    const cost = duration + (used[day] ? 20 + config.buffer : 0);
    if (used[day] + cost > config.capacity) unscheduled.push(place);
    else { used[day] += cost; scheduled.push({ ...place, day: day + 1, duration }); }
  }
  for (const place of manual) add(place, place.planned_day! - 1);
  for (const place of places.filter(p => p.planned_day == null)) {
    const candidates = used.map((total, day) => ({ total, day })).sort((a, b) => a.total - b.total || a.day - b.day);
    const day = candidates.find(({ total, day }) => {
      const config = paceConfig[dayPace({ pace, dayPaces }, day + 1)];
      return total + (place.minutes ?? 90) + (total ? 20 + config.buffer : 0) <= config.capacity;
    })?.day;
    if (day === undefined) unscheduled.push(place); else add(place, day);
  }
  return { scheduled, unscheduled };
}

export function combinedItineraryPlaces(_trip: Trip, googlePlaces: ItineraryPlace[]) {
  return googlePlaces.map(p => ({ ...p, id: `google:${p.id}`, originalId: p.id, source: 'google' as const }));
}
export function planTripPlaces(trip: Trip, googlePlaces: ItineraryPlace[], _keepRemoved = false) {
  const plan = assignPlaceDays(combinedItineraryPlaces(trip, googlePlaces), trip.days, trip.pace, trip.dayPaces);
  return { scheduled: plan.scheduled, unscheduled: plan.unscheduled.map(p => ({ ...p, reason: p.planned_day === 0 ? 'Kept outside the daily plan. Choose a day to schedule it.' : p.planned_day != null && p.planned_day > trip.days ? 'Saved day is outside the trip. Choose another day.' : 'Does not fit. Move it to another day, shorten the visit, or change the trip settings.' })) };
}
// The existing planner RPC persists the preview marker and trip settings.
// Google membership and durations are saved separately; assignments are derived.
export function sampleSchedule(_plan: ReturnType<typeof planTripPlaces>): Schedule {
  return { stops: [], unscheduled: [], review: false };
}

export type StopPlacement = { id: string; planned_day: number | null; stop_order: number | null };
export function stopLayout(places: ItineraryPlace[]) {
  return [...places].sort((a, b) => a.id.localeCompare(b.id)).map(p => ({ id: p.id, planned_day: p.planned_day ?? null, stop_order: p.stop_order ?? null, minutes: p.minutes ?? 90 }));
}
export function moveTripStop(trip: Trip, places: ItineraryPlace[], id: string, day: number, offset = 0): StopPlacement[] {
  if (!Number.isInteger(day) || day < 0 || day > trip.days) throw new Error('Choose a day within this trip.');
  const plan = planTripPlaces(trip, places);
  const groups = Array.from({ length: trip.days + 1 }, (_, day) => day === 0 ? plan.unscheduled.map(p => p.originalId) : plan.scheduled.filter(p => p.day === day).map(p => p.originalId));
  const source = groups.findIndex(group => group.includes(id));
  if (source < 0) throw new Error('This stop is no longer in the trip. Refresh the itinerary.');
  const previous = groups[source].indexOf(id);
  groups[source].splice(previous, 1);
  const position = source === day ? Math.max(0, Math.min(groups[day].length, previous + offset)) : groups[day].length;
  groups[day].splice(position, 0, id);
  for (let number = 1; number <= trip.days; number++) {
    const minutes = groups[number].reduce((sum, id) => sum + (places.find(p => p.id === id)!.minutes ?? 90), 0) + Math.max(0, groups[number].length - 1) * (20 + paceConfig[dayPace(trip, number)].buffer);
    if (minutes > paceConfig[dayPace(trip, number)].capacity) throw new Error('That day is full. Move a stop elsewhere, shorten a visit, or change the day pace.');
  }
  return groups.flatMap((ids, planned_day) => ids.map((id, stop_order) => ({ id, planned_day, stop_order })));
}
