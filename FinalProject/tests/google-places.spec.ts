import { test, expect } from './cloud-fixture';

test('Google places can be confirmed, saved by ID, reopened and removed without storing provider content', async ({ page }) => {
  await page.route('https://maps.googleapis.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `window.google={maps:{Map:class {constructor(el){el.textContent='Test map loaded'} fitBounds(){}},LatLngBounds:class {extend(){}},marker:{AdvancedMarkerElement:class {constructor(o){document.querySelector('.google-map').dataset.marker=o.title}}}}};` }));
  const place = { id: 'google_test_place', name: 'A Korean shrine', address: 'Jeonju, South Korea', lat: 35.8, lng: 127.1 };
  const description = 'A historic shrine with peaceful grounds.';
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: route.request().url().includes('id=') ? [{ ...place, description }] : [place] } }));
  let stopWrites = 0;
  let stops: object[] = [];
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    const method = route.request().method();
    if (method === 'POST') {
      stopWrites++;
      const body = route.request().postDataJSON();
      expect(Object.keys(body).sort()).toEqual(['category_id', 'cost_won', 'day', 'label', 'place_id', 'source_url', 'trip_id', 'use_place_title']);
      expect(body.place_id).toBe(place.id);
      expect(body.cost_won).toBe(15000);
      const stop = { ...body, id: 'saved-stop' }; stops = [stop];
      await route.fulfill({ json: stop });
    } else if (method === 'DELETE') { stops = []; await route.fulfill({ json: [{ id: 'saved-stop' }] }); }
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
  await expect(page.getByRole('region', { name: 'Add selected place to trip' })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Add selected place to trip' })).toContainText('My map trip');
  await expect(page.getByLabel('Day', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Your activity name')).toHaveCount(0);
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Food' });
  await page.getByLabel('Cost type', { exact: true }).selectOption('estimated');
  await page.getByLabel('Estimated cost per person (₩)', { exact: true }).fill('15000');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added to My map trip' })).toBeVisible();
  await page.locator('.google-cards').getByRole('button', { name: '✓ Added to trip', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('This place has already been added to My map trip.');
  expect(stopWrites).toBe(1);
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Find your place' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your Google stops' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Your place itinerary' })).toContainText('A Korean shrine');
  await expect(page.locator('.trip-items')).toContainText('Food');
  await expect(page.getByRole('button', { name: 'Create itinerary preview ↗' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create AI itinerary preview' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Current itinerary', exact: true })).toBeVisible();
  await expect(page.locator('.stop').filter({ hasText: 'A Korean shrine' })).toContainText('09:00');
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Current itinerary', exact: true })).toBeVisible();
  await expect(page.locator('.stop').filter({ hasText: 'A Korean shrine' })).toContainText('09:00');

  await expect(page.locator('.google-map')).toHaveCount(0);
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your Google stops' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove A Korean shrine' })).toHaveCount(0);
  await expect(page.getByLabel('Place name and city')).toBeVisible();
  await expect(page.getByText(place.address, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Remove A Korean shrine' }).click();
  await expect(page.getByRole('button', { name: 'Create AI itinerary preview' })).toBeDisabled();
});

test('Google wishlist saves without a trip, survives reload, adds to a trip and removes independently', async ({ page }) => {
  const place = { id: 'wishlist_place', name: 'Provider place name', address: 'South Korea', lat: 37.5, lng: 127, description: 'A peaceful garden.' };
  let providerCalls = 0;
  let providerBlocked = false;
  await page.route('**/api/places?*', route => {
    providerCalls++;
    return providerBlocked ? route.fulfill({ status: 429, json: { error: 'Quota reached' } }) : route.fulfill({ json: { results: [place] } });
  });
  let wishlist: object[] = [];
  let stops: object[] = [];
  await page.route('**/rest/v1/google_wishlist_items?*', async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      expect(body).toEqual({ place_id: place.id, label: 'My garden afternoon', source_url: 'https://example.com/garden-blog' });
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
      expect(body.label).toBe('My garden afternoon');
      expect(body.source_url).toBe('https://example.com/garden-blog');
      expect(body.cost_won).toBe(0);
      expect(body.use_place_title).toBe(true);
      expect(body.category_id).toBe('30000000-0000-4000-8000-000000000003');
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
  await page.getByLabel('Blog source link (optional)').fill('https://example.com/garden-blog');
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
  providerBlocked = true;
  const callsBeforeAdd = providerCalls;
  page.once('dialog', dialog => dialog.accept());
  await page.getByLabel('Category for My garden afternoon').selectOption({ label: 'Food' });
  await page.getByLabel('Cost type', { exact: true }).selectOption('free');
  await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
  await expect(page.getByRole('button', { name: '✓ Added to trip', exact: true })).toBeDisabled();
  await expect(page.getByRole('status')).toContainText('Added to Garden trip');
  await expect(page.getByRole('region', { name: 'Add selected place to trip' })).toHaveCount(0);
  expect(providerCalls).toBe(callsBeforeAdd);
  await page.getByRole('button', { name: 'Remove My garden afternoon', exact: true }).click();
  await expect(page.getByText(/No Google places saved yet/)).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('My garden afternoon');
  await expect(page.locator('.trip-items')).toContainText('Food');
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('My garden afternoon');
});


test('trip selection preserves the chosen Google place and a failed save can be retried', async ({ page }) => {
  const place = { id: 'test_place', name: 'Test garden', address: 'Seoul', lat: 37.5, lng: 127 };
  await page.route('**/api/places?*', route => route.fulfill({ json: { results: [place] } }));
  let fail = true;
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
    if (fail) return route.fulfill({ status: 403, json: { code: '42501', message: 'RLS denied' } });
    const body = route.request().postDataJSON();
    expect(body.trip_id).toBe(secondTrip);
    expect(body.label).toBe('Saved place');
    expect(body.category_id).toBe('30000000-0000-4000-8000-000000000003');
    await route.fulfill({ json: { id: 'stop', ...body } });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('TripReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  for (const title of ['First trip', 'Second trip']) {
    await page.getByLabel('New trip').fill(title);
    await page.getByRole('button', { name: /Create trip/ }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  const secondTrip = await page.getByLabel('Add places to').inputValue();
  await page.getByLabel('Add places to').selectOption({ label: 'First trip' });
  await page.getByLabel('Place name and city').fill('Garden Seoul');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  await page.locator('.google-cards').getByRole('button', { name: '+ Add to trip', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Add selected place to trip' });
  await expect(panel).toBeFocused();
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Food' });
  await page.getByLabel('Add places to').selectOption(secondTrip);
  await expect(panel).toContainText('Second trip');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(panel.getByRole('alert')).toContainText('not accessible to your current session');
  await expect(page.getByLabel('Category', { exact: true })).toHaveValue('30000000-0000-4000-8000-000000000003');
  fail = false;
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Add Google stop to trip' }).click();
  await expect(panel.getByRole('status')).toHaveText('Added to Second trip. Open Trips to see it in your itinerary.');
});

test('Discover keeps Google and blog searches across Trips and Wishlist without repeating provider requests', async ({ page }) => {
  let placeCalls = 0, blogCalls = 0;
  await page.route('**/api/places?*', route => {
    placeCalls++;
    return route.fulfill({ json: { results: [{ id: 'retained_garden', name: 'Retained garden', address: 'Seoul', lat: 37.5, lng: 127 }] } });
  });
  await page.route('**/api/blogs?*', route => {
    blogCalls++;
    const secondPage = new URL(route.request().url()).searchParams.get('page') === '2';
    return route.fulfill({ json: { results: [{ title: secondPage ? 'Second page inspiration' : 'First page inspiration', snippet: 'A day exploring Seoul.', url: 'https://example.com/travel', blogName: 'Travel notes', publishedAt: '' }], hasMore: !secondPage } });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('SearchReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByLabel('Search travel blogs').fill('Seoul gardens');
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('link', { name: /Second page inspiration/ })).toBeVisible();
  await page.getByLabel('Place name and city').fill('Garden Seoul');
  await page.getByRole('button', { name: 'Search Google places' }).click();
  await expect(page.getByRole('heading', { name: 'Retained garden' })).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('A new plan');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await expect(page.getByRole('heading', { name: 'A new plan', exact: true })).toBeVisible();
  for (const via of ['Trips', 'Wishlist']) {
    await page.getByRole('button', { name: via, exact: true }).click();
    await page.getByRole('button', { name: 'Discover', exact: true }).click();
    await expect(page.getByLabel('Place name and city')).toHaveValue('Garden Seoul');
    await expect(page.getByLabel('Search travel blogs')).toHaveValue('Seoul gardens');
    await expect(page.getByRole('heading', { name: 'Retained garden' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Second page inspiration/ })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Page 2' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeEnabled();
  }
  expect(placeCalls).toBe(1);
  expect(blogCalls).toBe(2);
});


test('saved place itinerary automatically spreads days and adapts to trip settings', async ({ page }) => {
  await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: Array.from({ length: 6 }, (_, i) => ({ id: `stop-${i}`, label: `Activity ${i + 1}`, place_id: `place_${i}`, day: 14 })) }));
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('AutoPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Automatic days');
  await page.getByRole('button', { name: /Create trip/ }).click();
  const plan = page.getByRole('region', { name: 'Your place itinerary' });
  await expect(plan).toBeVisible();
  await expect(plan.locator('.day').filter({ has: page.getByRole('heading', { name: 'Day 1', exact: true }) })).toContainText('Activity 4');
  await expect(plan.locator('.day').filter({ has: page.getByRole('heading', { name: 'Day 3', exact: true }) })).toContainText('Activity 6');
  await page.getByLabel('Days', { exact: true }).fill('1');
  await expect(page.getByText('Saved to your private account', { exact: false })).toBeVisible();
  await expect(plan.getByRole('heading', { name: 'Day 3', exact: true })).toHaveCount(0);
  await expect(plan.getByRole('heading', { name: 'Needs more time', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: /^Pace/ }).selectOption('Packed');
  await expect(plan.locator('.day').filter({ has: page.getByRole('heading', { name: 'Day 1', exact: true }) })).toContainText('Activity 4');
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Your place itinerary' })).toContainText('Activity 6');
});


test('Google places use one AI generation flow and one current itinerary', async ({ page }) => {
  let mixedStops = [
    { id: 'mixed-stop-1', label: 'Lunch', place_id: 'lunch_place', day: 1 },
    { id: 'mixed-stop-2', label: 'Garden visit', place_id: 'garden_place', day: 1 },
  ];
  await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: mixedStops }));
  await page.route('**/api/itinerary', route => route.fulfill({ json: {
    placements: mixedStops.map((p, i) => ({ id: p.id, planned_day: 1, stop_order: i })),
    layout: mixedStops.map(p => ({ id: p.id, planned_day: null, stop_order: null, minutes: 90 })),
    days: 1, pace: 'Balanced', dayPaces: {},
  } }));
  await page.route('**/rest/v1/rpc/save_trip_stop_order', route => {
    const { placements } = route.request().postDataJSON();
    mixedStops = mixedStops.map(p => ({ ...p, ...placements.find((s: { id: string }) => s.id === p.id) }));
    return route.fulfill({ json: placements });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('MixedPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('A mixed day');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await page.getByLabel('Days', { exact: true }).fill('1');
  const plan = page.getByRole('region', { name: 'Your place itinerary' });
  await expect(page.getByRole('button', { name: 'Create itinerary preview ↗' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create AI itinerary preview' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Create AI itinerary preview' }).click();
  await expect(page.getByLabel('AI itinerary suggestion')).toBeVisible();
  await expect(plan.locator('.stop')).toHaveCount(2);
  await expect(plan.locator('.stop').filter({ hasText: 'Lunch' })).toContainText('09:00');
  await expect(plan.locator('.stop').filter({ hasText: 'Garden visit' })).toContainText('12:40 finish');
  await page.getByRole('button', { name: 'Apply AI plan', exact: true }).click();
  await expect(page.getByLabel('AI itinerary suggestion')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Current itinerary', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.locator('.stop')).toHaveCount(2);
  await expect(page.locator('.stop').filter({ hasText: 'Garden visit' })).toContainText('12:40 finish');
});

test('trip items support editing, cancel, failed save, reload and removal', async ({ page }) => {
  let stop = { id: 'editable-stop', label: 'Lunch', minutes: 90 };
  let removed = false;
  let rejectSave = true;
  await page.route('**/rest/v1/google_trip_stops?*', async route => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      expect(request.url()).toContain('id=eq.editable-stop');
      expect(request.url()).toContain('trip_id=eq.');
      expect(request.postDataJSON()).toEqual({ label: 'Lunch and a walk', minutes: 150, category_id: '30000000-0000-4000-8000-000000000003', cost_won: null });
      if (rejectSave) {
        rejectSave = false;
        await route.fulfill({ status: 403, json: { message: 'Denied' } });
      } else {
        stop = { ...stop, ...request.postDataJSON() };
        await route.fulfill({ json: [{ id: stop.id }] });
      }
    } else if (request.method() === 'DELETE') {
      removed = true; await route.fulfill({ json: [{ id: stop.id }] });
    } else await route.fulfill({ json: removed ? [] : [stop] });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('TripEditor');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByLabel('New trip').fill('Editable trip');
  await page.getByRole('button', { name: /Create trip/ }).click();
  await page.getByRole('button', { name: 'Edit Lunch', exact: true }).click();
  await page.getByLabel('Activity name', { exact: true }).fill('Discard this');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('Lunch');
  await page.getByRole('button', { name: 'Edit Lunch', exact: true }).click();
  await page.getByLabel('Activity name', { exact: true }).fill('Lunch and a walk');
  await page.getByLabel('Visit duration (minutes)').fill('150');
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Food' });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Could not save this change');
  await expect(page.getByLabel('Activity name', { exact: true })).toHaveValue('Lunch and a walk');
  await expect(page.locator('.stop')).toContainText('90 min visit');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('Lunch and a walk');
  await expect(page.locator('.stop')).toContainText('150 min visit · 11:30 finish');
  await page.reload();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.locator('.stop')).toContainText('150 min visit · 11:30 finish');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Remove Lunch and a walk', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create AI itinerary preview' })).toBeDisabled();
});
