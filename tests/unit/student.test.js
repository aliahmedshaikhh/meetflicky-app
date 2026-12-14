import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F;
beforeEach(() => { F = load(['mock/student.js'], { url: 'http://localhost/student/' }).Flicky; F.mock.reset(); });
const code = p => p.then(() => 'ok', e => e.code);

describe('practice', () => {
  it('needs a signed-in child', async () => {
    expect(await code(F.api.practice.modes())).toBe('signed_out');
    await F.api.auth.mockAs('parent');
    expect(await code(F.api.practice.puzzles('logic'))).toBe('forbidden');
  });
  it('puzzles never include the answer, hint or explanation', async () => {
    await F.api.auth.mockAs('c_maya');
    const r = await F.api.practice.puzzles('logic');
    expect(r.puzzles.length).toBeGreaterThan(0);
    for (const p of r.puzzles) expect(Object.keys(p).sort()).toEqual(['id', 'options', 'q']);
    expect(await code(F.api.practice.puzzles('nope'))).toBe('invalid');
  });
  it('awards XP from config: first try, retry, then nothing for a repeat', async () => {
    await F.api.auth.mockAs('c_maya');
    const xp = F.mock.CONFIG.xp;
    const before = F.mock.db().children.c_maya.practiced || 0;
    const first = await F.api.practice.answer('pz_logic_2', 0);
    expect(first).toMatchObject({ right: true, xp: xp.puzzleFirstTry, practiced: Math.min(xp.practiceGoal, before + 1) });
    const wrong = await F.api.practice.answer('pz_logic_1', 0);
    expect(wrong.right).toBe(false);
    expect(wrong.hint).toBeTruthy();
    const retry = await F.api.practice.answer('pz_logic_1', 1);
    expect(retry.xp).toBe(xp.puzzleRetry);
    expect(retry.xpTotal).toBe(first.xpTotal + xp.puzzleRetry);
    expect((await F.api.practice.answer('pz_logic_1', 1)).xp).toBe(0);
    expect(await code(F.api.practice.answer('pz_none', 0))).toBe('not_found');
    expect(await code(F.api.practice.answer('pz_logic_1', 9))).toBe('invalid');
  });
});

describe('stickers', () => {
  it('only go to squad-mates, never to yourself, and arrive with a first name only', async () => {
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.practice.sendSticker('c_m12', 'kind'))).toBe('forbidden');
    expect(await code(F.api.practice.sendSticker('c_maya', 'kind'))).toBe('forbidden');
    expect(await code(F.api.practice.sendSticker('c_m2', 'bogus'))).toBe('invalid');
    expect(await F.api.practice.sendSticker('c_m2', 'kind')).toEqual({ sent: true });
    expect((await F.api.practice.sendSticker('c_m2', 'kind')).again).toBe(true);
    const got = await F.api.practice.stickers();
    for (const s of got.received) { expect(Object.keys(s.from).sort()).toEqual(['colour', 'firstName', 'id', 'world']); expect(JSON.stringify(s)).not.toMatch(/nickname|familyId|"age"/); }
  });
});

describe('sessions', () => {
  it('the Ladder shows other children by first name only, one step each, and stays inside the squad', async () => {
    await F.api.auth.mockAs('c_maya');
    const me = await F.api.profile.get();
    const lad = await F.api.sessions.ladder(me.squadId);
    expect(lad.length).toBeGreaterThan(1);
    for (const r of lad.filter(r => r.id !== 'c_maya')) { expect(r.firstName).toBe(F.mock.db().children[r.id].firstName); expect(Object.keys(r).sort()).toEqual(['colour', 'firstName', 'icon', 'id', 'kudos', 'step', 'world']); }
    expect(lad.find(r => r.id === 'c_maya').firstName).toBeTruthy();
    const steps = lad.map(r => r.step).filter(n => n != null);
    expect(new Set(steps).size).toBe(steps.length); /* nobody shares a step */
    const other = Object.values(F.mock.db().squads).find(t => t.id !== me.squadId);
    expect(await code(F.api.sessions.ladder(other.id))).toBe('forbidden');
  });
  it('a newer counted live result sets the steps; a practice result doesn’t', async () => {
    await F.api.auth.mockAs('c_maya');
    const db = F.mock.db();
    db.sessionResults.c_maya = { sessionId: 'orion_x', live: true, at: Date.now(), practice: true, ladder: [{ id: 'c_maya', step: 1 }] };
    const before = (await F.api.sessions.ladder('orion')).find(r => r.id === 'c_maya').step;
    expect(before).not.toBe(1);
    db.sessionResults.c_maya = { sessionId: 'orion_x', live: true, at: Date.now(), ladderCounts: true, ladder: [{ id: 'c_maya', step: 1 }] };
    expect((await F.api.sessions.ladder('orion')).find(r => r.id === 'c_maya').step).toBe(1);
  });
  it('upcoming sessions come from the squad schedule, and a parent can only ask about their own child', async () => {
    await F.api.auth.mockAs('c_maya');
    const up = await F.api.sessions.upcoming();
    expect(up.length).toBeGreaterThan(0);
    expect(up.every((x, i) => i === 0 || x.at > up[i - 1].at)).toBe(true);
    await F.api.auth.mockAs('parent');
    expect((await F.api.sessions.upcoming('c_maya')).length).toBeGreaterThan(0);
  });
});

describe('live sessions on the student home', () => {
  it('each upcoming session has the id to join; a demo session comes first', async () => {
    await F.api.auth.mockAs('c_maya');
    const up = await F.api.sessions.upcoming();
    for (const x of up) expect(x.id).toMatch(/^orion_\d{4}-\d{2}-\d{2}$/);
    const id = F.mock.demoSession('orion', { inMinutes: 1, minutes: 8 });
    const up2 = await F.api.sessions.upcoming();
    expect(up2[0]).toMatchObject({ id, demo: true });
    expect(up2[0].at - Date.now()).toBeLessThan(2 * 6e4);
  });
  it('a claimed live result counts towards badges once', async () => {
    await F.api.auth.mockAs('c_maya');
    const db = F.mock.db(), p0 = { ...db.badgeProgress.c_maya };
    db.sessionResults.c_maya = { sessionId: 'orion_demo', live: true, claimed: true, earned: 6, reasons: 2, changedMind: true, example: true, stepFrom: 2, stepTo: 1, characterPoints: { fairness: 1 } };
    const badge = (list, id) => list.find(b => b.id === id).have;
    const b1 = await F.api.practice.badges();
    expect(b1.map(b => b.id)).toEqual(F.mock.CONFIG.badges.map(b => b.id)); /* badges come from config.badges */
    expect(badge(b1, 'braveMindChange')).toBe(Math.min(1, (p0.braveMindChange || 0) + 1));
    expect(F.mock.db().badgeProgress.c_maya.fairListener).toBe((p0.fairListener || 0) + 1);
    await F.api.practice.badges();
    expect(F.mock.db().badgeProgress.c_maya.fairListener).toBe((p0.fairListener || 0) + 1);
  });
  it('a practice result never counts towards badges', async () => {
    await F.api.auth.mockAs('c_maya');
    const db = F.mock.db(), before = { ...db.badgeProgress.c_maya };
    db.sessionResults.c_maya = { sessionId: 'orion_demo', live: true, practice: true, claimed: true, reasons: 3, example: true, changedMind: true };
    await F.api.practice.badges();
    expect(F.mock.db().badgeProgress.c_maya).toEqual(before);
  });
});

describe('safety.childReport', () => {
  it('needs a category and lands in the safety queue as a child report', async () => {
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.safety.childReport({ text: 'hi' }))).toBe('invalid');
    const r = await F.api.safety.childReport({ category: 'unkind', text: 'Someone said mean things' });
    expect(r.ref).toMatch(/^FL-S-[A-Z0-9]{8}$/);
    const rec = F.mock.db().safety.find(x => x.ref === r.ref);
    expect(rec).toMatchObject({ source: 'child', status: 'open', category: 'unkind', childIds: ['c_maya'] });
  });
  it('from the live 🚩: a squad-mate (never another squad or yourself), the session, a priority from config, and no duplicates', async () => {
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.safety.childReport({ category: 'unkind', aboutId: 'c_maya' }))).toBe('invalid');
    expect(await code(F.api.safety.childReport({ category: 'unkind', aboutId: 'c_leo' }))).toBe('invalid'); /* another squad */
    const r = await F.api.safety.childReport({ category: 'upset', aboutId: 'c_m1', sessionId: 'orion_demo', key: 'k1' });
    const again = await F.api.safety.childReport({ category: 'upset', aboutId: 'c_m1', sessionId: 'orion_demo', key: 'k1' });
    expect(again.ref).toBe(r.ref);
    const rec = F.mock.db().safety.find(x => x.ref === r.ref);
    expect(rec).toMatchObject({ aboutIds: ['c_m1'], sessionId: 'orion_demo', priority: F.mock.CONFIG.flick.safety.childCategories.upset, severity: 'high' });
    expect(F.mock.db().safety.filter(x => x.ref === r.ref).length).toBe(1);
  });
});
