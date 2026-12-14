// Journey 4: the demo parent signs in by email link and reads the children's weekly reports.
import { test, expect } from '@playwright/test';

async function freshStart(page, path = '/onboarding/') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(path);
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.reload();
}

test('Journey 4: parent signs in by email link and sees Maya’s and Leo’s weekly reports', async ({ page }) => {
  await freshStart(page, '/onboarding/#signin');
  await page.getByRole('link', { name: /I’m a grown-up/ }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.locator('#step').getByLabel('Email').fill('wei.chen@family.example');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  // Prototype stand-in for tapping the link in the email.
  await page.locator('.proto-bar').getByRole('button', { name: 'Open the email link' }).click();

  await page.waitForURL(/\/parent\//);
  await expect(page.getByText('Good morning, Wei').or(page.getByText(/^Good (afternoon|evening), Wei$/))).toBeVisible();

  await page.getByRole('link', { name: 'Reports', exact: true }).first().click();
  await expect(page).toHaveURL(/#reports$/);
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();

  const kids = page.getByRole('group', { name: 'Choose a child' });
  await expect(kids.getByRole('button', { name: /Maya/ })).toHaveAttribute('aria-pressed', 'true');
  const main = page.locator('main');
  await expect(main.getByText('Maya’s week')).toBeVisible();
  await expect(main.getByText('Logic', { exact: true }).first()).toBeVisible();
  await expect(main.getByText('Character', { exact: true }).first()).toBeVisible();
  await expect(main.getByText(/Character highlight/).first()).toBeVisible();
  await expect(main.locator('.char-pts li')).toHaveCount(4);

  await kids.getByRole('button', { name: /Leo/ }).click();
  await expect(kids.getByRole('button', { name: /Leo/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Leo’s week')).toBeVisible();
  await expect(main.getByText('Maya’s week')).toHaveCount(0);
  await expect(main.getByText('Logic', { exact: true }).first()).toBeVisible();
  await expect(main.getByText('Character', { exact: true }).first()).toBeVisible();
});
