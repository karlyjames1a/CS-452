import { test, expect } from './cloud-fixture';

test('a selected blog URL is saved with a place, reopens in Trips, and can be replaced or cleared', async ({ page }) => {
  const trip = { id: 'b0000000-0000-4000-8000-000000000074', title: 'Blog trip', days: 2, start: '', pace: 'Balanced', selected: [] };
  const source = 'https://example.com/mokpo-guide';
  await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ json: { version: 1, tripRevisions: { [trip.id]: 1 }, state: { username: 'SourceReader', wishlist: [], trips: [trip] } } }));
  await page.route('**/api/blogs?*', route => route.fulfill({ json: { results: [{ url: source, title: 'Mokpo ideas', snippet: 'Trip ideas', blogName: 'Travel blog', publishedAt: '' }], hasMore: false, query: 'Mokpo trip' } }));
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: [{ id: 'source_place', name: 'Museum', address: 'Mokpo, South Korea', lat: 34.8, lng: 126.4 }] } }));
  let stops: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/google_trip_stops?*', route => {
    const method = route.request().method();
    if (method === 'POST') {
      const body = route.request().postDataJSON();
      expect(body.source_url).toBe(source);
      stops = [{ id: 'source-stop', ...body }];
      return route.fulfill({ json: stops[0] });
    }
    if (method === 'PATCH') {
      stops = stops.map(stop => ({ ...stop, ...route.request().postDataJSON() }));
      return route.fulfill({ json: [{ id: 'source-stop' }] });
    }
    return route.fulfill({ json: stops });
  });
  await page.goto('/');
  await page.getByLabel('Search travel blogs').fill('Mokpo trip');
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  await page.getByRole('button', { name: 'Use as source for a place' }).click();
  await page.getByLabel('Place name and city').fill('Museum Mokpo');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
  await expect(page.getByLabel('Blog source link (optional)')).toHaveValue(source);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added to Blog trip' })).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  const items = page.locator('.trip-items');
  await expect(items.getByRole('link', { name: 'Read original blog' })).toHaveAttribute('href', source);
  await items.getByRole('button', { name: /^Edit / }).click();
  await page.getByLabel('Blog source link (optional)').fill('https://example.com/updated');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(items.getByRole('link', { name: 'Read original blog' })).toHaveAttribute('href', 'https://example.com/updated');
  await items.getByRole('button', { name: /^Edit / }).click();
  await page.getByLabel('Blog source link (optional)').fill('');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(items.getByRole('link', { name: 'Read original blog' })).toHaveCount(0);
  expect(stops[0].source_url).toBeNull();
});
