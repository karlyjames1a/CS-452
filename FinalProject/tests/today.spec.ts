import { test, expect } from './cloud-fixture';

test('Today shows the current Korea day and opens the matching full trip', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-06T15:30:00Z'));
  const trip = { id: 'b0000000-0000-4000-8000-000000000095', title: 'Winter escape', start: '2026-12-06', days: 2, pace: 'Balanced', selected: [] };
  await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ json: { version: 1, tripRevisions: { [trip.id]: 1 }, state: { username: 'TodayPlanner', wishlist: [], trips: [trip] } } }));
  await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: [
    { id: 'first', trip_id: trip.id, label: 'First day museum', minutes: 90, cost_won: 10000 },
    { id: 'second', trip_id: trip.id, label: 'Second day market', minutes: 120, cost_won: 20000, place_id: 'market-id' },
  ] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const today = page.getByRole('region', { name: 'Today’s itinerary', exact: true });
  await expect(today).toContainText('2026-12-07');
  await expect(today).toContainText('Day 2 of 2');
  await expect(today).toContainText('Second day market');
  await expect(today).not.toContainText('First day museum');
  await expect(today).toContainText('₩20,000 per person');
  await expect(today).toContainText('11:00 finish');
  await expect(today.getByRole('link', { name: 'Open Second day market in Google Maps' })).toHaveAttribute('href', /market-id/);
  const directions = today.getByRole('link', { name: 'Get directions to Second day market' });
  await expect(directions).toBeVisible();
  await expect(directions).toHaveAttribute('href', /destination_place_id=market-id/);
  expect(await directions.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await today.getByRole('button', { name: 'View trip', exact: true }).click();
  await expect(page.locator('.trip-content')).toContainText('Winter escape');
});

test('Today explains how to schedule a trip when no dated trip covers today', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('TodayPlanner');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No trips scheduled for today' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Trips', exact: true }).click();
  await expect(page.getByLabel('New trip')).toBeVisible();
});
