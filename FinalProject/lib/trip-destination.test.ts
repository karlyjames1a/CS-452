import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityKey, destinationWarning } from './trip-destination.ts';
import { normalizeGooglePlace } from './google-places.ts';
const place = { id: 'test', name: 'Temple', address: 'Busan, South Korea', lat: 35.1, lng: 129, countryCode: 'KR', cityNames: ['Busan'] };
test('different cities warn, with the address, while Korean and English aliases match', () => {
  assert.match(destinationWarning('Jeonju', place)!, /Busan.*Jeonju/);
  assert.match(destinationWarning('Jeonju', place)!, /Busan, South Korea/);
  assert.equal(destinationWarning('부산광역시', place), null);
  assert.equal(cityKey('Jeonju-si'), cityKey('전주시'));
  assert.notEqual(cityKey('Gwangju'), cityKey('Gyeongju'));
  assert.notEqual(cityKey('Jeju'), cityKey('Jeonju'));
});
test('missing destination, unknown locality, and foreign country never silently pass', () => {
  assert.match(destinationWarning('', place)!, /destination city is optional/);
  assert.match(destinationWarning('Busan', { ...place, cityNames: [] })!, /could not be verified/);
  assert.match(destinationWarning('Busan', { ...place, countryCode: 'US' })!, /could not be verified/);
});
test('structured address extracts city aliases and country, not street names', () => {
  const p = normalizeGooglePlace({ id: 'test', displayName: { text: 'Temple' }, formattedAddress: 'Korea', location: { latitude: 35, longitude: 127 }, addressComponents: [
    { longText: 'Jeonju road', types: ['route'] },
    { longText: 'Busan', shortText: '부산광역시', types: ['administrative_area_level_1', 'political'] },
    { longText: 'South Korea', shortText: 'KR', types: ['country'] },
  ] })!;
  assert.equal(p.countryCode, 'KR');
  assert.deepEqual(p.cityNames, ['Busan', '부산광역시']);
  assert.match(destinationWarning('Jeonju', p)!, /Busan/);
});
