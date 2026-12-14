// Journey 6 (portal): every portal page and every tab, for each staff role, in English and Arabic at 1280px.
// Fails on any page error, on a page or tab that renders the error state ("Something went wrong" / Try again),
// and on any missing translation. This is the check that would have caught Facilitators > Junior helpers crashing.
import { test, expect } from '@playwright/test';

const ROLES = ['owner', 'safeguarding', 'support', 'finance', 'programme', 'school'];
const LANGS = ['en', 'ar'];

/* Waits until the portal has rendered page `p` (render() sets the title last). */
const rendered = (page, p) => page.waitForFunction(p => {
  const P = window.FlickyPortal, F = window.Flicky;
  return P?.state.page === p && document.title === F.L('{page} · Flicky Admin', { page: P.PAGE(p) }) && document.querySelector('#view .top');
}, p);

/* The error state render() shows when a page throws, in the page's language. */
async function errorState(page) {
  return page.evaluate(() => {
    const v = document.querySelector('#view'), generic = window.Flicky.errorText(new Error('x'));
    return v.querySelector('[data-act="retry"]') ? 'retry button' : v.innerText.includes(generic) ? generic : v.innerText.includes('Something went wrong') ? 'Something went wrong' : '';
  });
}

for (const lang of LANGS) for (const role of ROLES) {
  test(`portal · ${role} · ${lang}: every page and tab renders`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const problems = [];
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(`/portal/?lang=${lang}`);
    await page.evaluate(() => window.Flicky.mock.reset());
    await page.evaluate(r => window.Flicky.api.auth.mockAs(r), role);
    await page.goto(`/portal/?lang=${lang}`);
    await expect(page.locator('#view .top')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');

    const pages = await page.evaluate(() => window.FlickyPortal.me.pages.filter(p => window.FlickyPortal.PAGES[p]));
    expect(pages.length).toBeGreaterThan(0);
    for (const p of pages) {
      await page.evaluate(p => { location.hash = p; }, p);
      await rendered(page, p);
      const bad = await errorState(page);
      if (bad) problems.push(`${p}: ${bad}`);
      const tabs = await page.locator('#view [data-act="tab"]').evaluateAll(els => els.map(b => b.dataset.val));
      for (const val of tabs) {
        await page.locator(`#view [data-act="tab"][data-val="${val}"]`).click();
        await page.waitForSelector(`#view [data-act="tab"][data-val="${val}"][aria-selected="true"], #view [data-act="retry"]`);
        await page.waitForTimeout(150);
        const badTab = await errorState(page);
        if (badTab) problems.push(`${p} › ${val}: ${badTab}`);
      }
    }
    if (lang !== 'en') expect(await page.evaluate(() => window.Flicky.i18n.missing())).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('portal sign-in: email link, then the two-step code with the challenge', async ({ page }) => {
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/portal/');
  await page.evaluate(() => window.Flicky.mock.reset());
  const email = await page.evaluate(() => Object.values(window.Flicky.mock.db().users).find(u => u.role === 'admin' && u.twoFactor).email);
  await page.reload();
  await page.locator('#si-email input[name="email"]').fill(email);
  await page.locator('#si-email button[type="submit"]').click();
  await page.locator('[data-act="siOpenLink"]').click();
  await page.locator('#si-code input[name="code"]').fill('123456');
  await Promise.all([page.waitForEvent('load'), page.locator('#si-code button[type="submit"]').click()]);
  await expect(page.locator('#view .top')).toBeVisible();
  expect(problems).toEqual([]);
});

test('portal · spec §9: content, reports, plans, a new squad, and no religion anywhere', async ({ page }) => {
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/portal/');
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.evaluate(() => window.Flicky.api.auth.mockAs('owner'));
  await page.goto('/portal/?lang=en#questions');
  await expect(page.locator('#view h1')).toHaveText('Content');
  // Question bank filters: language
  await page.locator('select[data-key="qLang"]').selectOption('ar');
  await expect(page.locator('#view tbody tr')).toHaveCount(2);
  await page.locator('#view [data-act="tab"][data-val="catch"]').click();
  await expect(page.getByRole('columnheader', { name: 'Hidden flaw' })).toBeVisible();
  await page.locator('#view [data-act="tab"][data-val="rubric"]').click();
  await expect(page.getByRole('columnheader', { name: 'Rubric item' })).toBeVisible();
  await page.goto('/portal/#analytics');
  await expect(page.locator('#view h1')).toHaveText('Reports');
  await expect(page.locator('#view .stat').filter({ hasText: 'Average Character gain' })).toBeVisible();
  await page.goto('/portal/#billing');
  await page.locator('#view [data-act="tab"][data-val="plans"]').click();
  const price = await page.evaluate(() => window.Flicky.price('squadlive'));
  await expect(page.locator('#view table')).toContainText(price);
  // a new squad, from the Squads page
  await page.goto('/portal/#squads');
  await page.locator('[data-act="newSquad"]').click();
  await page.locator('#squadform input[name="name"]').fill('Comet');
  await page.locator('#squadform button[type="submit"]').click();
  await expect(page.locator('.squads')).toContainText('Comet');
  // no religion field, filter or label anywhere a staff member can open
  await page.goto('/portal/#guardians');
  await page.locator('tr[data-guardian]').first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  expect(await page.content()).not.toMatch(/religion|hinduism|judaism/i);
  expect(problems).toEqual([]);
});
