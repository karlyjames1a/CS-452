import { dayPace, paceConfig, type Trip } from './planner.ts';
import { planTripPlaces, type ItineraryPlace, type StopPlacement } from './saved-place-itinerary.ts';

// Run after geographic grouping so a shorter route cannot rejoin food stops.
// Keep day assignments and relative order within each category unchanged.
export function separateFoodStops(trip: Trip, places: ItineraryPlace[], placements: StopPlacement[]): StopPlacement[] {
  validateAIPlacements(placements, trip, places);
  const foodIds = new Set(places.filter(p => p.category?.trim().toLowerCase() === 'food').map(p => p.id));
  const result = placements.filter(p => p.planned_day === 0);
  for (let day = 1; day <= trip.days; day++) {
    const ordered = placements.filter(p => p.planned_day === day).sort((a, b) => a.stop_order! - b.stop_order!);
    // Leave an already separated order alone to preserve nearby routing.
    if (!ordered.some((p, i) => i > 0 && foodIds.has(p.id) && foodIds.has(ordered[i - 1].id))) {
      result.push(...ordered); continue;
    }
    const food = ordered.filter(p => foodIds.has(p.id)), other = ordered.filter(p => !foodIds.has(p.id));
    let previousFood = false, index = 0;
    while (food.length || other.length) {
      const takeFood: boolean = food.length > 0 && (!other.length || (!previousFood && food.length > other.length));
      const next = (takeFood ? food : other).shift()!;
      result.push({ ...next, stop_order: index++ });
      previousFood = takeFood;
    }
  }
  return validateAIPlacements(result, trip, places);
}

export function aiPreviewDay(trip: Trip, places: ItineraryPlace[], day: number) {
  let time = 9 * 60;
  return planTripPlaces(trip, places).scheduled.filter(p => p.day === day).map((p, i) => {
    if (i) time += 20 + paceConfig[dayPace(trip, day)].buffer;
    const start = time;
    time += p.duration;
    return { ...p, start, end: time };
  });
}

export function previewClock(minutes: number) {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export type AIProposal = {
  adjustment?: string;
  proximity?: { applied: boolean; message: string };
  placements: StopPlacement[];
  layout: { id: string; planned_day: number | null; stop_order: number | null; minutes: number }[];
  days: number;
  pace: Trip['pace'];
  dayPaces: NonNullable<Trip['dayPaces']>;
};
export function validateAIPlacements(value: unknown, trip: Trip, places: ItineraryPlace[]): StopPlacement[] {
  return checkPlacements(value, trip, places, true);
}
function checkPlacements(value: unknown, trip: Trip, places: ItineraryPlace[], checkCapacity: boolean): StopPlacement[] {
  const invalid = () => { throw new Error('The AI plan failed validation. Your saved itinerary has not changed.'); };
  if (!Array.isArray(value) || value.length !== places.length) return invalid();
  const byId = new Map(places.map(p => [p.id, p]));
  const ids = new Set<string>(), positions = new Set<string>();
  const totals = Array<number>(trip.days + 1).fill(0), counts = [...totals];
  const result: StopPlacement[] = [];
  for (const p of value) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !byId.has(p.id) || ids.has(p.id)
      || !Number.isInteger(p.planned_day) || p.planned_day < 0 || p.planned_day > trip.days
      || !Number.isInteger(p.stop_order) || p.stop_order < 0 || p.stop_order > 1000) return invalid();
    const position = `${p.planned_day}:${p.stop_order}`;
    if (positions.has(position)) return invalid();
    ids.add(p.id); positions.add(position);
    counts[p.planned_day]++;
    totals[p.planned_day] += byId.get(p.id)!.minutes ?? 90;
    result.push({ id: p.id, planned_day: p.planned_day, stop_order: p.stop_order });
  }
  for (let day = 1; checkCapacity && day <= trip.days; day++) {
    const config = paceConfig[dayPace(trip, day)];
    if (totals[day] + Math.max(0, counts[day] - 1) * (20 + config.buffer) > config.capacity) return invalid();
  }
  return result;
}

// Repair only capacity mistakes. Identity, day and position errors still fail.
export function fitAIPlacements(value: unknown, trip: Trip, places: ItineraryPlace[]): StopPlacement[] {
  const proposed = checkPlacements(value, trip, places, false);
  const byId = new Map(places.map(p => [p.id, p]));
  const used = Array<number>(trip.days + 1).fill(0);
  const counts = [...used];
  const overflow: StopPlacement[] = [];
  const result: StopPlacement[] = [];
  function fits(p: StopPlacement, day: number) {
    const config = paceConfig[dayPace(trip, day)];
    return used[day] + (counts[day] ? 20 + config.buffer : 0) + (byId.get(p.id)!.minutes ?? 90) <= config.capacity;
  }
  function add(p: StopPlacement, day: number) {
    if (day > 0) used[day] += (counts[day] ? 20 + paceConfig[dayPace(trip, day)].buffer : 0) + (byId.get(p.id)!.minutes ?? 90);
    result.push({ id: p.id, planned_day: day, stop_order: counts[day]++ });
  }
  // Reserve each day's intended stops before placing overflow in other days.
  for (const p of [...proposed].sort((a, b) => a.planned_day! - b.planned_day! || a.stop_order! - b.stop_order!)) {
    const day = p.planned_day!;
    if (day === 0 || fits(p, day)) add(p, day);
    else overflow.push(p);
  }
  for (const p of overflow) {
    const day = Array.from({ length: trip.days }, (_, i) => i + 1).find(day => fits(p, day)) ?? 0;
    add(p, day);
  }
  return validateAIPlacements(result, trip, places);
}

export function itinerarySchema(ids: string[], days: number) {
  return { type: 'object', additionalProperties: false, required: ['placements'], properties: {
    placements: { type: 'array', minItems: ids.length, maxItems: ids.length, items: {
      type: 'object', additionalProperties: false, required: ['id', 'planned_day', 'stop_order'], properties: {
        id: { type: 'string', enum: ids }, planned_day: { type: 'integer', minimum: 0, maximum: days }, stop_order: { type: 'integer', minimum: 0, maximum: 1000 },
      },
    } },
  } };
}
