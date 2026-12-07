import { test, expect } from './cloud-fixture';

test('calendar tracks trip dates, navigation and selecting a trip', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('CalendarPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Winter break');
  await page.getByRole('button', { name: /Create trip/ }).click();
  const calendar = page.getByRole('region', { name: 'Trip calendar', exact: true });
  await expect(calendar).toContainText('Dates not set');
  await page.getByLabel('Start date (optional)').fill('2026-12-30');
  await page.getByRole('button', { name: 'Show selected trip' }).click();
  await expect(calendar.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await expect(calendar.getByRole('button', { name: 'Winter break on 2027-01-01', exact: true })).toBeVisible();
  await calendar.getByRole('button', { name: 'Next month', exact: true }).click();
  await expect(calendar.getByRole('heading', { name: 'January 2027' })).toBeVisible();
  await page.getByLabel('New trip').fill('Next adventure');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await calendar.getByRole('button', { name: 'Winter break on 2027-01-01', exact: true }).click();
  await expect(page.locator('.trip-content').getByRole('heading', { name: 'Winter break', exact: true })).toBeVisible();
  await page.getByLabel('Days', { exact: true }).fill('1');
  await expect(calendar.getByRole('button', { name: 'Winter break on 2027-01-01', exact: true })).toHaveCount(0);
  await page.getByLabel('Start date (optional)').fill('');
  await expect(calendar.getByRole('list', { name: 'Dated trips' })).toHaveCount(0);
  await expect(calendar).toContainText('Winter break');
});
