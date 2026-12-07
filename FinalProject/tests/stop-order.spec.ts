import { test, expect } from './cloud-fixture';

test('manual days and within-day order persist after reload; failed moves keep the plan', async ({ page }) => {
  let stops = ['A', 'B', 'C', 'D'].map((label, index) => ({ id: `stop-${index}`, label, minutes: 90, planned_day: null as number | null, stop_order: null as number | null }));
  let reject = false;
  await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: stops }));
  await page.route('**/rest/v1/rpc/save_trip_stop_order', route => {
    if (reject) return route.fulfill({ status: 409, json: { code: '40001', message: 'Stops changed' } });
    const args = route.request().postDataJSON();
    expect(args.expected_days).toBe(2);
    expect(args.expected_layout).toHaveLength(4);
    stops = stops.map(stop => ({ ...stop, ...args.placements.find((p: { id: string }) => p.id === stop.id) }));
    return route.fulfill({ json: args.placements });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('OrderPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Custom plan');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await page.getByLabel('Days', { exact: true }).fill('2');
  await page.getByRole('combobox', { name: 'Day for C', exact: true }).selectOption('2');
  const day2 = page.locator('.schedule > .day').nth(1);
  await expect(day2.locator('.stop strong')).toHaveText(['B', 'D', 'C']);
  await page.getByRole('button', { name: 'Move C earlier', exact: true }).click();
  await expect(day2.locator('.stop strong')).toHaveText(['B', 'C', 'D']);
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(day2.locator('.stop strong')).toHaveText(['B', 'C', 'D']);
  reject = true;
  await page.getByRole('button', { name: 'Move C earlier', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('trip changed');
  await expect(day2.locator('.stop strong')).toHaveText(['B', 'C', 'D']);
  reject = false;
  await page.getByRole('button', { name: 'Use automatic days and order', exact: true }).click();
  await expect(day2.locator('.stop strong')).toHaveText(['B', 'D']);
});
