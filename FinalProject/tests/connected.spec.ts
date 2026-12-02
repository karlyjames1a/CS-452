import { test, expect } from './cloud-fixture';

test('live blog search displays source links, empty results, and recoverable errors', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('BlogReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.route('**/api/blogs?*', route => route.fulfill({ json: { results: [{ title: '<img src=x onerror=alert(1)> A blog', snippet: 'Original source snippet', url: 'https://example.com/post', blogName: 'Author', publishedAt: '2026-12-01' }], hasMore: true } }));
  await page.getByLabel('Search travel blogs').fill('Korea travel');
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  const link = page.getByRole('link', { name: /A blog/ });
  await expect(link).toHaveAttribute('href', 'https://example.com/post');
  await expect(page.locator('.blog-result img')).toHaveCount(0);
  await page.route('**/api/blogs?*', route => route.fulfill({ json: { results: [], hasMore: false } }));
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('No blog results. Try another search.')).toBeVisible();
  await page.route('**/api/blogs?*', route => route.fulfill({ status: 429, json: { error: 'Search limit reached. Please try again later.' } }));
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Search limit reached' })).toBeVisible();
});

test('failed cloud writes do not claim a save or change the wishlist', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('CloudReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await expect(page.getByText('Saved to your private account', { exact: false })).toBeVisible();
  await page.route('**/rest/v1/rpc/save_planner_state', route => route.fulfill({ status: 409, json: { code: '40001', message: 'Conflict' } }));
  const card = page.getByRole('article').filter({ has: page.getByRole('button', { name: 'Hanok Village', exact: true }) });
  await card.getByRole('button', { name: '♡ Save', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'changed' })).toBeVisible();
  await expect(card.getByRole('button', { name: '♡ Save', exact: true })).toBeVisible();
});

test('a new cloud profile can explicitly import the existing browser collection', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sori-demo-v1', JSON.stringify({ username: 'LegacyReader', wishlist: ['hanok'], trips: [] })));
  await page.goto('/');
  await expect(page.getByLabel('What should we call you?')).toHaveValue('LegacyReader');
  await page.getByRole('button', { name: 'Import my browser demo', exact: true }).click();
  await page.getByRole('button', { name: /Wishlist/ }).click();
  await expect(page.getByRole('button', { name: 'Hanok Village', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Wishlist/ }).click();
  await expect(page.getByRole('button', { name: 'Hanok Village', exact: true })).toBeVisible();
});

test('missing cloud migration shows a retry action and preserves the browser demo', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sori-demo-v1', JSON.stringify({ username: 'LegacyReader', wishlist: ['hanok'], trips: [] })));
  await page.route('**/rest/v1/rpc/get_planner_state', route => route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'Missing function' } }));
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: '202612010001_connected_planner.sql' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry connection' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sori-demo-v1')!).wishlist)).toEqual(['hanok']);
});

test('Korean search helper previews and submits the query, preserves pagination, and can be disabled', async ({ page }) => {
  const queries: string[] = [];
  await page.route('**/api/blogs?*', route => {
    queries.push(new URL(route.request().url()).searchParams.get('q')!);
    return route.fulfill({ json: { results: [{ title: 'Mokpo travel notes', snippet: 'Travel inspiration', url: 'https://example.com/mokpo', blogName: 'Writer', publishedAt: '' }], hasMore: true } });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('KoreanReader');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByLabel('Search travel blogs').fill('Mokpo trip');
  await expect(page.getByText('Blog search query: 목포 여행', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Results for “목포 여행”' })).toBeVisible();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Page 2' })).toBeVisible();
  await page.getByLabel('Use Korean search helper').uncheck();
  await expect(page.getByText('Blog search query: Mokpo trip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByLabel('Use Korean search helper')).not.toBeChecked();
  await expect(page.getByLabel('Search travel blogs')).toHaveValue('Mokpo trip');
  await page.getByRole('button', { name: 'Search blogs', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Results for “Mokpo trip”' })).toBeVisible();
  expect(queries).toEqual(['목포 여행', '목포 여행', 'Mokpo trip']);
});

for (const operation of ['get_planner_state', 'save_planner_state']) {
  test(`expired JWT refreshes the same account and retries ${operation} once`, async ({ page }) => {
    let attempts = 0;
    let refreshes = 0;
    await page.route('**/auth/v1/token?grant_type=refresh_token', async route => {
      refreshes++;
      await route.fallback();
    });
    await page.route(`**/rest/v1/rpc/${operation}`, async route => {
      attempts++;
      if (attempts === 1) await route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' } });
      else await route.fallback();
    });
    await page.goto('/');
    await page.getByLabel('What should we call you?').fill('SessionReader');
    await page.getByRole('button', { name: /Start exploring/ }).click();
    await expect(page.getByText('Saved to your private account', { exact: false })).toBeVisible();
    expect(attempts).toBe(2);
    expect(refreshes).toBe(1);
  });
}

test('repeated expired JWT stops after one refresh and offers recovery', async ({ page }) => {
  let attempts = 0;
  let refreshes = 0;
  await page.route('**/auth/v1/token?grant_type=refresh_token', async route => { refreshes++; await route.fallback(); });
  await page.route('**/rest/v1/rpc/get_planner_state', async route => {
    attempts++;
    await route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' } });
  });
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: 'Your session could not be refreshed' })).toBeVisible();
  expect(attempts).toBe(2);
  expect(refreshes).toBe(1);
  await expect(page.getByRole('button', { name: 'Retry connection' })).toBeVisible();
});
