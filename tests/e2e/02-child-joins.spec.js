// Journey 2: a child signs in with the family code and sees their own name; squad-mates appear by first name and avatar only.
import { test, expect } from '@playwright/test';

async function freshStart(page, path = '/onboarding/') {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(path);
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.reload();
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const STUDENT_PAGES = ['home', 'progress', 'practice', 'squad', 'badges', 'me'];

async function childJoins(page, { checkScroll = false } = {}) {
  await freshStart(page, '/onboarding/#signin-kid');
  await expect(page.getByRole('heading', { name: 'Hi! Type your family code' })).toBeVisible();
  const digits = page.getByRole('group', { name: 'Family code, 6 digits' }).getByRole('textbox');
  await expect(digits).toHaveCount(6);
  if (checkScroll) expect(await noSideScroll(page)).toBe(true);

  // A wrong code says how many tries are left.
  await digits.first().click();
  await page.keyboard.type('111111');
  await expect(page.locator('#err')).toContainText('that’s not quite it');
  await expect(page.locator('#err')).toContainText('4 tries left');

  // The right code (the demo family) leads to "Who's playing?".
  await expect(digits.first()).toHaveValue('');
  await expect(digits.first()).toBeFocused();
  await page.keyboard.type('246810');
  await expect(page.getByRole('heading', { name: 'Who’s playing?' })).toBeVisible();
  if (checkScroll) expect(await noSideScroll(page)).toBe(true);
  await page.getByRole('button', { name: /Maya/ }).click();

  // The student home greets the child by her own name.
  await page.waitForURL(/\/student\//);
  await expect(page.getByText('Hi Maya! 👋')).toBeVisible();
  if (checkScroll) expect(await noSideScroll(page), 'student home has no horizontal scroll').toBe(true);

  // Squad page: mates by first name (decided 11 Dec 2026). Never a surname: the parents' surnames appear nowhere.
  const others = await page.evaluate(() => {
    const db = window.Flicky.mock.db(), me = db.children.c_maya;
    return {
      mates: Object.values(db.children).filter(c => c.squadId === me.squadId && c.familyId !== me.familyId).map(c => ({ name: c.firstName })),
      names: Object.values(db.users).filter(u => u.lastName).map(u => u.lastName),
    };
  });
  expect(others.mates.length).toBeGreaterThan(0);
  expect(others.names).toContain('Chen');

  await page.getByRole('navigation').getByRole('link', { name: 'Squad' }).first().click();
  await expect(page).toHaveURL(/#squad$/);
  for (const m of others.mates) await expect(page.locator('main, body').first()).toContainText(m.name);

  const nameRe = new RegExp(`\\b(${others.names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'u');
  for (const p of STUDENT_PAGES) {
    await page.evaluate(h => { location.hash = h; }, `#${p}`);
    await page.waitForTimeout(300);
    const text = await page.locator('body').innerText();
    const html = await page.content();
    expect(text, `#${p} shows no surname`).not.toMatch(nameRe);
    expect(html, `#${p} DOM holds no surname`).not.toMatch(nameRe);
  }
  // Nothing the student app stored in the browser (apart from the mock database itself) holds a surname.
  const stored = await page.evaluate(() => Object.keys(localStorage).filter(k => k !== 'flicky-mock-db').map(k => localStorage.getItem(k)).concat(Object.keys(sessionStorage).map(k => sessionStorage.getItem(k))).join('\n'));
  expect(stored).not.toMatch(nameRe);
}

test.describe('Journey 2: child joins', () => {
  test('wrong code shows tries left; right code → who’s playing → student home with own name; mates by first name only', async ({ page }) => {
    await childJoins(page);
  });

  test.describe('390px mobile', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('child sign-in works with no horizontal scroll', async ({ page }) => {
      await childJoins(page, { checkScroll: true });
    });
  });
});
