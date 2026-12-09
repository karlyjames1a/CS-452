import { test, expect } from './cloud-fixture';

for (const kind of ['blogs', 'places'] as const) {
  test(`profile ${kind} history survives reload, reruns once, and can be cleared`, async ({ page }) => {
    let searches = 0;
    const query = kind === 'blogs' ? 'Mokpo trip' : 'Mokpo museum';
    await page.route(`**/api/${kind}?*`, route => {
      searches++;
      return route.fulfill({ json: { results: [], hasMore: false, query: new URL(route.request().url()).searchParams.get('q') } });
    });
    await page.goto('/');
    await page.getByLabel('What should we call you?').fill('HistoryReader');
    await page.getByRole('button', { name: /Start exploring/ }).click();
    const input = page.getByLabel(kind === 'blogs' ? 'Search travel blogs' : 'Place name and city');
    await input.fill(query);
    await page.getByRole('button', { name: kind === 'blogs' ? 'Search blogs' : 'Search Google places', exact: true }).click();
    await expect.poll(() => searches).toBe(1);
    await expect(page.locator('.recent-searches')).toHaveCount(0);
    async function openHistory() {
      await page.getByRole('button', { name: 'HistoryReader', exact: true }).click();
      await page.getByRole('button', { name: 'Recent searches', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Recent searches', exact: true })).toBeVisible();
    }
    await openHistory();
    const history = page.locator('.recent-searches').filter({ has: page.getByRole('heading', { name: kind === 'blogs' ? 'Blog searches' : 'Place searches', exact: true }) });
    await expect(history.getByRole('button', { name: query, exact: true })).toBeVisible();
    await page.reload();
    await openHistory();
    await expect(history.getByRole('button', { name: query, exact: true })).toBeVisible();
    expect(searches).toBe(1);
    await history.getByRole('button', { name: query, exact: true }).click();
    await expect(input).toHaveValue(query);
    await expect.poll(() => searches).toBe(2);
    await page.getByRole('button', { name: 'Trips', exact: true }).click();
    await page.getByRole('button', { name: 'Discover', exact: true }).click();
    await expect(input).toHaveValue(query);
    expect(searches).toBe(2);
    await openHistory();
    await expect(history.getByRole('button', { name: query, exact: true })).toHaveCount(1);
    await history.getByRole('button', { name: /Clear .* searches/ }).click();
    await expect(history).toContainText('No recent searches yet.');
    await page.reload();
    await openHistory();
    await expect(history).toContainText('No recent searches yet.');
  });
}
