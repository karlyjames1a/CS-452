export type TravelMode = 'WALK' | 'DRIVE' | 'TRANSIT';
export type RouteTimes = Record<string, number>;
export function routeLegs<T extends { day: number; place_id?: string }>(stops: T[]) {
  const days = [...new Set(stops.map(p => p.day))].sort((a, b) => a - b);
  return days.flatMap(day => stops.filter(p => p.day === day).flatMap((p, i, all) =>
    i && p.place_id && all[i - 1].place_id ? [{ from: all[i - 1], to: p }] : []));
}
export function routeKey(from?: string, to?: string) { return `${from ?? ''}>${to ?? ''}`; }
export function routeMinutes(duration: unknown): number | null {
  if (typeof duration !== 'string' || !/^\d+(\.\d+)?s$/.test(duration)) return null;
  const seconds = Number(duration.slice(0, -1));
  return Number.isFinite(seconds) && seconds >= 0 && seconds <= 604800 ? Math.ceil(seconds / 60) : null;
}
export function travelMinutes(times: RouteTimes, from?: string, to?: string) {
  return times[routeKey(from, to)] ?? 20;
}
