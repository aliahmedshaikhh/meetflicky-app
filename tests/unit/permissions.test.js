import { describe, it, expect, beforeEach } from 'vitest';
import { load } from './load.js';

let F;
beforeEach(() => { F = load().Flicky; F.mock.reset(); });
const code = p => p.then(() => 'ok', e => e.code);

describe('who can see what (mock acts out the backend rules)', () => {
  it('signed-out callers get nothing', async () => {
    expect(await code(F.api.family.get())).toBe('signed_out');
  });
  it('other families see a child by first name and avatar only, never a surname, age or family', async () => {
    await F.api.auth.mockAs('c_m1');                       // a child in Orion from another family
    const mates = await F.api.squads.members('orion');
    const maya = mates.find(m => m.id === 'c_maya');
    expect(maya.firstName).toBe('Maya');
    expect(Object.keys(maya).sort()).toEqual(['colour', 'firstName', 'icon', 'id', 'kudos', 'world']);
    expect(JSON.stringify(mates.filter(m => m.id !== 'c_m1'))).not.toMatch(/nickname|lastName|Chen|familyId|"age"/);
  });
  it('a parent sees their own children in full and cannot read another family', async () => {
    await F.api.auth.mockAs('parent');
    const fam = await F.api.family.get();
    expect(fam.children.map(c => c.firstName).sort()).toEqual(['Leo', 'Maya']);
    expect(await code(F.api.children.get('c_m1'))).toBe('forbidden');
  });
  it('a child cannot read a sibling', async () => {
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.children.get('c_leo'))).toBe('forbidden');
  });
  it('a facilitator sees first names in their own squad only', async () => {
    await F.api.auth.mockAs('facilitator');                 // Grace runs Orion
    expect((await F.api.children.get('c_maya')).firstName).toBe('Maya');
    expect(await code(F.api.children.get('c_leo'))).toBe('forbidden'); // Vega is not hers
  });
  it('Flicky keeps no religion, ethnicity or health fields: none in config, and none ever returned', async () => {
    const M = F.mock;
    expect(M.CONFIG.religions).toBe(undefined);
    M.db().families.fam_chen.religion = 'other'; M.save(); /* even if old data had one */
    for (const who of ['parent', 'c_maya']) { await F.api.auth.mockAs(who); expect((await F.api.family.get()).religion, who).toBeUndefined(); }
    expect(JSON.stringify(M.CONFIG)).not.toMatch(/religio|ethnic/i);
  });
  it('staff cannot switch off two-step sign-in', async () => {
    await F.api.auth.mockAs('support');
    expect(await code(F.api.profile.update({ twoFactor: false }))).toBe('forbidden');
  });
});

describe('child sign-in with the family code', () => {
  it('a right code lists the family children and signs one in', async () => {
    const kids = await F.api.auth.familyChildren('246 810');
    expect(kids.map(k => k.firstName)).toEqual(['Maya', 'Leo']);
    const s = await F.api.auth.childSignIn('246810', kids[0].id);
    expect(s).toMatchObject({ role: 'child', childId: 'c_maya' });
  });
  it('locks after the configured number of wrong tries', async () => {
    const tries = F.mock.CONFIG.limits.codeTries;
    const errs = [];
    for (let i = 0; i < tries; i++) errs.push(await F.api.auth.familyChildren('000000').catch(e => e));
    expect(errs.slice(0, -1).every(e => e.code === 'invalid')).toBe(true);
    expect(errs.at(-1).code).toBe('locked');
    expect(await code(F.api.auth.familyChildren('246810'))).toBe('locked');
  });
});

/* Sign-up is family.signUp (tests/unit/onboarding.test.js); the old family.create is gone (tests/unit/core-fixes.test.js). */
