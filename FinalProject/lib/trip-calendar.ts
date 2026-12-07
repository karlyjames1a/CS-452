import { dateFor, type Trip } from './planner.ts';

export function datedTrips(trips: Trip[]) {
  return trips.filter(trip => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trip.start) || !Number.isInteger(trip.days) || trip.days < 1 || trip.days > 14) return false;
    const date = new Date(`${trip.start}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === trip.start;
  });
}
export function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}
export function calendarDays(month: string, trips: Trip[]) {
  const first = `${month.slice(0, 7)}-01`;
  const weekday = new Date(`${first}T12:00:00Z`).getUTCDay();
  const ranges = datedTrips(trips).map(trip => ({ trip, end: dateFor(trip.start, trip.days - 1) }));
  return Array.from({ length: 42 }, (_, index) => {
    const date = dateFor(first, index - weekday);
    return { date, inMonth: date.slice(0, 7) === first.slice(0, 7), day: Number(date.slice(8, 10)),
      trips: ranges.filter(({ trip, end }) => trip.start <= date && date <= end).map(({ trip }) => trip) };
  });
}
