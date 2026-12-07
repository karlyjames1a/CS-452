import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, dateFor, paceConfig, type Trip } from './planner.ts';
import { places } from '../tests/sample-catalog.ts';
const trip: Trip = { id: 'test', title: 'Test', selected: places.map(p => p.id), days: 3, start: '', pace: 'Balanced' };
test('every selection is accounted for once, without extending the daily window', () => {
  for (const pace of ['Chill', 'Balanced', 'Packed'] as const) {
    const result = generate({ ...trip, pace, days: 1 }, places);
    const ids = [...result.stops.map(s => s.placeId), ...result.unscheduled.map(s => s.placeId)];
    assert.deepEqual(ids.sort(), [...trip.selected].sort());
    const minutes = result.stops.reduce((sum, s, i) => sum + s.duration + (i ? 20 + paceConfig[pace].buffer : 0), 0);
    assert.ok(minutes <= paceConfig[pace].capacity);
    assert.ok(minutes <= 540);
  }
});
test('invalid bounds rejected; duplicates do not become repeated stops', () => {
  assert.throws(() => generate({ ...trip, days: 0 }));
  assert.throws(() => generate({ ...trip, days: 1.5 }));
  assert.equal(generate({ ...trip, selected: ['hanok', 'hanok'] }, places).stops.length, 1);
});
test('numbered days become consecutive dates across month and year boundaries', () => {
  assert.equal(dateFor('2026-12-31', 2), '2027-01-02');
  assert.equal(dateFor('2028-02-28', 1), '2028-02-29');
});
