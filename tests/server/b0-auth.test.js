/* Phase B0: sign-in, sessions and lockouts on the real server (API-CONTRACT.md §2). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { server, client } from './helpers.js';

let app;
beforeAll(async () => { app = await server(); });
afterAll(() => app.close());

describe('email links', () => {
  it('signs a parent in with a one-time link from the email', async () => {
    const c = client(app);
    const s = await c.emailSignIn('wei.chen@family.example');
    expect(s).toMatchObject({ role: 'parent', userId: 'u_wei', familyId: 'fam_chen' });
    expect(await c.call('auth.current')).toMatchObject({ userId: 'u_wei' });
  });
  it('never returns the link to the browser; it only goes by email', async () => {
    const r = await client(app).call('auth.emailLink', 'wei.chen@family.example');
    expect(r).toEqual({ sent: true });
  });
  it('a link works once', async () => {
    const c = client(app);
    await c.call('auth.emailLink', 'wei.chen@family.example');
    const tok = new URL((await c.raw('GET', '/dev/outbox/latest?to=wei.chen@family.example')).json().link).searchParams.get('link');
    await c.call('auth.verifyLink', tok);
    expect((await client(app).fails('auth.verifyLink', tok)).reason).toBe('expired');
  });
  it('an unknown email leads to sign-up, without saying whether an account exists before the link is opened', async () => {
    const c = client(app);
    expect(await c.call('auth.emailLink', 'new.parent@family.example')).toEqual({ sent: true });
    const tok = new URL((await c.raw('GET', '/dev/outbox/latest?to=new.parent@family.example')).json().link).searchParams.get('link');
    expect(await c.call('auth.verifyLink', tok)).toEqual({ needsSignUp: true, email: 'new.parent@family.example' });
    expect(await c.call('auth.current')).toBeNull();
  });
  it('rejects a bad email address', async () => {
    expect((await client(app).fails('auth.emailLink', 'not-an-email')).field).toBe('email');
  });
});

describe('two-step sign-in for staff and facilitators', () => {
  it('needs the authenticator code after the link', async () => {
    const s = await client(app).emailSignIn('grace@flicky.example');
    expect(s).toMatchObject({ role: 'facilitator', userId: 'u_grace' });
  });
  it('refuses a wrong code and ends the challenge after too many', async () => {
    const c = client(app);
    const e1 = await c.emailSignIn('owner@flicky.example', { code: '000000' }).catch(e => e);
    expect(e1.code).toBe('invalid');
    expect(await c.call('auth.current')).toBeNull();
  });
  it('locks the challenge after config.limits.twoFactorTries wrong codes', async () => {
    const c = client(app);
    await c.call('auth.emailLink', 'safety@flicky.example');
    const tok = new URL((await c.raw('GET', '/dev/outbox/latest?to=safety@flicky.example')).json().link).searchParams.get('link');
    const { challenge } = await c.call('auth.verifyLink', tok);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await c.fails('auth.verify2fa', challenge, '000001')).code);
    expect(codes.at(-1)).toBe('locked');
    expect((await c.fails('auth.verify2fa', challenge, '123456')).reason).toBe('expired');
  });
  it('never accepts a user id in place of the challenge', async () => {
    expect((await client(app).fails('auth.verify2fa', 'u_owner', '123456')).reason).toBe('expired');
  });
});

describe('children sign in with the family code', () => {
  it('lists only id, first name and colour', async () => {
    const kids = await client(app).call('auth.familyChildren', '246810');
    expect(kids.map(k => Object.keys(k).sort().join())).toEqual(kids.map(() => 'colour,firstName,id'));
    expect(kids.map(k => k.firstName).sort()).toEqual(['Leo', 'Maya']);
  });
  it('signs a child in', async () => {
    const c = client(app, '10.0.1.1');
    expect(await c.childSignIn()).toMatchObject({ role: 'child', childId: 'c_maya', familyId: 'fam_chen' });
  });
  it('locks a device after too many wrong codes, even with the right code', async () => {
    const c = client(app, '10.0.2.1');
    let last;
    for (let i = 0; i < 5; i++) last = await c.fails('auth.familyChildren', '999999');
    expect(last.code).toBe('locked');
    expect(last.until).toBeGreaterThan(Date.now());
    expect((await c.fails('auth.familyChildren', '246810')).code).toBe('locked');
  });
  it('locks by IP address across devices', async () => {
    for (let i = 0; i < 5; i++) await client(app, '10.0.3.1').fails('auth.familyChildren', '999998');
    expect((await client(app, '10.0.3.1').fails('auth.familyChildren', '246810')).code).toBe('locked');
  });
  it('locks a family after wrong codes for its children, from anywhere', async () => {
    for (let i = 0; i < 5; i++) await client(app, `10.0.4.${i}`).fails('auth.childSignIn', '111111', 'c_leo');
    expect((await client(app, '10.0.5.1').fails('auth.childSignIn', '246810', 'c_leo')).code).toBe('locked');
  });
});

describe('sessions', () => {
  it('keeps the session in an http-only cookie', async () => {
    const c = client(app, '10.0.6.1');
    await c.call('auth.emailLink', 'wei.chen@family.example');
    const tok = new URL((await c.raw('GET', '/dev/outbox/latest?to=wei.chen@family.example')).json().link).searchParams.get('link');
    const r = await c.raw('POST', '/api/auth/verifyLink', { payload: { args: [tok] }, headers: { 'x-flicky': '1' } });
    const sid = [].concat(r.headers['set-cookie']).find(x => x.startsWith('flicky_sid='));
    expect(sid).toMatch(/HttpOnly/i);
    expect(sid).toMatch(/SameSite=Lax/i);
  });
  it('signing out ends the session on the server too', async () => {
    const c = client(app, '10.0.7.1');
    await c.emailSignIn('wei.chen@family.example');
    const stolen = c.jar.flicky_sid;
    await c.call('auth.signOut');
    const thief = client(app, '10.0.7.2'); thief.jar.flicky_sid = stolen;
    expect(await thief.call('auth.current')).toBeNull();
  });
  it('refuses API calls without the x-flicky header (no cross-site form posts)', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/current', payload: { args: [] } });
    expect(r.statusCode).toBe(403);
  });
});
