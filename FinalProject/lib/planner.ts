export type Place = { id: string; name: string; local: string; category: string; summary: string; minutes: number; lat: number; lng: number };
export const places: Place[] = [
  { id: 'hanok', name: 'Jeonju Hanok Village', local: '전주한옥마을', category: 'Culture', summary: 'Explore lanes of traditional Korean houses, small shops, and courtyards.', minutes: 120, lat: 35.8151, lng: 127.153 },
  { id: 'gyeonggi', name: 'Gyeonggijeon Shrine', local: '경기전', category: 'History', summary: 'A historic shrine and grounds near the entrance to the hanok village.', minutes: 60, lat: 35.8154, lng: 127.1499 },
  { id: 'nambu', name: 'Nambu Market', local: '남부시장', category: 'Food', summary: 'Browse a traditional market and make room for a relaxed food stop.', minutes: 75, lat: 35.8123, lng: 127.1475 },
  { id: 'omokdae', name: 'Omokdae', local: '오목대', category: 'Outdoors', summary: 'Walk up to a pavilion overlooking the surrounding hanok neighborhood.', minutes: 45, lat: 35.8146, lng: 127.1551 },
  { id: 'deokjin', name: 'Deokjin Park', local: '덕진공원', category: 'Outdoors', summary: 'Take a slower walk around the park and its lake, north of the old city.', minutes: 90, lat: 35.8473, lng: 127.1213 },
  { id: 'jaman', name: 'Jaman Mural Village', local: '자만벽화마을', category: 'Art', summary: 'A hillside neighborhood with colorful murals and winding walking lanes.', minutes: 60, lat: 35.8147, lng: 127.1578 },
];
export type Stop = { placeId: string; day: number; duration: number };
export type Schedule = { stops: Stop[]; unscheduled: { placeId: string; reason: string }[]; review: boolean };
export type Trip = { id: string; title: string; days: number; start: string; pace: 'Chill' | 'Balanced' | 'Packed'; selected: string[]; schedule?: Schedule };
export const paceConfig = { Chill: { buffer: 30, capacity: 360 }, Balanced: { buffer: 20, capacity: 450 }, Packed: { buffer: 10, capacity: 540 } };
export function generate(trip: Trip): Schedule {
  if (!Number.isInteger(trip.days) || trip.days < 1 || trip.days > 14) throw new Error('Choose between 1 and 14 days.');
  const config = paceConfig[trip.pace];
  const used = Array<number>(trip.days).fill(0);
  const stops: Stop[] = [];
  const unscheduled: Schedule['unscheduled'] = [];
  for (const id of [...new Set(trip.selected)]) {
    const place = places.find(p => p.id === id);
    if (!place) { unscheduled.push({ placeId: id, reason: 'Place is unavailable.' }); continue; }
    const day = used.findIndex(total => total + place.minutes + (total ? config.buffer + 20 : 0) <= config.capacity);
    if (day < 0) unscheduled.push({ placeId: id, reason: 'Does not fit. Add days or select fewer places.' });
    else { used[day] += place.minutes + (used[day] ? config.buffer + 20 : 0); stops.push({ placeId: id, day: day + 1, duration: place.minutes }); }
  }
  return { stops, unscheduled, review: false };
}
export function dateFor(start: string, offset: number) {
  const date = new Date(`${start}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function clock(minutes: number) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
