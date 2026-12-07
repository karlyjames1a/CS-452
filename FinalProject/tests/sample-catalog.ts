import type { Place } from '../lib/planner';
export const places: Place[] = [
  { id: 'hanok', name: 'Hanok Village', local: '한옥마을', category: 'Culture', summary: 'Explore lanes of traditional Korean houses, small shops, and courtyards.', minutes: 120, lat: 35.8151, lng: 127.153 },
  { id: 'gyeonggi', name: 'Gyeonggijeon Shrine', local: '경기전', category: 'History', summary: 'A historic shrine and grounds near the entrance to the hanok village.', minutes: 60, lat: 35.8154, lng: 127.1499 },
  { id: 'nambu', name: 'Nambu Market', local: '남부시장', category: 'Food', summary: 'Browse a traditional market and make room for a relaxed food stop.', minutes: 75, lat: 35.8123, lng: 127.1475 },
  { id: 'omokdae', name: 'Omokdae', local: '오목대', category: 'Outdoors', summary: 'Walk up to a pavilion overlooking the surrounding hanok neighborhood.', minutes: 45, lat: 35.8146, lng: 127.1551 },
  { id: 'deokjin', name: 'Deokjin Park', local: '덕진공원', category: 'Outdoors', summary: 'Take a slower walk around the park and its lake, north of the old city.', minutes: 90, lat: 35.8473, lng: 127.1213 },
  { id: 'jaman', name: 'Jaman Mural Village', local: '자만벽화마을', category: 'Art', summary: 'A hillside neighborhood with colorful murals and winding walking lanes.', minutes: 60, lat: 35.8147, lng: 127.1578 },
];
