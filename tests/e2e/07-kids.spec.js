// Final-review fixes on the children's screens: a calm home for 8–10, the teen home unchanged, the kid's welcome
// (family code, avatar, squad, promises), invite codes leaving the address bar, and modal sheets that trap focus. Made-up data only.
import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });
const as = async (page, who, path) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/onboarding/');
  await page.evaluate(w => { window.Flicky.mock.reset(); return window.Flicky.api.auth.mockAs(w); }, who);
  await page.goto(path);
};

for (const width of [390, 1280]) {
  test(`8–10 home: one next thing and the next session, the rest under More (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await as(page, 'c_maya', '/student/#home');
    await expect(page.getByText('Hi Maya! 👋')).toBeVisible();
    await expect(page.locator('#view .next-thing')).toHaveCount(1);
    await expect(page.locator('#view section.next')).toHaveCount(1);
    const more = page.locator('#view details.more-fold');
    await expect(more).toHaveCount(1);
    await expect(more).not.toHaveAttribute('open', '');
    await expect(page.locator('#view > .wrap > .card:not(.next):not(.next-thing):not(.more-fold)')).toHaveCount(0);
    await more.locator('summary').click();
    await expect(more.getByText('The Ladder', { exact: true })).toBeVisible();
    await expect(more.getByText(/days of practice in a row/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

test('teen home keeps its tiles; the junior programme age comes from config; sheets trap focus', async ({ page }) => {
  await as(page, 'c_m19', '/student/#home');
  await expect(page.locator('#view details.more-fold')).toHaveCount(0);
  await page.goto('/student/#juniors');
  await expect(page.getByText('For ages 14–16')).toBeVisible();
  await page.goto('/student/#me');
  const opener = page.locator('#view [data-act="report"]');
  await opener.click();
  await expect(page.locator('.sheet')).not.toHaveAttribute('inert', '');
  await expect(page.locator('.app')).toHaveAttribute('inert', '');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.querySelector('.sheet').contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toHaveAttribute('inert', '');
  await expect(opener).toBeFocused();
});

test('onboarding: the kid’s welcome is code, hi, avatar, squad, promises; invite codes leave the address bar', async ({ page }) => {
  await as(page, 'c_maya', '/onboarding/');
  await page.evaluate(() => { const M = window.Flicky.mock, db = M.db(); db.children.c_new = { ...db.children.c_maya, id: 'c_new', firstName: 'Noor', xp: 0, logic: null, week: 1, promised: [] }; M.save(); return window.Flicky.api.auth.mockAs('c_new'); });
  await page.goto('/onboarding/?join=NOPE-CODE#k1');
  await expect.poll(() => page.url()).not.toContain('join=');
  await page.goto('/onboarding/#k3');
  await expect(page.getByRole('heading', { level: 1, name: 'Pick your avatar' })).toBeVisible();
  await page.goto('/onboarding/#k5');
  await expect(page.getByRole('heading', { level: 1, name: 'Our squad promises' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^✓ / })).not.toHaveCount(0); /* the squad's promises, from its values pack */
  await expect(page.getByRole('button', { name: 'I promise' })).toBeDisabled();
  await expect(page.locator('[data-act="answer"]')).toHaveCount(0); /* no puzzle step any more */
  expect(await page.evaluate(() => window.Flicky.mock.db().children.c_new.xp)).toBe(0);
  expect(await page.evaluate(() => window.Flicky.i18n.missing())).toEqual([]);
});
