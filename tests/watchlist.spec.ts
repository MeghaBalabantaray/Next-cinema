import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('reset').click();
  await expect(page.getByTestId('online-state')).toContainText('Online');
  await expect(page.getByTestId('queue-count')).toContainText('0 queued');
  await expect(page.getByTestId('sync-status')).toContainText(/Reset complete|Synced/);
});

test('persists optimistic watchlist changes across refreshes', async ({ page }) => {
  await page.getByTestId('toggle-aapl').click();
  await expect(page.getByTestId('toggle-aapl')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('aria-status')).toContainText('Added to watchlist');

  await page.reload();
  await expect(page.getByTestId('toggle-aapl')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sync-status')).toContainText(/Synced|Ready/);
});

test('queues offline changes and syncs them when back online', async ({ page }) => {
  await page.getByTestId('online-toggle').click();
  await expect(page.getByTestId('online-state')).toContainText('Offline');

  await page.getByTestId('toggle-msft').click();
  await expect(page.getByTestId('toggle-msft')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('queue-count')).toContainText('1 queued');

  await page.reload();
  await expect(page.getByTestId('toggle-msft')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('queue-count')).toContainText('1 queued');

  await page.getByTestId('online-toggle').click();
  await expect(page.getByTestId('online-state')).toContainText('Online');
  await expect(page.getByTestId('queue-count')).toContainText('0 queued');
  await expect(page.getByTestId('sync-status')).toContainText('Synced');
});

test('rolls back optimistic updates after an online server failure', async ({ page }) => {
  await page.getByTestId('fail-next').click();
  await page.getByTestId('toggle-nvda').click();

  await expect(page.getByTestId('toggle-nvda')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('sync-status')).toContainText('Rolled back after failed sync');
  await expect(page.getByTestId('sync-error')).toContainText('Injected sync failure');
});

test('broadcasts same-tab-context edits and resolves simultaneous conflict with LWW', async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const second = await context.newPage();

  await first.goto('/');
  await first.getByTestId('reset').click();
  await second.goto('/');

  await first.getByTestId('online-toggle').click();
  await expect(first.getByTestId('online-state')).toContainText('Offline');
  await expect(second.getByTestId('online-state')).toContainText('Offline');

  await first.getByTestId('toggle-tsla').click();
  await expect(second.getByTestId('toggle-tsla')).toHaveAttribute('aria-pressed', 'true');

  await second.getByTestId('toggle-tsla').click();
  await expect(first.getByTestId('toggle-tsla')).toHaveAttribute('aria-pressed', 'false');

  await first.getByTestId('online-toggle').click();
  await expect(first.getByTestId('queue-count')).toContainText('0 queued');
  await expect(second.getByTestId('toggle-tsla')).toHaveAttribute('aria-pressed', 'false');

  await context.close();
});
