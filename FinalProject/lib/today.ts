import { dateFor, dayPace, paceConfig, type Trip } from './planner.ts';
import { travelMinutes, type RouteTimes } from './route-times.ts';
import { datedTrips } from './trip-calendar.ts';
import { planTripPlaces, type ItineraryPlace } from './saved-place-itinerary.ts';

export function koreaDate(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function tripsOnDate(trips: Trip[], date: string) {
  return datedTrips(trips).filter(trip => trip.start <= date && date <= dateFor(trip.start, trip.days - 1));
}
export function todayPlan(trip: Trip, places: ItineraryPlace[], date: string, times: RouteTimes = {}) {
  const day = Array.from({ length: trip.days }, (_, i) => i + 1).find(day => dateFor(trip.start, day - 1) === date);
  const plan = planTripPlaces(trip, places);
  let time = 540;
  const stops = plan.scheduled.filter(stop => stop.day === day).map((stop, index, all) => {
    if (index) time += travelMinutes(times, all[index - 1].place_id, stop.place_id) + paceConfig[dayPace(trip, day ?? 1)].buffer;
    const start = time; time += stop.duration;
    return { ...stop, start, finish: time };
  });
  return { day, stops, unscheduled: plan.unscheduled.length };
}
