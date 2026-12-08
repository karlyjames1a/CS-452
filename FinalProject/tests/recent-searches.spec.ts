import { test, expect } from './cloud-fixture';

test('recent blog searches survive reload, rerun only on click, and can be cleared', async ({ page }) => {
  let searches = 0;
  await page.route('**/api/blogs?*', route => {
    searches++;
    return route.fulfill({ json: { results: [], hasMore: false, query: new URL(route.request().url()).searchParams.get('q') } });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('HistoryReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByLabel('Search travel blogs').fill('Mokpo trip');
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  const history = page.locator('.recent-searches').filter({ has: page.getByRole('button', { name: 'Mokpo trip', exact: true }) });
  await expect(history).toBeVisible();
  await expect.poll(() => searches).toBe(1);
  await page.reload();
  await expect(history).toBeVisible();
  expect(searches).toBe(1);
  await history.getByRole('button', { name: 'Mokpo trip', exact: true }).click();
  await expect.poll(() => searches).toBe(2);
  await expect(history.getByRole('button', { name: 'Mokpo trip', exact: true })).toHaveCount(1);
  await history.getByRole('button', { name: 'Clear history' }).click();
  await expect(page.locator('.recent-searches')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.recent-searches')).toHaveCount(0);
});
