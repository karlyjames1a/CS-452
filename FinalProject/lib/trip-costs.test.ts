import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costLabel, parseWon, stopCostFromForm, summarizeCosts } from './trip-costs.ts';
import { planTripPlaces } from './saved-place-itinerary.ts';

test('won inputs distinguish unknown, free and valid whole estimates', () => {
  assert.equal(parseWon(''), null);
  assert.equal(parseWon('0'), 0);
  assert.equal(parseWon(' 25000 '), 25000);
  assert.equal(parseWon('1000000000'), 1000000000);
  for (const invalid of ['-1', '2.5', '1e3', 'NaN', '1000000001']) assert.throws(() => parseWon(invalid));
  assert.equal(costLabel(null), 'Cost unknown');
  assert.equal(costLabel(0), 'Free');
  assert.equal(costLabel(12500), '₩12,500 estimated');
});

test('daily costs follow assignments while full trip includes overflow and unknown costs', () => {
  const trip = { id: 'trip', title: 'Budget', days: 1, start: '', pace: 'Chill' as const, selected: [] };
  const places = [
    { id: 'paid', label: 'Paid', minutes: 300, cost_won: 20000 },
    { id: 'free', label: 'Free', minutes: 20, cost_won: 0 },
    { id: 'overflow', label: 'Overflow', minutes: 90, cost_won: 10000 },
    { id: 'unknown', label: 'Unknown', minutes: 90, cost_won: null },
  ];
  const plan = planTripPlaces(trip, places);
  assert.deepEqual(summarizeCosts(places), { known: 30000, unknown: 1 });
  assert.deepEqual(summarizeCosts(plan.scheduled), { known: 20000, unknown: 0 });
  assert.deepEqual(summarizeCosts(plan.unscheduled), { known: 10000, unknown: 1 });
  places[0].cost_won = 50000;
  assert.equal(summarizeCosts(places).known, 60000);
  assert.deepEqual(summarizeCosts([]), { known: 0, unknown: 0 });
});

test('initial stop forms save unknown, free and positive estimates and reject invalid estimates', () => {
  const fields = (kind: string, amount = '') => new Map([['cost_kind', kind], ['cost_won', amount]]);
  assert.equal(stopCostFromForm(fields('unknown', '15000')), null);
  assert.equal(stopCostFromForm(fields('free', '15000')), 0);
  assert.equal(stopCostFromForm(fields('estimated', '15000')), 15000);
  for (const value of ['', '0', '-1', '1.5', '1000000001']) assert.throws(() => stopCostFromForm(fields('estimated', value)));
  assert.throws(() => stopCostFromForm(fields('invalid')));
});
