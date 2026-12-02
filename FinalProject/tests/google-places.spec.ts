import { test, expect } from './cloud-fixture';

test('Google places can be confirmed, saved by ID, reopened and removed without storing provider content', async ({ page }) => {
  await page.route('https://maps.googleapis.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `window.google={maps:{Map:class {constructor(el){el.textContent='Test map loaded'} fitBounds(){}},LatLngBounds:class {extend(){}},marker:{AdvancedMarkerElement:class {constructor(o){document.querySelector('.google-map').dataset.marker=o.title}}}}};` }));
  const place = { id: 'google_test_place', name: 'A Korean shrine', address: 'Jeonju, South Korea', lat: 35.8, lng: 127.1 };
  const description = 'A historic shrine with peaceful grounds.';
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: route.request().url().includes('id=') ? [{ ...place, description }] : [place] } }));
  let stops: object[] = [];
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    const method = route.request().method();
    if (method === 'POST') {
      const body = route.request().postDataJSON();
      expect(Object.keys(body).sort()).toEqual(['day', 'label', 'place_id', 'trip_id']);
      expect(body.place_id).toBe(place.id);
      const stop = { ...body, id: 'saved-stop' }; stops = [stop];
      await route.fulfill({ json: stop });
    } else if (method === 'DELETE') { stops = []; await route.fulfill({ status: 204 }); }
    else await route.fulfill({ json: stops });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('MapsReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('My map trip');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await expect(page.getByRole('heading', { name: 'My map trip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByLabel('Add places to')).toHaveText('My map trip');
  await page.getByLabel('Place name and city').fill('Shrine, Korea');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  await expect(page.getByText('No description available', { exact: true })).toBeVisible();
  await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
  await expect(page.locator('.google-map')).toHaveAttribute('data-marker', place.name);
  await page.getByLabel('Your activity name').fill('Morning history walk');
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Google stop saved' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByText('Morning history walk', { exact: true })).toBeVisible();
  await expect(page.getByText(place.address, { exact: true })).toHaveCount(0);
  await expect(page.locator('.google-map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Load place details' }).click();
  await expect(page.getByText(`${place.name} · ${place.address}`, { exact: true })).toBeVisible();
  await expect(page.getByText(description, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Morning history walk' }).click();
  await expect(page.getByText('No Google stops saved yet.')).toBeVisible();
});

test('Google wishlist saves without a trip, survives reload, adds to a trip and removes independently', async ({ page }) => {
  const place = { id: 'wishlist_place', name: 'Provider place name', address: 'South Korea', lat: 37.5, lng: 127, description: 'A peaceful garden.' };
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: [place] } }));
  let wishlist: object[] = [];
  let stops: object[] = [];
  await page.route('**/rest/v1/google_wishlist_items?*', async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      expect(body).toEqual({ place_id: place.id, label: 'My garden afternoon' });
      wishlist = [{ id: 'wish-1', ...body }];
      await route.fulfill({ json: wishlist[0] });
    } else if (route.request().method() === 'DELETE') {
      wishlist = []; await route.fulfill({ status: 204 });
    } else await route.fulfill({ json: wishlist });
  });
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      expect(body.place_id).toBe(place.id);
      expect(body.label).toBe('Garden visit');
      stops = [{ id: 'stop-1', ...body }]; await route.fulfill({ json: stops[0] });
    } else await route.fulfill({ json: stops });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('WishlistReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByLabel('Place name and city').fill('Garden, Seoul');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  const card = page.locator('.google-cards .place');
  await expect(card.locator('.place-art')).toBeVisible();
  await expect(card.getByText(place.description)).toBeVisible();
  await card.getByRole('button', { name: '♡ Save', exact: true }).click();
  await page.getByLabel('Your wishlist name').fill('My garden afternoon');
  await page.getByRole('button', { name: 'Save to wishlist', exact: true }).click();
  await expect(card.getByRole('button', { name: '♥ Saved', exact: true })).toBeDisabled();
  await page.reload();
  await page.getByRole('button', { name: 'Wishlist', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My garden afternoon' })).toBeVisible();
  await expect(page.getByText(place.address, { exact: true })).toHaveCount(0);
  await expect(page.locator('.google-map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Garden trip');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await expect(page.getByRole('heading', { name: 'Garden trip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Wishlist', exact: true }).click();
  await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
  await page.getByLabel('Your activity name').fill('Garden visit');
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(page.getByText('Google stop saved to this trip.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove My garden afternoon', exact: true }).click();
  await expect(page.getByText(/No Google places saved yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByText('Garden visit', { exact: true })).toBeVisible();
});
