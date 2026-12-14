// Journey 5: a facilitator's safety report reaches the safeguarding lead; no staff role ever sees a religion field (we don't keep one).
import { test, expect } from '@playwright/test';

async function freshStart(page, path = '/onboarding/') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(path);
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.reload();
}
const signInAs = async (page, who) => page.evaluate(w => window.Flicky.api.auth.mockAs(w), who);

test('Journey 5: facilitator safety report reaches safeguarding with an FL-S- reference', async ({ page }) => {
  await freshStart(page);
  await signInAs(page, 'facilitator');
  await page.goto('/facilitator/#safety');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { name: 'Report a safety concern' })).toBeVisible();

  // 1. Who
  await expect(main.getByRole('heading', { name: 'Which child or children?' })).toBeVisible();
  const next = main.getByRole('button', { name: 'Next' });
  await expect(next).toBeDisabled();
  await main.getByRole('button', { name: 'Kavya' }).click();
  await next.click();
  // 2. What happened
  await expect(main.getByRole('heading', { name: 'What happened?' })).toBeVisible();
  await main.getByRole('button', { name: /Unkind words or bullying/ }).click();
  await next.click();
  // 3. What was said
  await expect(main.getByRole('heading', { name: 'What was said?' })).toBeVisible();
  await main.locator('textarea[data-in="said"]').fill('One child called another child’s reason stupid twice.');
  await next.click();
  // 4. What you did
  await expect(main.getByRole('heading', { name: 'What did you do?' })).toBeVisible();
  await main.getByRole('checkbox', { name: 'Spoke to the child privately' }).check();
  await main.getByRole('button', { name: 'Send report' }).click();

  await expect(main.getByRole('heading', { name: 'Thank you. Your report is in.' })).toBeVisible();
  const ref = (await main.getByText(/Reference FL-S-[A-Z0-9]+/).innerText()).match(/FL-S-[A-Z0-9]+/)[0];
  const stored = await page.evaluate(r => window.Flicky.mock.db().safety.find(x => x.ref === r), ref);
  expect(stored).toMatchObject({ source: 'facilitator', status: 'open', category: 'unkind', by: 'u_grace' });

  // The safeguarding lead sees it on the portal Safety page.
  await signInAs(page, 'safeguarding');
  await page.goto('/portal/#safety');
  await expect(page.getByRole('heading', { name: 'Safety', exact: true })).toBeVisible();
  const row = page.locator('tr', { hasText: ref });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Kavya');
  await expect(row).toContainText('Orion');
  await expect(row).toContainText('Open');
});

/* Opens Kavya's student drawer, then her guardian's drawer, from the portal Students page. */
async function openKavyaDrawers(page) {
  await page.goto('/portal/#students');
  await expect(page.getByRole('heading', { name: /^(Students|Kids)$/ })).toBeVisible();
  await page.locator('main').getByRole('searchbox', { name: 'Search' }).fill('Kavya');
  await page.locator('tr[data-student]', { hasText: 'Kavya' }).click();
  const drawer = page.locator('.drawer');
  await expect(drawer.getByRole('heading', { name: 'Kavya' })).toBeVisible();
  const studentHtml = await drawer.innerHTML();
  await drawer.locator('[data-guardian]').first().click();
  await expect(drawer.getByText('Children', { exact: true })).toBeVisible();
  return { studentHtml, guardianHtml: await drawer.innerHTML(), drawer };
}

test('Journey 5: no religion field exists: not in the data, not in any staff drawer', async ({ page }) => {
  await freshStart(page);
  for (const role of ['safeguarding', 'support']) {
    await signInAs(page, role);
    if (role !== 'safeguarding') { await page.goto('/portal/'); await page.reload(); }
    const { studentHtml, guardianHtml, drawer } = await openKavyaDrawers(page);
    const families = await page.evaluate(() => Object.values(window.Flicky.mock.db().families || {}));
    expect(families.length).toBeGreaterThan(0);
    for (const f of families) expect(f).not.toHaveProperty('religion');
    expect(await page.evaluate(() => 'religions' in (window.Flicky.mock.CONFIG || {}))).toBe(false);
    await expect(drawer.locator('#relform, select[name="religion"]')).toHaveCount(0);
    for (const html of [studentHtml, guardianHtml]) {
      expect(html).not.toMatch(/religion|hinduism|islam|christian/i);
      expect(html).not.toContain('Private details');
    }
  }
});
