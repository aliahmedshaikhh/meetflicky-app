/* Final-review fixes for the children's screens: the shared kids module (worlds, age bands, the family's time zone,
   modal dialogs), the trial that covers the first session, kid-word fallacy hints, re-applying after a "not this time",
   and the onboarding that adds no XP from the browser and asks no religion question. */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

const root = resolve(import.meta.dirname, '../..');
const src = f => readFileSync(resolve(root, f), 'utf8');
let w, F, M;
beforeEach(() => { w = load(['mock/student.js', 'mock/account.js', 'mock/onboarding.js', 'student/kids-shared.js'], { url: 'http://localhost/student/' }); F = w.Flicky; M = F.mock; M.reset(); F.config = M.CONFIG; });

describe('shared kids module', () => {
  it('has one WORLDS table, used by both the student app and onboarding', () => {
    expect(Object.keys(F.kids.WORLDS)).toEqual(['creatures', 'detective', 'club', 'show', 'trial']);
    for (const wd of Object.values(F.kids.WORLDS)) expect(wd).toMatchObject({ em: expect.any(String), n: expect.any(String), top: expect.any(String), first: expect.any(String) });
    expect(src('student/student.js')).not.toMatch(/const WORLDS = \{/);
    expect(src('onboarding/onboarding.js')).not.toMatch(/const WORLDS = \{/);
    F.kids.setWorld('club');
    expect(w.document.documentElement.dataset.world).toBe('club');
    expect(w.document.documentElement.style.getPropertyValue('--w-bg')).toBe('#0e1630');
    F.kids.setWorld('nope');
    expect(w.document.documentElement.dataset.world).toBe('creatures');
  });
  it('the junior programme age label comes from config, never hard-coded', () => {
    expect(F.kids.bandText(['14-16'])).toBe('For ages 14–16');
    expect(F.kids.bandText(['11-13', '14-16'])).toBe('For ages 11–13 and 14–16');
    expect(F.kids.bandText(['14-16'], { ageBands: [{ id: '14-16', min: 13, max: 17 }] })).toBe('For ages 13–17');
    expect(src('student/student.js')).not.toContain('For ages 14–16');
  });
  it('picks the family time zone from the first source that has one', () => {
    expect(F.kids.familyTz({ tz: null }, null, { tz: 'Asia/Dubai' }, { tz: 'Europe/Paris' })).toBe('Asia/Dubai');
    expect(F.kids.familyTz('Europe/London')).toBe('Europe/London');
    expect(F.kids.familyTz({}, undefined)).toBeUndefined();
  });
});

describe('modal dialogs (focus trap, inert page, focus return)', () => {
  const page = () => {
    const d = w.document;
    d.body.innerHTML = '<main id="m"><button id="opener">open</button></main><div class="toast" role="status" aria-live="polite"></div><div class="faceoff" id="faceoff" tabindex="-1"><button id="d1">a</button><button id="d2">b</button></div><div class="sheet" inert><button id="s1">one</button><textarea id="s2"></textarea><button id="s3">three</button></div>';
    for (const el of d.querySelectorAll('button,textarea,.faceoff')) { el.getClientRects = () => [1]; Object.defineProperty(el, 'offsetWidth', { value: 10 }); }
    return d;
  };
  const tab = (d, shift = false) => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
  it('makes the page behind inert (but not live regions), keeps Tab inside, and gives focus back on close', () => {
    const d = page(), sheet = d.querySelector('.sheet');
    d.getElementById('opener').focus();
    F.kids.modal.open(sheet, { focus: false });
    expect(sheet.hasAttribute('inert')).toBe(false);
    expect(d.getElementById('m').hasAttribute('inert')).toBe(true);
    expect(d.querySelector('.toast').hasAttribute('inert')).toBe(false);
    d.getElementById('s3').focus(); tab(d);
    expect(d.activeElement.id).toBe('s1');
    tab(d, true);
    expect(d.activeElement.id).toBe('s3');
    F.kids.modal.close(sheet);
    expect(sheet.hasAttribute('inert')).toBe(true);
    expect(d.getElementById('m').hasAttribute('inert')).toBe(false);
    expect(d.activeElement.id).toBe('opener');
  });
  it('stacks: a sheet over the faceoff traps focus in the sheet, then closing goes back to the faceoff', () => {
    const d = page(), sheet = d.querySelector('.sheet'), faceoff = d.getElementById('faceoff');
    F.kids.modal.open(faceoff, { focus: false }); d.getElementById('d2').focus();
    F.kids.modal.open(sheet, { focus: false });
    expect(faceoff.hasAttribute('inert')).toBe(true);
    F.kids.modal.close(sheet);
    expect(faceoff.hasAttribute('inert')).toBe(false);
    expect(d.activeElement.id).toBe('d2');
    expect(d.getElementById('m').hasAttribute('inert')).toBe(true);
    F.kids.modal.close(faceoff);
    expect(d.getElementById('m').hasAttribute('inert')).toBe(false);
  });
  it('closed sheets start inert in every children’s page', () => {
    for (const f of ['student/index.html', 'onboarding/index.html', 'ladder/index.html']) expect(src(f)).toMatch(/<div class="sheet"[^>]*\binert\b/);
  });
});

describe('the free trial covers the first live session (DECISION 1)', () => {
  it('ends hoursAfterFirstSession after the first real session; unknown until a squad is booked', () => {
    const t = Date.now(), first = M.slots(M.db().squads.orion, 1, t)[0].at;
    expect(M.trialEndFor(['orion'], 'squadlive', t)).toBe(first + M.CONFIG.plans.squadlive.minutes * 6e4 + (M.CONFIG.trial.hoursAfterFirstSession ?? 24) * 36e5);
    expect(M.trialEndFor([null], 'squadlive', t)).toBeNull();
    M.CONFIG.trial.coversFirstSession = false;
    expect(M.trialEndFor(['orion'], 'squadlive', t)).toBe(t + M.CONFIG.trial.days * 864e5);
  });
});

describe('fallacy cards in kid words', () => {
  it('a locked card hints with a plain line, not the grown-up name', async () => {
    await F.api.auth.mockAs('c_maya');
    const cards = await F.api.fallacies.collection();
    const band = cards.find(c => c.id === 'bandwagon');
    expect(band.have).toBe(false);
    expect(band.hint).toBe(M.CONFIG.fallacies.find(f => f.id === 'bandwagon').example);
    expect(band.hint).not.toBe('Bandwagon');
  });
});

describe('junior facilitators: after "not this time"', () => {
  it('a declined teen can apply again', async () => {
    const TEEN = 'c_m19';
    await F.api.auth.mockAs(TEEN);
    const a = await F.api.juniors.apply({ why: 'I like helping younger kids find good reasons', strengths: ['listening'], agree: true });
    M.db().juniorApplications.find(x => x.id === a.id).status = 'declined'; M.save();
    const b = await F.api.juniors.apply({ why: 'I have practised a lot and would love to help again', strengths: ['patience'], agree: true });
    expect(b.id).not.toBe(a.id);
    expect(b.status).toBe('pending_parent');
    expect((await F.api.juniors.list()).map(x => x.status)).toEqual(['pending_parent', 'declined']);
  });
});

describe('Tell a grown-up from the student app', () => {
  it('uses unguessable refs and is rate-limited per child per hour', async () => {
    await F.api.auth.mockAs('c_maya');
    M.CONFIG.limits.childReportsPerHour = 2;
    const a = await F.api.safety.childReport({ category: 'upset' });
    expect(a.ref).toMatch(/^FL-S-[A-Z0-9]{8}$/);
    await F.api.safety.childReport({ category: 'other' });
    expect(await F.api.safety.childReport({ category: 'other' }).then(() => 'ok', e => e.code)).toBe('rate_limited');
  });
});

describe('source rules for the kids’ apps', () => {
  it('the kid’s welcome never sends XP, and onboarding asks no religion question', () => {
    const s = src('onboarding/onboarding.js');
    expect(s).not.toMatch(/children\.update\([^)]*xp/);
    expect(s).not.toMatch(/religio/i);
    expect(src('mock/onboarding.js')).not.toMatch(/religio/i);
  });
  it('kids’ apps use the Ladder words: steps, Sparks, Season; never rows, seats or journey', () => {
    const bad = /\bL\('[^']*(?<!in a )\b(rows?|seats?|seating|desks?|chairs?|journey|tribe|referee|faceoffs?|Fair Play)\b[^']*'/i;
    for (const f of ['student/student.js', 'ladder/ladder.js', 'onboarding/onboarding.js']) expect(src(f).match(new RegExp(bad, 'g')) || []).toEqual([]); /* “in a row” is fine */
  });
  it('no calls to removed functions', () => {
    for (const f of ['student/student.js', 'ladder/ladder.js', 'onboarding/onboarding.js']) expect(src(f)).not.toMatch(/sessions\.(saveResult|claimResult)\(|family\.create\(|children\.(add|remove)\(/);
  });
  it('invite and gift codes are taken out of the address bar after use', () => {
    expect(src('onboarding/onboarding.js')).toMatch(/for \(const k of \['join', 'ref', 'gift'\]\)[\s\S]*history\.replaceState/);
  });
  it('ladder: the mic check stops any old stream first, has an in-flight flag and stops on pagehide', () => {
    const s = src('ladder/ladder.js');
    expect(s).toMatch(/async function micCheck\(btn\) \{\s*if \(local\.micBusy\) return;[\s\S]*stopMic\(\);/);
    expect(s).toContain("addEventListener('pagehide', () => stopMic())");
    expect(s).toContain('join(id).catch(fail)');
  });
  it('ladder: Flick takes over when the facilitator doesn’t come (noShow line and event)', () => {
    const s = src('ladder/ladder.js');
    expect(s).toContain("f.kind === 'noShow'");
    expect(s).toContain("case 'noShow':");
    expect(s).not.toContain('rightFlaw');
  });
});
