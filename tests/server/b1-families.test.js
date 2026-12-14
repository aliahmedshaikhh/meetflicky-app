/* Phase B1: sign-up with verified parental consent, "confirm it's you" codes, consent and data rights, on the server. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { buildApp } from '../../server/app.js';
import { server, client, signUp, codeFromEmail } from './helpers.js';

let app;
beforeAll(async () => { app = await server(); });
afterAll(() => app.close());

describe('sign-up with verified parental consent', () => {
  it('creates the family only after email and consent are verified, signs the parent in and shows the family code once', async () => {
    const c = client(app, '10.2.0.1');
    const { su, finish } = await signUp(c);
    expect(su).not.toHaveProperty('mockCode');
    const done = await finish();
    expect(done.status).toBe('done');
    expect(done.code).toMatch(/^\d{6}$/);
    expect(await c.call('auth.current')).toMatchObject({ role: 'parent', familyId: done.family.id });
    const fam = await c.call('family.get');
    expect(fam.children.map(k => k.firstName)).toEqual(['Zoe']);
    expect(JSON.stringify(fam)).not.toContain(done.code);
    const kid = client(app, '10.2.0.2');
    expect((await kid.call('auth.familyChildren', done.code)).map(k => k.firstName)).toEqual(['Zoe']);
  });
  it('emails the code instead of returning it', async () => {
    const c = client(app, '10.2.1.1'), email = 'emailcheck@family.example';
    const cfg = await c.call('config.get');
    const su = await c.call('family.signUp', { idempotencyKey: 'key-emailcheck-1', parent: { firstName: 'Bo', email }, plan: 'playground', tz: 'Asia/Dubai', children: [{ firstName: 'Kit', ageBand: '8-10', wait: true }], consent: { version: cfg.policy.version, agreed: cfg.consent.items } });
    expect(JSON.stringify(su)).not.toMatch(/mock|\b\d{6}\b/);
    expect(await codeFromEmail(c, email)).toMatch(/^\d{6}$/);
  });
  it('is tied to the browser that started it', async () => {
    const c = client(app, '10.2.2.1');
    const { su } = await signUp(c);
    expect((await client(app, '10.2.2.2').fails('family.signUpStatus', su.id)).code).toBe('not_found');
    expect((await client(app, '10.2.2.3').fails('family.finishSignUp', su.id)).code).toBe('not_found');
  });
  it('makes no child account before consent is verified', async () => {
    const c = client(app, '10.2.3.1'), email = 'noconsent@family.example';
    const { su } = await signUp(c, { email, method: 'none' });
    expect((await c.fails('family.finishSignUp', su.id)).code).toBe('invalid');
  });
  it('a signed consent form waits for safeguarding staff, who can approve it', async () => {
    const c = client(app, '10.2.4.1');
    const { su, finish } = await signUp(c, { method: 'none' });
    /* Phase B5: the form is uploaded first; verifyConsent names the stored file */
    const up = await c.raw('POST', `/files/consent/${su.id}`, { payload: Buffer.from('%PDF-1.4\n%%EOF\n'), headers: { 'x-flicky': '1', 'content-type': 'application/pdf', 'x-file-name': 'consent.pdf' } });
    const r = await c.call('family.verifyConsent', su.id, { method: 'signed_form', signature: 'Ada Lovelace', form: { name: 'consent.pdf', fileId: up.json().data.fileId } });
    expect(r.status).toBe('review');
    const safe = client(app, '10.2.4.2'); await safe.emailSignIn('safety@flicky.example');
    expect((await safe.call('admin.consentReviews')).some(x => x.id === su.id)).toBe(true);
    await safe.call('admin.decideConsent', su.id, { approve: true });
    expect((await finish()).status).toBe('done');
  });
  it('locks the email code after too many wrong tries', async () => {
    const c = client(app, '10.2.5.1');
    const cfg = await c.call('config.get');
    const su = await c.call('family.signUp', { idempotencyKey: 'key-locktest-1', parent: { firstName: 'Cy', email: 'lock@family.example' }, plan: 'playground', tz: 'Asia/Dubai', children: [{ firstName: 'Lu', ageBand: '8-10', wait: true }], consent: { version: cfg.policy.version, agreed: cfg.consent.items } });
    let e; for (let i = 0; i < cfg.limits.codeTries; i++) e = await c.fails('family.confirmSignUpEmail', su.id, '000000');
    expect(e.code).toBe('locked');
  });
});

describe('confirm it’s you (step-up)', () => {
  it('needs an emailed code before showing the family code, and only for that purpose', async () => {
    const p = client(app, '10.3.1.1'); const { finish } = await signUp(p, { email: 'stepup@family.example' }); await finish();
    expect((await p.fails('family.revealCode')).code).toBe('reauth');
    const sent = await p.call('auth.sendCode', { purpose: 'code' });
    expect(sent).not.toHaveProperty('mockCode');
    await p.call('auth.confirmCode', await codeFromEmail(p, 'stepup@family.example'));
    expect((await p.call('family.revealCode')).code).toMatch(/^\d{6}$/);
    expect((await p.fails('family.exportPackage')).code).toBe('reauth');
  });
  it('a confirmation on one device doesn’t unlock another', async () => {
    const a = client(app, '10.3.2.1'); const { finish, email: em } = await signUp(a); await finish();
    const b = client(app, '10.3.2.2'); await b.emailSignIn(em);
    await a.call('auth.sendCode', { purpose: 'export' }); await a.call('auth.confirmCode', await codeFromEmail(a, em));
    expect((await a.call('family.exportPackage')).url).toMatch(/^\/files\//);
    expect((await b.fails('family.exportPackage')).code).toBe('reauth');
  });
});

describe('consent and data rights', () => {
  it('the export holds only the family’s own data', async () => {
    const p = client(app, '10.4.0.1'); const { finish, email } = await signUp(p); await finish();
    await p.call('auth.sendCode', { purpose: 'export' }); await p.call('auth.confirmCode', await codeFromEmail(p, email));
    const x = await p.call('family.exportPackage');   /* Phase B5: a private link, not the data itself */
    const out = (await p.raw('GET', x.url)).body;
    expect(out).toContain('Zoe');
    expect(out).not.toMatch(/Maya|wei\.chen/);
  });
  it('withdrawing consent stops the child at once, and undoing it brings them back', async () => {
    const p = client(app, '10.4.1.1'); const { finish, email } = await signUp(p, { kids: [{ firstName: 'Ann', ageBand: '8-10' }, { firstName: 'Ben', ageBand: '11-13' }] }); const done = await finish();
    const ann = done.family.children.find(k => k.firstName === 'Ann');
    const kid = client(app, '10.4.1.2'); await kid.call('auth.childSignIn', done.code, ann.id);
    expect(await kid.call('auth.current')).toMatchObject({ childId: ann.id });
    await p.call('auth.sendCode', { purpose: 'consent' }); await p.call('auth.confirmCode', await codeFromEmail(p, email));
    const r = await p.call('family.withdrawConsent', { childId: ann.id });
    expect(r.status).toBe('scheduled');
    expect(await kid.call('auth.current')).toBeNull();
    await p.call('family.cancelDeletion', r.id);
    expect((await client(app, '10.4.1.3').call('auth.childSignIn', done.code, ann.id)).childId).toBe(ann.id);
  });
  it('a deletion runs on its own after the cooling-off period', async () => {
    const p = client(app, '10.4.2.1'); const { finish, email } = await signUp(p, { kids: [{ firstName: 'Cal', ageBand: '8-10' }, { firstName: 'Dee', ageBand: '8-10' }] }); const done = await finish();
    const cal = done.family.children.find(k => k.firstName === 'Cal');
    await p.call('auth.sendCode', { purpose: 'delete' }); await p.call('auth.confirmCode', await codeFromEmail(p, email));
    const r = await p.call('family.scheduleDeletion', { scope: 'child', childId: cal.id });
    const req = app.flicky.engine.data().dataRequests.find(x => x.id === r.id); req.executeAt = Date.now() - 1;
    await app.flicky.engine.runJobs();
    expect(await app.flicky.db.one('select 1 from children where id = $1', [cal.id])).toBeNull();
    expect((await p.call('family.get')).children.map(k => k.firstName)).toEqual(['Dee']);
  });
});

describe('the data is kept', () => {
  it('survives a server restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flicky-'));
    let a = await buildApp({ dataDir: dir });
    const p = client(a, '10.5.0.1'); const { finish } = await signUp(p, { kids: [{ firstName: 'Eve', ageBand: '14-16' }] }); const done = await finish();
    await a.close();
    a = await buildApp({ dataDir: dir });
    expect((await client(a, '10.5.0.2').call('auth.familyChildren', done.code)).map(k => k.firstName)).toEqual(['Eve']);
    await a.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
