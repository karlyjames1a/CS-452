import { test, expect } from './cloud-fixture';

test('cost edits update daily and trip totals; budget survives reload and failed save', async ({ page }) => {
  let stop = { id: 'paid-stop', label: 'Museum', minutes: 90, category_id: '30000000-0000-4000-8000-000000000006', cost_won: null as number | null };
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    if (route.request().method() === 'PATCH') {
      stop = { ...stop, ...route.request().postDataJSON() };
      await route.fulfill({ json: [{ id: stop.id }] });
    } else await route.fulfill({ json: [stop] });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('BudgetPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Budget trip');
  await page.getByRole('button', { name: /Create trip/ }).click();
  const budget = page.getByRole('region', { name: 'Trip budget', exact: true });
  await expect(budget).toContainText('1 stop has an unknown cost');
  await page.getByLabel('Trip budget per person (₩)').fill('15000');
  await page.getByRole('button', { name: 'Save budget', exact: true }).click();
  await expect(budget).toContainText('₩15,000 remaining');
  await page.getByRole('button', { name: 'Edit Museum', exact: true }).click();
  await page.getByLabel('Cost type').selectOption('estimated');
  await page.getByLabel('Estimated cost per person (₩)').fill('20000');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(budget).toContainText('Known trip costs: ₩20,000');
  await expect(budget).toContainText('₩5,000 over budget');
  await expect(page.locator('.day').first()).toContainText('Known daily costs: ₩20,000');
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(budget).toContainText('₩5,000 over budget');
  await page.route('**/rest/v1/trip_budgets?*', async route => {
    if (route.request().method() === 'PATCH') await route.fulfill({ status: 403, json: { message: 'Denied' } });
    else await route.fallback();
  });
  await page.getByLabel('Trip budget per person (₩)').fill('50000');
  await page.getByRole('button', { name: 'Save budget', exact: true }).click();
  await expect(budget.getByRole('alert')).toContainText('previous budget has been kept');
  await expect(budget).toContainText('₩5,000 over budget');
  await page.getByRole('button', { name: 'Edit Museum', exact: true }).click();
  await page.getByLabel('Cost type').selectOption('free');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('Free');
  await expect(budget).toContainText('Known trip costs: ₩0');
  await expect(budget).not.toContainText('unknown cost');
  await page.getByRole('button', { name: 'Edit Museum', exact: true }).click();
  await page.getByLabel('Cost type').selectOption('unknown');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(budget).toContainText('1 stop has an unknown cost');
});
