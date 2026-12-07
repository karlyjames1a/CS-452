import { test, expect } from './cloud-fixture';

test('accepting an invitation exposes a shared trip with editor controls', async ({ page }) => {
  let accepted = false;
  const trip = { id: 'b0000000-0000-4000-8000-000000000088', title: 'Together in Korea', days: 3, start: '', pace: 'Balanced', selected: [], access: 'editor', revision: 1, ownerName: 'friend' };
  await page.route('**/rest/v1/rpc/get_sharing_state', route => route.fulfill({ json: { sharedTrips: accepted ? [trip] : [], invitations: accepted ? [] : [{ id: 'invitation', title: trip.title, inviter: 'friend' }] } }));
  await page.route('**/rest/v1/rpc/respond_to_invitation', route => {
    expect(route.request().postDataJSON()).toEqual({ invitation_id: 'invitation', accept: true });
    accepted = true;
    return route.fulfill({ json: null });
  });
  await page.route('**/rest/v1/rpc/save_shared_trip', route => {
    expect(route.request().postDataJSON().settings.days).toBe(4);
    trip.days = 4; trip.revision += 1;
    return route.fulfill({ json: null });
  });
  await page.goto('/');
  await page.getByLabel('What should we call you?').fill('traveler');
  await page.getByRole('button', { name: /Start exploring/ }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.locator('.trip-content')).toContainText('Shared by friend');
  await expect(page.getByRole('button', { name: 'Delete trip', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send invitation', exact: true })).toHaveCount(0);
  await page.getByLabel('Days', { exact: true }).fill('4');
  await expect(page.getByLabel('Days', { exact: true })).toHaveValue('4');
  await expect(page.getByRole('button', { name: 'Leave trip', exact: true })).toBeVisible();
});
