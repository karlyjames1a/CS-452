import { dayPace, paceConfig, type Trip } from './planner.ts';
import type { ItineraryPlace, StopPlacement } from './saved-place-itinerary.ts';
import { validateAIPlacements } from './ai-itinerary.ts';

export type Coordinate = { latitude: number; longitude: number };
export function validCoordinate(value: unknown): value is Coordinate {
  const p = value as Coordinate | null;
  return !!p && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90
    && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
}
function distance(a: Coordinate, b: Coordinate) {
  const rad = Math.PI / 180;
  const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude - b.longitude) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Keep the AI's daily stop counts and overflow decisions. Improve geographic
// clustering with capacity-safe swaps, then reduce backtracking within each day.
export function groupNearbyStops(trip: Trip, places: ItineraryPlace[], placements: StopPlacement[], coordinates: Map<string, Coordinate>): StopPlacement[] {
  validateAIPlacements(placements, trip, places);
  if (places.some(p => !validCoordinate(coordinates.get(p.id)))) return placements;
  const durations = new Map(places.map(p => [p.id, p.minutes ?? 90]));
  const groups = Array.from({ length: trip.days + 1 }, (_, day) => placements.filter(p => p.planned_day === day).sort((a, b) => a.stop_order! - b.stop_order!).map(p => p.id));
  const d = (a: string, b: string) => distance(coordinates.get(a)!, coordinates.get(b)!);
  const cost = (ids: string[]) => ids.reduce((sum, id, i) => sum + ids.slice(i + 1).reduce((n, other) => n + d(id, other), 0), 0);
  const fits = (ids: string[], day: number) => {
    const config = paceConfig[dayPace(trip, day)];
    return ids.reduce((n, id) => n + durations.get(id)!, 0) + Math.max(0, ids.length - 1) * (20 + config.buffer) <= config.capacity;
  };
  for (let iteration = 0; iteration < 100; iteration++) {
    let best: { a: number; b: number; first: string[]; second: string[] } | undefined, gain = 0.000001;
    for (let a = 1; a <= trip.days; a++) for (let b = a + 1; b <= trip.days; b++) {
      const before = cost(groups[a]) + cost(groups[b]);
      groups[a].forEach((left, i) => groups[b].forEach((right, j) => {
        const first = [...groups[a]], second = [...groups[b]];
        first[i] = right; second[j] = left;
        if (!fits(first, a) || !fits(second, b)) return;
        const improvement = before - cost(first) - cost(second);
        if (improvement > gain) { gain = improvement; best = { a, b, first, second }; }
      }));
    }
    if (!best) break;
    groups[best.a] = best.first; groups[best.b] = best.second;
  }
  const pathLength = (ids: string[]) => ids.slice(1).reduce((sum, id, i) => sum + d(ids[i], id), 0);
  for (let day = 1; day <= trip.days; day++) {
    let best = groups[day], length = pathLength(best);
    for (const start of groups[day]) {
      const remaining = groups[day].filter(id => id !== start), route = [start];
      while (remaining.length) {
        let closest = 0;
        for (let i = 1; i < remaining.length; i++) if (d(route.at(-1)!, remaining[i]) < d(route.at(-1)!, remaining[closest])) closest = i;
        route.push(remaining.splice(closest, 1)[0]);
      }
      const candidate = pathLength(route);
      if (candidate + 0.000001 < length) { best = route; length = candidate; }
    }
    groups[day] = best;
  }
  return validateAIPlacements(groups.flatMap((ids, day) => ids.map((id, i) => ({ id, planned_day: day, stop_order: i }))), trip, places);
}

export async function loadTripCoordinates(places: { id: string; place_id: string }[], key: string | undefined, claim: () => Promise<boolean>): Promise<Map<string, Coordinate>> {
  const result = new Map<string, Coordinate>();
  // Bound provider spend and total latency. Failed/partial lookups never claim
  // geographic coverage: callers retain the original plan if any are missing.
  if (!key || places.length > 20 || places.length < 2) return result;
  const deadline = Date.now() + 8000;
  let cursor = 0, stopped = false;
  await Promise.all(Array.from({ length: Math.min(5, places.length) }, async () => {
    while (!stopped && cursor < places.length && Date.now() < deadline) {
      const p = places[cursor++];
      if (!/^[A-Za-z0-9_-]{1,255}$/.test(p.place_id)) { stopped = true; return; }
      try {
        if (!await claim()) { stopped = true; return; }
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(p.place_id)}`, {
          headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'location' },
          cache: 'no-store', signal: AbortSignal.timeout(Math.min(3000, remaining)),
        });
        if (!response.ok) { stopped = true; return; }
        const body = await response.json();
        if (!validCoordinate(body.location)) { stopped = true; return; }
        result.set(p.id, body.location);
      } catch { stopped = true; return; }
    }
  }));
  return result;
}
