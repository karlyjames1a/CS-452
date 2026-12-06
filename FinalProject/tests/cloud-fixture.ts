import { test as base, expect } from '@playwright/test';
// Browser Auth/RPC are intercepted so no real account or cloud data is created.
export const test = base.extend<{ cloudFixture: void }>({
  cloudFixture: [async ({ page }, use) => {
    const user = { id: 'a0000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', created_at: '2026-12-01T00:00:00Z', app_metadata: {}, user_metadata: {}, is_anonymous: true };
    let cloud = { version: 0, tripRevisions: {} as Record<string, number>, state: { username: '', wishlist: [] as string[], trips: [] as { id: string }[] } };
    await page.route('https://maps.googleapis.com/**', route => route.abort());
    await page.route('**/rest/v1/categories?*', route => route.fulfill({ json: [
      { id: '30000000-0000-4000-8000-000000000003', slug: 'food', name_en: 'Food' },
      { id: '30000000-0000-4000-8000-000000000006', slug: 'other', name_en: 'Other' },
    ] }));
    await page.route('**/rest/v1/google_wishlist_items?*', route => route.fulfill({ json: [] }));
    await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: [] }));
    await page.route('**/auth/v1/**', route => route.fulfill({ json: { user, access_token: 'synthetic-access-token', refresh_token: 'synthetic-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 } }));
    await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ json: cloud }));
    await page.route('**/rest/v1/rpc/save_planner_state', async route => {
      const args = route.request().postDataJSON();
      expect(args.expected_version).toBe(cloud.version);
      expect(args.expected_trip_revisions).toEqual(cloud.tripRevisions);
      cloud = { version: cloud.version + 1, tripRevisions: Object.fromEntries(args.payload.trips.map((t: { id: string }) => [t.id, (cloud.tripRevisions[t.id] ?? 0) + 1])), state: args.payload };
      await route.fulfill({ json: cloud });
    });
    await use();
  }, { auto: true }],
});
export { expect };
