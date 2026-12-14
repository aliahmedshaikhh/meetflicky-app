/* Phase B0: who may see and change what (API-CONTRACT.md §4), config, and how pages are served. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { server, client } from './helpers.js';

let app, parent, maya, grace, owner;
beforeAll(async () => {
  app = await server();
  parent = client(app, '10.1.0.1'); await parent.emailSignIn('wei.chen@family.example');
  maya = client(app, '10.1.0.2'); await maya.childSignIn('c_maya');
  grace = client(app, '10.1.0.3'); await grace.emailSignIn('grace@flicky.example');
  owner = client(app, '10.1.0.4'); await owner.emailSignIn('owner@flicky.example');
});
afterAll(() => app.close());

describe('config', () => {
  it('is public and keeps answer keys on the server', async () => {
    const cfg = await client(app).call('config.get');
    expect(cfg.plans).toBeTruthy();
    expect(JSON.stringify(cfg.puzzles)).not.toMatch(/"answer"/);
    expect(JSON.stringify(cfg.spotFake?.bank || [])).not.toMatch(/"real"|"tell"/);
    expect(JSON.stringify(cfg.flick?.catchFlick?.bank || [])).not.toMatch(/"flaw"/);
  });
});

describe('families and children', () => {
  it('family.get never returns the children’s sign-in code', async () => {
    const f = await parent.call('family.get');
    expect(f.children.map(c => c.firstName).sort()).toEqual(['Leo', 'Maya']);
    expect(JSON.stringify(f)).not.toMatch(/246810|code_?hash/i);
  });
  it('a child sees their own record, not a squad-mate’s', async () => {
    expect((await maya.call('children.get', 'c_maya')).xp).toBeTypeOf('number');
    expect((await maya.fails('children.get', 'c_m1')).code).toBe('forbidden');
  });
  it('other families see a first name and avatar only', async () => {
    const mates = await maya.call('squads.members', 'orion');
    const other = mates.find(m => m.id === 'c_m1');
    expect(Object.keys(other).sort()).toEqual(['colour', 'firstName', 'icon', 'id', 'kudos', 'world']);
    expect(mates.find(m => m.id === 'c_maya').xp).toBeTypeOf('number');
  });
  it('a facilitator sees their own squad’s children but not their likes, and not other squads', async () => {
    const m = await grace.call('children.get', 'c_maya');
    expect(m.xp).toBeTypeOf('number'); expect(m.likes).toBeUndefined();
    expect((await grace.fails('children.get', 'c_leo')).code).toBe('forbidden');
  });
  it('a parent can rename a child but never set XP, age or squad', async () => {
    expect((await parent.call('children.update', 'c_maya', { firstName: '  Maya ' })).firstName).toBe('Maya');
    for (const k of ['xp', 'age', 'squadId']) expect((await parent.fails('children.update', 'c_maya', { [k]: 1 })).code).toBe('forbidden');
    expect((await parent.fails('children.update', 'c_maya', { firstName: '<b>x</b>' })).field).toBe('firstName');
  });
  it('a parent can’t touch another family’s child', async () => {
    expect((await parent.fails('children.update', 'c_m1', { firstName: 'X' })).code).toBe('forbidden');
  });
  it('checks puzzle answers on the server and gives XP once', async () => {
    const before = (await maya.call('children.get', 'c_maya')).xp;
    const wrong = await maya.call('children.puzzleAnswer', { puzzleId: 'onboarding', answer: 0 });
    const right = await maya.call('children.puzzleAnswer', { puzzleId: 'onboarding', answer: 1 });
    const again = await maya.call('children.puzzleAnswer', { puzzleId: 'onboarding', answer: 1 });
    expect([wrong.correct, right.correct, right.xp > 0, again.xp]).toEqual([false, true, true, 0]);
    expect((await maya.call('children.get', 'c_maya')).xp).toBe(before + right.xp);
  });
});

describe('profiles', () => {
  it('a child may only change their look', async () => {
    expect((await maya.fails('profile.update', { firstName: 'Max' })).field).toBe('firstName');
    expect((await maya.fails('profile.update', { colour: 'not-a-colour' })).field).toBe('colour');
  });
  it('staff and facilitators can’t switch two-step sign-in off', async () => {
    expect((await owner.fails('profile.update', { twoFactor: false })).code).toBe('forbidden');
    expect((await grace.fails('profile.update', { twoFactor: false })).code).toBe('forbidden');
  });
  it('profile.get never returns the authenticator secret', async () => {
    expect(JSON.stringify(await owner.call('profile.get'))).not.toMatch(/totp|secret/i);
  });
  it('signed-out callers are refused', async () => {
    expect((await client(app).fails('profile.get')).code).toBe('signed_out');
  });
});

describe('pages and files', () => {
  it('serves pages with the real API client in place of the mock', async () => {
    const r = await client(app).raw('GET', '/student/');
    expect(r.body).toContain('/js/flicky/remote.js');
    expect(r.body).not.toMatch(/mock\/adapter\.js/);
  });
  it('never serves secrets, server code, the mock or tests', async () => {
    for (const p of ['/.env', '/server/app.js', '/mock/seed.js', '/tests/server/helpers.js', '/package.json', '/CLAUDE.md', '/%2e%2e/x'])
      expect((await client(app).raw('GET', p)).statusCode, p).toBe(404);
  });
  it('unknown functions and prototype shortcuts answer “unavailable”', async () => {
    expect((await parent.fails('reports.noSuchThing')).code).toBe('unavailable');
    expect((await client(app).fails('auth.mockAs', 'owner')).code).toBe('unavailable');
  });
});
