import { test, expect } from './cloud-fixture';
for (const source of ['Discover', 'Wishlist']) {
  test(`${source} warns before adding a Busan place to a Jeonju trip and respects cancel`, async ({ page }) => {
    const trip = { id: 'b0000000-0000-4000-8000-000000000088', title: 'Jeonju getaway', start: '', days: 2, pace: 'Balanced', selected: [] };
    const place = { id: 'busan-place', name: 'Busan museum', address: 'Busan, South Korea', countryCode: 'KR', cityNames: ['Busan'], lat: 35.1, lng: 129 };
    await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ json: { version: 1, tripRevisions: { [trip.id]: 1 }, state: { username: 'CityPlanner', wishlist: [], trips: [trip] } } }));
    await page.route('**/rest/v1/trip_destinations?*', route => route.fulfill({ json: { city: 'Jeonju' } }));
    await page.route('**/rest/v1/google_wishlist_items?*', route => route.fulfill({ json: [{ id: 'wish', place_id: place.id, label: 'Museum visit' }] }));
    await page.route('**/api/places?*', route => route.fulfill({ json: { results: [place] } }));
    let writes = 0;
    await page.route('**/rest/v1/google_trip_stops?*', route => {
      if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
      writes++;
      return route.fulfill({ json: { id: 'stop', ...route.request().postDataJSON() } });
    });
    await page.goto('/');
    if (source === 'Discover') {
      await page.getByLabel('Place name and city').fill('Museum');
      await page.getByRole('button', { name: 'Search Google places' }).click();
      await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
    } else await page.getByRole('button', { name: 'Wishlist', exact: true }).click();
    const add = source === 'Discover' ? page.getByRole('button', { name: 'Add Google stop to trip' }) : page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true });
    page.once('dialog', async dialog => {
      expect(dialog.message()).toContain('Busan'); expect(dialog.message()).toContain('Jeonju');
      await dialog.dismiss();
    });
    await add.click();
    await expect(add).toBeEnabled();
    expect(writes).toBe(0);
    page.once('dialog', dialog => dialog.accept());
    await add.click();
    await expect.poll(() => writes).toBe(1);
    await expect(page.getByText('Added to Jeonju getaway. Open Trips to see it in your itinerary.', { exact: true })).toBeVisible();
  });
}
