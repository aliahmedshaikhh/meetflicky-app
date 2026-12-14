// Journey 6: Arabic flips the page right-to-left with every string translated; switching to French reloads in French.
// The languages are English, Arabic and French (Indonesian is retired for now).
import { test, expect } from '@playwright/test';

async function freshStart(page, path = '/onboarding/') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(path);
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.reload();
}
/* Waits until the page has booted (translations loaded and the language switcher mounted). */
const booted = page => expect(page.locator('select[data-lang-switch]').first()).toBeAttached();
const missingKeys = page => page.evaluate(() => window.Flicky.i18n.missing());

test.describe('Journey 6: language', () => {
  test('index.html?lang=ar is right-to-left', async ({ page }) => {
    await freshStart(page, '/index.html?lang=ar');
    await booted(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  });

  test('index.html?lang=ar has no missing translation keys', async ({ page }) => {
    // Regression guard: js/home.js once built the carousel-dot labels (L('Round {n}')) before the Arabic dictionary loaded.
    await freshStart(page, '/index.html?lang=ar');
    await booted(page);
    await page.waitForLoadState('networkidle');
    // play the sample round to the end, so its later lines are translated too
    const opts = page.locator('#play-opts');
    await opts.getByRole('button', { name: 'لا' }).click();
    await opts.locator('button[data-v="mid"]').click();
    await opts.locator('button[data-v="strong"]').click();
    await expect(page.locator('#play-step')).toHaveText('فزت في المواجهة!');
    await expect(page.locator('#play-lad .is-me .lad__n')).toHaveText('3');
    expect(await missingKeys(page)).toEqual([]);
  });

  test('the switcher offers English, Arabic and French only (Indonesian is retired); ?lang=id falls back', async ({ page }) => {
    await freshStart(page, '/index.html?lang=id');
    await booted(page);
    const values = await page.locator('select[data-lang-switch]').first().locator('option').evaluateAll(os => os.map(o => o.value));
    expect(values).toEqual(['en', 'ar', 'fr']);
    expect(await page.locator('html').getAttribute('lang')).not.toBe('id');
  });

  test('index.html?lang=fr has no missing keys, and the sample round plays in French', async ({ page }) => {
    await freshStart(page, '/index.html?lang=fr');
    await booted(page);
    await page.waitForLoadState('networkidle');
    const opts = page.locator('#play-opts');
    await opts.getByRole('button', { name: 'Non' }).click();
    await opts.locator('button[data-v="mid"]').click();
    await opts.locator('button[data-v="strong"]').click();
    await expect(page.locator('#play-step')).toHaveText(/Face-à-face|Tu as gagné/);
    await expect(page.locator('#play-say')).toContainText('étincelles');
    expect(await missingKeys(page)).toEqual([]);
  });

  test('onboarding/?lang=ar is right-to-left with no missing keys; switching to Français reloads in French', async ({ page }) => {
    await freshStart(page, '/onboarding/?lang=ar');
    await booted(page);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ساعد طفلك على التفكير بنفسه');
    expect(await missingKeys(page)).toEqual([]);

    const sw = page.locator('select[data-lang-switch]:visible').first();
    await expect(sw).toHaveValue('ar');
    await Promise.all([page.waitForEvent('load'), sw.selectOption({ label: 'Français' })]);
    await booted(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    expect(new URL(page.url()).searchParams.has('lang')).toBe(false);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aidez votre enfant à penser par lui-même');
    await expect(page.getByRole('button', { name: 'Continuer' })).toBeVisible();
    expect(await missingKeys(page)).toEqual([]);
  });
});
