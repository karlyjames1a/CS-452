import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
// Browser Auth/RPC are intercepted so no real account or cloud data is created.
export const test = base.extend<{ cloudFixture: void }>({
  cloudFixture: [async ({ page }, use) => {
    const user = { id: 'a0000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', created_at: '2026-12-01T00:00:00Z', app_metadata: {}, user_metadata: {}, is_anonymous: true };
    const env = readFileSync('.env', 'utf8');
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? env.match(/^NEXT_PUBLIC_SUPABASE_URL=['"]?([^'"\s]+)/m)?.[1];
    if (!url) throw new Error('Browser fixtures need the public Supabase URL.');
    await page.addInitScript(({ storageKey, user }) => {
      localStorage.setItem(storageKey, JSON.stringify({ user, access_token: 'synthetic-access-token', refresh_token: 'synthetic-refresh-token', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 }));
    }, { storageKey: `sb-${new URL(url).hostname.split('.')[0]}-auth-token`, user });
    await page.route('**/rest/v1/rpc/get_sharing_state', route => route.fulfill({ json: { sharedTrips: [], invitations: [] } }));
    await page.route('**/rest/v1/rpc/get_trip_sharing', route => route.fulfill({ json: { owner: { id: user.id, username: 'traveler' }, members: [], pending: [] } }));
    let cloud = { version: 0, tripRevisions: {} as Record<string, number>, state: { username: '', wishlist: [] as string[], trips: [] as { id: string }[] } };
    await page.route('https://maps.googleapis.com/**', route => route.abort());
    await page.route('**/rest/v1/categories?*', route => route.fulfill({ json: [
      { id: '30000000-0000-4000-8000-000000000003', slug: 'food', name_en: 'Food' },
      { id: '30000000-0000-4000-8000-000000000006', slug: 'other', name_en: 'Other' },
    ] }));
    await page.route('**/rest/v1/google_wishlist_items?*', route => route.fulfill({ json: [] }));
    await page.route('**/rest/v1/google_trip_stops?*', route => route.fulfill({ json: [] }));
    const dayPaces = new Map<string, Record<string, string>>();
    await page.route('**/rest/v1/trip_day_paces?*', route => route.fulfill({ json: [...dayPaces].flatMap(([trip_id, days]) => Object.entries(days).map(([day, pace]) => ({ trip_id, day: Number(day), pace }))) }));
    await page.route('**/rest/v1/rpc/save_trip_day_pace', route => {
      const args = route.request().postDataJSON();
      const days = { ...dayPaces.get(args.target_trip), [args.target_day]: args.new_pace };
      dayPaces.set(args.target_trip, days);
      return route.fulfill({ json: days });
    });
    const destinations = new Map<string, string>();
    await page.route('**/rest/v1/trip_destinations?*', async route => {
      const id = new URL(route.request().url()).searchParams.get('trip_id')?.replace('eq.', '') ?? '';
      if (route.request().method() === 'GET') await route.fulfill({ json: destinations.has(id) ? { city: destinations.get(id) } : null });
      else {
        const body = route.request().postDataJSON();
        destinations.set(body.trip_id ?? id, body.city);
        await route.fulfill({ json: { city: body.city } });
      }
    });
    const budgets = new Map<string, number | null>();
    await page.route('**/rest/v1/trip_budgets?*', async route => {
      if (route.request().method() === 'PATCH') {
        const id = new URL(route.request().url()).searchParams.get('trip_id')?.replace('eq.', '') ?? '';
        const body = route.request().postDataJSON();
        expect(Object.keys(body)).toEqual(['budget_won']);
        if (budgets.has(id)) { budgets.set(id, body.budget_won); await route.fulfill({ json: { budget_won: body.budget_won } }); }
        else await route.fulfill({ json: null });
      } else if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON();
        budgets.set(body.trip_id, body.budget_won);
        await route.fulfill({ json: { budget_won: body.budget_won } });
      } else {
        const id = new URL(route.request().url()).searchParams.get('trip_id')?.replace('eq.', '') ?? '';
        await route.fulfill({ json: budgets.has(id) ? { budget_won: budgets.get(id) } : null });
      }
    });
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
