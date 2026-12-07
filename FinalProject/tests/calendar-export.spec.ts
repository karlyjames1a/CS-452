import { readFile } from 'node:fs/promises';
import { test, expect } from './cloud-fixture';
test('downloads the current dated itinerary with visit times, costs and map links', async ({ page }) => {
  const trip = { id: 'b0000000-0000-4000-8000-000000000087', title: 'Calendar trip', start: '2026-12-31', days: 2, pace: 'Balanced', selected: [] };
  await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ json: { version: 1, tripRevisions: { [trip.id]: 1 }, state: { username: 'CalendarPlanner', wishlist: [], trips: [trip] } } }));
  await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: [
    { id: 'paid', label: 'Museum', place_id: 'museum', minutes: 120, cost_won: 15000, planned_day: 2, stop_order: 0 },
    { id: 'omitted', label: 'Unscheduled visit', planned_day: 0, stop_order: 0 },
  ] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  const button = page.getByRole('button', { name: 'Export to calendar (.ics)', exact: true });
  await expect(button).toBeEnabled();
  const downloadEvent = page.waitForEvent('download');
  await button.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('Calendar trip-itinerary.ics');
  const data = (await readFile((await download.path())!, 'utf8')).replace(/\r\n /g, '');
  expect(data).toContain('BEGIN:VCALENDAR\r\n');
  expect(data).toContain('DTSTART:20270101T000000Z');
  expect(data).toContain('SUMMARY:Museum');
  expect(data).toContain('₩15\\,000 estimated per person');
  expect(data).toContain('query_place_id=museum');
  expect(data).not.toContain('SUMMARY:Unscheduled visit');
  await expect(page.getByRole('status').filter({ hasText: 'Calendar file downloaded' })).toContainText('1 unscheduled stops were omitted');
});
