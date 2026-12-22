import { expect, test } from '@playwright/test';

test('Workflow safe delete lifecycle + Admin /users + end_user 403 boundary', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Admin /users lists seeded users
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: '用户与权限' })).toBeVisible();
  await expect(page.getByText('local-dev-user')).toBeVisible();
  await expect(page.getByText('local-end-user')).toBeVisible();
  await page.screenshot({ path: 'tests/e2e/screenshots/admin-users.png' });

  // 2. WorkflowsPage: create blank draft workflow then safely delete via ConfirmDialog
  await page.goto('/workflows');
  await expect(page.getByRole('heading', { name: '流程中心' })).toBeVisible();
  await page.getByTestId('create-workflow-btn').click();
  const wfName = `临时草稿_${Date.now()}`;
  await page.getByTestId('new-workflow-name-input').fill(wfName);
  await page.getByTestId('confirm-create-workflow-btn').click();
  await expect(page).toHaveURL(/\/studio\//);

  await page.goto('/workflows');
  const row = page.locator('tr', { hasText: wfName });
  await expect(row).toBeVisible();
  await row.locator('[data-testid^="delete-workflow-"]').click();
  await page.getByTestId('confirm-delete-workflow').click();
  await expect(row).toBeHidden();

  // 3. Switch role to end_user in sessionStorage: Studio entry hidden in UserAccountMenu, Studio routes render 403 ForbiddenState
  await page.addInitScript(() => {
    window.sessionStorage.setItem('studio.devRole', 'end_user');
  });
  await page.goto('/apps');
  await page.getByTestId('user-account-menu-trigger').click();
  await expect(page.getByTestId('switch-portal-link')).toBeHidden();

  await page.goto('/applications');
  await expect(page.getByTestId('forbidden-state')).toBeVisible();
  await page.screenshot({ path: 'tests/e2e/screenshots/forbidden-403.png' });
});
