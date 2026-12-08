import type { GooglePlace } from './google-places.ts';
const groups = [
  ['jeonju', '전주'], ['busan', 'pusan', '부산'], ['seoul', '서울'], ['mokpo', '목포'],
  ['incheon', '인천'], ['daegu', '대구'], ['daejeon', '대전'], ['gwangju', '광주'],
  ['ulsan', '울산'], ['sejong', '세종'], ['gyeongju', '경주'], ['gangneung', '강릉'],
  ['sokcho', '속초'], ['yeosu', '여수'], ['suncheon', '순천'], ['jeju', '제주'],
  ['seogwipo', '서귀포'], ['suwon', '수원'], ['pohang', '포항'], ['andong', '안동'],
  ['chuncheon', '춘천'], ['cheongju', '청주'], ['changwon', '창원'], ['gimhae', '김해'],
];
function normalize(city: string) {
  return city.normalize('NFKC').toLowerCase().trim().replace(/(?:특별자치시|특별시|광역시|시)$/, '').replace(/(?: metropolitan city| special self-governing city| special city| city|-si)$/i, '').replace(/[\s.,-]/g, '');
}
export function cityKey(city: string) {
  const normalized = normalize(city);
  return groups.find(g => g.some(alias => normalize(alias) === normalized))?.[0] ?? normalized;
}
// A matching city is a useful guard, not a guarantee that the branch is correct.
export function destinationWarning(city: string, place: GooglePlace | undefined): string | null {
  if (!city.trim()) return 'A destination city is optional. Without one, we can’t check whether this place matches your trip’s location. Add this place to your selected trip?';
  if (!place) return `The location could not be verified against ${city}. Load its details or check Google Maps before continuing. Add anyway?`;
  const names = place.cityNames ?? [];
  if (place.countryCode !== 'KR' || !names.length) return `The location could not be verified against ${city}. Check the address: ${place.address}. Add anyway?`;
  if (names.some(name => cityKey(name) === cityKey(city))) return null;
  return `This place appears to be in ${names[0]}, but your trip destination is ${city}. Address: ${place.address}. Add it anyway?`;
}
