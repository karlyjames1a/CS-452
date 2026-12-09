export type Place = { id: string; name: string; local: string; category: string; summary: string; minutes: number; lat: number; lng: number };
export type Stop = { placeId: string; day: number; duration: number };
export type Schedule = { stops: Stop[]; unscheduled: { placeId: string; reason: string }[]; review: boolean };
export type Trip = { dayPaces?: Record<string, 'Chill' | 'Balanced' | 'Packed'>; access?: 'editor'; revision?: number; ownerName?: string; id: string; title: string; days: number; start: string; pace: 'Chill' | 'Balanced' | 'Packed'; selected: string[]; schedule?: Schedule };
export const paceConfig = { Chill: { buffer: 30, capacity: 360 }, Balanced: { buffer: 20, capacity: 450 }, Packed: { buffer: 10, capacity: 540 } };
export function dayPace(trip: Pick<Trip, 'pace' | 'dayPaces'>, day: number): Trip['pace'] {
  const value = trip.dayPaces?.[String(day)];
  return value && Object.hasOwn(paceConfig, value) ? value : trip.pace;
}
export function generate(trip: Trip, places: Place[] = []): Schedule {
  if (!Number.isInteger(trip.days) || trip.days < 1 || trip.days > 14) throw new Error('Choose between 1 and 14 days.');
  const used = Array<number>(trip.days).fill(0);
  const stops: Stop[] = [];
  const unscheduled: Schedule['unscheduled'] = [];
  for (const id of [...new Set(trip.selected)]) {
    const place = places.find(p => p.id === id);
    if (!place) { unscheduled.push({ placeId: id, reason: 'Place is unavailable.' }); continue; }
    const day = used.findIndex((total, index) => {
      const config = paceConfig[dayPace(trip, index + 1)];
      return total + place.minutes + (total ? config.buffer + 20 : 0) <= config.capacity;
    });
    if (day < 0) unscheduled.push({ placeId: id, reason: 'Does not fit. Add days or select fewer places.' });
    else { used[day] += place.minutes + (used[day] ? paceConfig[dayPace(trip, day + 1)].buffer + 20 : 0); stops.push({ placeId: id, day: day + 1, duration: place.minutes }); }
  }
  return { stops, unscheduled, review: false };
}
export function dateFor(start: string, offset: number) {
  const date = new Date(`${start}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function clock(minutes: number) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
