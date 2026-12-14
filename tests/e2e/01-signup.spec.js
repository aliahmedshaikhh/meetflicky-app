// Journey 1: a parent signs up a child aged 8–10, through every onboarding step (spec §7).
import { test, expect } from '@playwright/test';

/* Every test starts clean: open a page, put the made-up data back, reload. Web fonts are blocked to keep runs fast. */
async function freshStart(page, path = '/onboarding/') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(path);
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.reload();
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function signUp(page, { checkScroll = false } = {}) {
  await freshStart(page, '/onboarding/');
  const step = page.locator('#step');
  const atStep = async name => {
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    if (checkScroll) expect(await noSideScroll(page), `no horizontal scroll on “${name}”`).toBe(true);
  };

  // 1. Welcome: the grown-up
  await atStep('Help your child think for themselves');
  await step.getByLabel('Your first name').fill('Rana');
  await step.getByLabel('Email').fill('rana.test@example.com');
  await page.getByRole('button', { name: 'Continue' }).click();

  // 2. Safety and consent, with the age check: refused without both ticks
  await atStep('How we keep your child safe');
  await page.getByRole('button', { name: 'Agree and continue' }).click();
  await expect(page.locator('#err')).not.toBeEmpty();
  await page.getByRole('checkbox', { name: /I’m the parent or guardian/ }).check();
  await page.getByRole('button', { name: 'Agree and continue' }).click();
  await expect(page.locator('#err')).toHaveText('Please confirm you’re 18 or older.');
  await page.getByRole('checkbox', { name: /I’m 18 or older/ }).check();
  await page.getByRole('button', { name: 'Agree and continue' }).click();

  // 3. The child: first name, age group, language for sessions. No religion question.
  await atStep('Who’s joining?');
  await step.getByLabel('First name').fill('Zaid');
  await step.getByLabel('Age group').selectOption('8-10');
  await expect(step.getByLabel('Language for sessions')).toHaveValue('en');
  await expect(page.getByText(/religio/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();

  // 4. Plan and squad time
  await atStep('Pick a time');
  await page.getByRole('radio', { name: /Squad Live/ }).click();
  await expect(page.getByRole('radio', { name: /Squad Live/ })).toHaveAttribute('aria-checked', 'true');
  const slots = page.getByRole('radiogroup', { name: 'Session times for Zaid' });
  await slots.getByRole('radio', { name: /Orion/ }).click();
  await expect(slots.getByRole('radio', { name: /Orion/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Continue' }).click();

  // 5. Free trial: no card, covers the first session
  await atStep('Start your free trial');
  await page.getByRole('button', { name: 'Start free trial' }).click();

  // 6. Verify: the emailed code, then the parent check (mock card check on the stand-in provider page)
  await atStep('Check your email');
  const mailed = await page.evaluate(() => JSON.parse(sessionStorage.getItem('flicky-onb-draft') || localStorage.getItem('flicky-onb-draft')).mockCode);
  await step.getByLabel('6-digit code from the email').fill(String(mailed));
  await page.getByRole('button', { name: 'Confirm' }).click();
  await atStep('Last step: check you’re the parent');
  await page.getByRole('button', { name: 'Go to the card check' }).click();
  await expect(page.getByRole('note')).toContainText('Prototype');
  await page.getByRole('button', { name: 'Check my card (mock)' }).click();

  // 7. Done: the family code is shown
  await atStep('You’re all set, Rana!');
  const codeBox = page.locator('.code-big');
  await expect(codeBox).toBeVisible();
  const shownCode = (await codeBox.innerText()).replace(/\D/g, '');
  expect(shownCode).toMatch(/^\d{6}$/);

  const { fam, kids, policy } = await page.evaluate(() => {
    const db = window.Flicky.mock.db();
    const u = Object.values(db.users).find(x => x.email === 'rana.test@example.com');
    const fam = u && db.families[u.familyId];
    return { fam, kids: fam ? Object.values(db.children).filter(c => c.familyId === fam.id) : [], policy: window.Flicky.config.policy.version };
  });
  expect(fam, 'the family was created').toBeTruthy();
  expect(fam.status).toBe('trial');
  expect(fam.consent.version).toBe(policy);
  expect(fam.consent.method).toBe('card_check');
  expect(fam.code).toBe(shownCode);
  expect(fam).not.toHaveProperty('religion');
  expect(kids).toHaveLength(1);
  expect(kids[0]).toMatchObject({ firstName: 'Zaid', ageBand: '8-10', language: 'en', squadId: 'orion' });
  expect(kids[0]).not.toHaveProperty('religion');
  await expect(page.getByText(/Orion squad/).first()).toBeVisible();
  return shownCode;
}

test.describe('Journey 1: sign up', () => {
  test('parent signs up a child aged 8–10, consents, picks plan and squad time, gets a family code', async ({ page }) => {
    await signUp(page);
  });

  test.describe('390px mobile', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('sign-up works with no horizontal scroll', async ({ page }) => {
      await signUp(page, { checkScroll: true });
    });
  });
});
