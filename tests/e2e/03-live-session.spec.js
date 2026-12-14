// Journey 3: a live session. Grace runs it from the facilitator console; Maya, Aiko (c_m2) and Hugo (c_m3) play
// in their own tabs: five rounds, a Face-off, and the Ladder moving by steps. One browser context, so all pages share the room (the prototype's BroadcastChannel).
import { test, expect } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });
test.setTimeout(150_000);

/* Other children show by first name and avatar only (decided 11 Dec 2026): never a surname or a retired made-up name. */
const NEVER = /Chen|Lilac Panda|Coral Fox|Mint Owl/;

test('Journey 3: a facilitator and three children play a live session to the end', async ({ context }) => {
  const errors = [];
  const open = async (url) => {
    const p = await context.newPage();
    p.on('pageerror', e => errors.push(String(e)));
    await p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    if (url) await p.goto(url);
    return p;
  };

  // Grace: demo sign-in, a demo session starting in a minute, open the room.
  const f = await open('/facilitator/#signin');
  await f.evaluate(() => window.Flicky.mock.reset());
  await f.goto('/facilitator/#signin');
  await f.click('[data-act="si-demo"]');
  await f.evaluate(() => window.Flicky.mock.liveBots(false));
  await f.click('[data-act="demo"]');
  await f.click('.next [data-act="open"]:not([disabled])');
  await expect(f.locator('.console [data-act="startSession"]:not([disabled])')).toBeVisible();

  // Three children join from their own tabs (each tab keeps its own sign-in).
  const kid = async (who) => {
    const p = await open('/onboarding/');
    await p.evaluate(w => window.Flicky.api.auth.mockAs(w), who);
    await p.goto('/ladder/?session=orion_demo&from=student');
    await p.locator('.picker .pk-go').click(); /* the room and icon picker comes first (12 Dec 2026) */
    await expect(p.locator('#lobby:not([hidden])')).toBeVisible();
    return p;
  };
  const maya = await kid('c_maya'), aiko = await kid('c_m2'), hugo = await kid('c_m3');
  await expect(maya.locator('#lobby')).toContainText('Aiko');
  await expect(maya.locator('#lobby')).not.toContainText(NEVER);

  // Round 1: Take a stand. The question is pinned in the scene; every child stands on the Ladder as a tile, top 3 glowing,
  // your own card says "You". The header shows only the round, the timer, 🚩 and ⋯.
  await f.click('[data-act="startSession"]');
  await expect(maya.locator('#qcard .qq')).not.toBeEmpty();
  await expect(maya.locator('#stage .kid')).toHaveCount(Object.keys(await maya.evaluate(() => window.__flickyRoom.state.players)).length);
  await expect(maya.locator('#stage .kid svg.tile').first()).toBeVisible(); /* the Clubhouse draws each child as a tile with their icon */
  await expect(maya.locator('#stage .kid.t3')).toHaveCount(3);
  await expect(maya.locator('#stage .kid.me .nm')).toHaveText('You');
  await expect(maya.locator('#rpill')).toContainText('Take a stand');
  await expect(maya.locator('#dock')).not.toContainText(await maya.locator('#qcard .qq').innerText()); /* the question isn't repeated */
  await expect(maya.locator('.g-top .steps, .g-top .power, .qbar')).toHaveCount(0);
  // Room look: Maya's choice changes only her own screen, and is remembered for her.
  const aikoWorld = await aiko.evaluate(() => document.documentElement.dataset.world);
  await maya.click('[data-act="more"]');
  await expect(maya.locator('#more-menu [role="menuitem"]')).toHaveCount(3);
  await maya.click('#more-menu [data-act="look"]');
  await maya.click('.sheet [data-act="look-pick"][data-v="space"]');
  await maya.click('.sheet [data-close]');
  await expect(maya.locator('#stage')).toHaveAttribute('data-look', 'space');
  expect(await aiko.evaluate(() => document.documentElement.dataset.world)).toBe(aikoWorld);
  expect(await maya.evaluate(() => localStorage.getItem('flicky-room-look-c_maya'))).toBe('space');
  await maya.locator('#dock [data-act="side"][data-v="yes"]').click();
  await aiko.locator('#dock [data-act="side"][data-v="no"]').click();
  await hugo.locator('#dock [data-act="side"][data-v="no"]').click();
  await expect(maya.locator('.kid[data-id="c_m2"] .side')).toContainText('👎');

  // Round 2: Give your reason. A reason with a real example earns 3 Sparks (config.scoring), the console shows its points,
  // and Hugo sees the chat by first name. Maya and Aiko both reach config.scoring.faceoffAt on opposite sides: a Face-off is queued.
  await f.click('[data-act="nextRound"]:not([disabled])');
  await maya.locator('#dock .starters [data-starter]').first().click(); /* a sentence starter goes into the box */
  await expect(maya.locator('#dock #ans')).toHaveValue(/…/);
  await maya.locator('#dock #ans').fill('Yes because kids need time to rest, for example my brother was so tired last week');
  await maya.locator('#dock [data-send]').click();
  await expect(f.locator('.fd-r', { hasText: 'Maya' }).locator('.pts')).toBeVisible();
  await expect(hugo.locator('#talk')).toContainText('my brother was so tired');
  await expect(hugo.locator('#talk')).not.toContainText(NEVER);
  await aiko.locator('#dock #ans').fill('No because homework helps you practise, for example I got better at times tables last term');
  await aiko.locator('#dock [data-send]').click();
  await expect.poll(() => hugo.evaluate(() => (window.__flickyRoom.state.faceoffQueue || []).length)).toBe(1);

  // Round 3: Face-off. Maya (lower on the Ladder) challenges Aiko; both give their best reason; Hugo votes.
  const before = await hugo.evaluate(() => { const p = window.__flickyRoom.state.players; return { maya: p.c_maya.step, aiko: p.c_m2.step }; });
  expect(before.maya).toBeGreaterThan(before.aiko);
  await f.click('[data-act="nextRound"]:not([disabled])');
  await maya.locator('#faceoff:not([hidden]) #ans').fill('Because rest helps you learn, for example I remembered more after a break');
  await maya.locator('#faceoff [data-send]').click();
  await aiko.locator('#faceoff:not([hidden]) #ans').fill('No, because homework helps you practise');
  await aiko.locator('#faceoff [data-send]').click();
  await hugo.locator('#faceoff .bv[data-pick="challenger"]').click();
  await expect(maya.locator('#faceoff .dres')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hugo.evaluate(() => window.__flickyRoom.state.players.c_maya.step), { timeout: 10_000 }).toBeLessThan(before.maya);

  // Rounds 4 (Catch Flick) and 5 (Rethink): Hugo changes his mind for a good reason.
  await f.click('[data-act="nextRound"]:not([disabled])');
  await f.click('[data-act="nextRound"]:not([disabled])');
  await expect.poll(() => hugo.evaluate(() => window.__flickyRoom.state.round)).toBe(4);
  await hugo.locator('#dock [data-act="again"][data-v="yes"]').click();
  await hugo.locator('#dock #ans').fill('I changed my mind because rest helps you learn better');
  await hugo.locator('#dock [data-send]').click();
  await expect.poll(() => hugo.evaluate(() => window.__flickyRoom.state.players.c_m3.changedMind)).toBe(true);
  await f.click('.dock [data-act="end"]');
  await f.click('.modal [data-act="end-yes"]');
  await f.waitForURL(/#recap\//);
  await expect(f.locator('.rc-list')).toBeVisible();

  // Everyone sees the end; Maya's recap reads the live result and shows squad-mates by first name only.
  for (const p of [maya, aiko, hugo]) await expect(p.locator('#reveal:not([hidden]) .rv2')).toBeVisible({ timeout: 15_000 });
  await maya.locator('#reveal a[href="../student/#recap"]').click();
  await expect(maya.locator('.recap h1')).toBeVisible();
  await expect(maya.locator('.recap')).not.toContainText(NEVER);
  const res = await maya.evaluate(() => window.Flicky.mock.db().sessionResults.c_maya);
  expect(res).toMatchObject({ live: true, example: true });
  expect(res.stepTo).toBeLessThan(res.stepFrom);
  expect(res.ladder.map(x => x.step)).toEqual(res.ladder.map((_, i) => i + 1)); /* one step each, top first */
  const att = await f.evaluate(() => window.Flicky.mock.db().attendance.orion_demo);
  expect(att.c_maya.attended && att.c_m2.attended && att.c_m3.attended).toBe(true);

  for (const p of [f, maya, aiko, hugo]) expect(await p.evaluate(() => window.Flicky.i18n.missing())).toEqual([]);
  expect(errors).toEqual([]);
});

test('Playground and practice: raise hand, Flick calls you, the spotlight', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/onboarding/');
  await page.evaluate(() => window.Flicky.mock.reset());
  await page.evaluate(() => window.Flicky.api.auth.mockAs('c_maya'));
  await page.goto('/ladder/?practice=1');
  await page.locator('.picker .pk-go').click();
  await page.locator('#dock [data-act="side"][data-v="yes"]').click();
  await page.locator('#dock-tools [data-act="hand"]').click();
  await expect(page.locator('#dock .spotcard')).toContainText('Your turn, Maya!', { timeout: 10_000 });
  await expect(page.locator('#stage .kid.me')).toHaveClass(/called/);
  await expect(page.locator('#talk')).toContainText('it’s your turn');
  await page.locator('#dock #ans').fill('I think homework should stay, because practising helps you remember');
  await page.locator('#dock [data-send]').click();
  await expect(page.locator('#talk .line.me.spot')).toBeVisible();
  await expect(page.locator('#dock-tools [data-act="hand"]')).toBeVisible();
  expect(await page.evaluate(() => window.Flicky.i18n.missing())).toEqual([]);
  expect(errors).toEqual([]);
});

test('Phone layouts: the chat peek bar and drawer, the ⋯ menu, and no overlaps with a big squad', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto('/onboarding/');
  await page.evaluate(async () => {
    const F = window.Flicky; F.mock.reset(); await F.api.auth.mockAs('c_maya');
    /* a big squad: 12 children on the Ladder (Playground allows up to 12) */
    const db = F.mock.db(), base = db.children.c_m1;
    ['Zara', 'Noah', 'Ada', 'Omar', 'Lina', 'Sami'].forEach((n, i) => { const id = `c_big${i}`; db.children[id] = { ...JSON.parse(JSON.stringify(base)), id, firstName: n, squadId: 'orion' }; });
    F.mock.save();
  });
  await page.goto('/ladder/?practice=1');
  await page.locator('.picker .pk-go').click();
  await expect(page.locator('#stage .kid')).toHaveCount(12);
  const overlaps = async () => page.evaluate(() => { const r = [...document.querySelectorAll('#stage .kid')].map(k => k.getBoundingClientRect()); let n = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], b = r[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) n++; } return n; });
  expect(await overlaps()).toBe(0);
  // the chat is a peek bar that opens a drawer; the answer box stays usable below it
  await expect(page.locator('#chat')).toBeHidden();
  await page.click('#peek');
  await expect(page.locator('#chat')).toBeVisible();
  await expect(page.locator('#talk')).toContainText('practice round');
  await expect(page.locator('#dock #ans')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#chat')).toBeHidden();
  // ⋯ menu: My Character points
  await page.click('[data-act="more"]');
  await page.click('#more-menu [data-act="chars"]');
  await expect(page.locator('.sheet .charlist li')).toHaveCount(4);
  await page.click('.sheet [data-close]');
  // held sideways: chat and the dock side by side with the scene, still no overlaps
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#chat')).toBeVisible();
  await expect(page.locator('#peek')).toBeHidden();
  await page.waitForTimeout(400);
  expect(await overlaps()).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);
  expect(await overlaps()).toBe(0);
  expect(await page.evaluate(() => window.Flicky.i18n.missing())).toEqual([]);
  expect(errors).toEqual([]);
  await ctx.close();
});
