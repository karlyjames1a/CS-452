import type { Store } from './cloud-store';
const aliases = ['hanok', 'gyeonggi', 'nambu', 'omokdae', 'deokjin', 'jaman'];
const demoIds = new Set([...aliases, ...aliases.map((_, i) => `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)]);
export function stripDemoPlaces(state: Store): Store {
  return { ...state, wishlist: state.wishlist.filter(id => !demoIds.has(id)), trips: state.trips.map(trip => ({ ...trip,
    selected: trip.selected.filter(id => !demoIds.has(id)),
    schedule: trip.schedule ? { ...trip.schedule,
      stops: trip.schedule.stops.filter(stop => !demoIds.has(stop.placeId)),
      unscheduled: trip.schedule.unscheduled.filter(stop => !demoIds.has(stop.placeId)),
    } : undefined,
  })) };
}
