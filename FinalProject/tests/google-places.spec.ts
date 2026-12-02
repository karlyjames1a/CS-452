import { test, expect } from './cloud-fixture';

test('Google places can be confirmed, saved by ID, reopened and removed without storing provider content', async ({ page }) => {
  await page.route('https://maps.googleapis.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `window.google={maps:{Map:class {constructor(el){el.textContent='Test map loaded'} fitBounds(){}},LatLngBounds:class {extend(){}},marker:{AdvancedMarkerElement:class {constructor(o){document.querySelector('.google-map').dataset.marker=o.title}}}}};` }));
  const place = { id: 'google_test_place', name: 'A Korean shrine', address: 'Jeonju, South Korea', lat: 35.8, lng: 127.1 };
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: [place] } }));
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
  await page.getByLabel('New Jeonju trip').fill('My map trip');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await page.getByLabel('Place name and city').fill('Shrine, Jeonju');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  await page.getByRole('button', { name: 'Select place' }).click();
  await expect(page.locator('.google-map')).toHaveAttribute('data-marker', place.name);
  await page.getByLabel('Your activity name').fill('Morning history walk');
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Google stop saved' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByText('Morning history walk', { exact: true })).toBeVisible();
  await expect(page.getByText(place.address, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show on map' }).click();
  await expect(page.locator('.google-map')).toHaveAttribute('data-marker', place.name);
  await page.getByRole('button', { name: 'Remove Morning history walk' }).click();
  await expect(page.getByText('No Google stops saved yet.')).toBeVisible();
});
