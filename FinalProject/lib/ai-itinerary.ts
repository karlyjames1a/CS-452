import { dayPace, paceConfig, type Trip } from './planner.ts';
import type { ItineraryPlace, StopPlacement } from './saved-place-itinerary.ts';

export type AIProposal = {
  proximity?: { applied: boolean; message: string };
  placements: StopPlacement[];
  layout: { id: string; planned_day: number | null; stop_order: number | null; minutes: number }[];
  days: number;
  pace: Trip['pace'];
  dayPaces: NonNullable<Trip['dayPaces']>;
};
export function validateAIPlacements(value: unknown, trip: Trip, places: ItineraryPlace[]): StopPlacement[] {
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
  for (let day = 1; day <= trip.days; day++) {
    const config = paceConfig[dayPace(trip, day)];
    if (totals[day] + Math.max(0, counts[day] - 1) * (20 + config.buffer) > config.capacity) return invalid();
  }
  return result;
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
