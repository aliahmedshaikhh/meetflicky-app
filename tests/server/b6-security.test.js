/* Phase B6: ready for a real server. Rate limits, who may see what, sessions that follow role changes, headers, the
   start-up check, a real install that starts with no people, and the file edge cases the security review found. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { backup, restore } from '../../server/lib/backup.js';
import { server, client, signUp } from './helpers.js';
import { env as baseEnv } from '../../server/lib/env.js';
import { preflight } from '../../server/lib/preflight.js';
import { makeSandbox } from '../../server/lib/sandbox.js';

let app;
beforeAll(async () => { app = await server({ env: { ...baseEnv, trustProxy: '127.0.0.1' } }); });
afterAll(() => app.close());

describe('rate limits', () => {
  it('stops repeated sign-in emails to one address, with a retry time', async () => {
    app.flicky.limits.reset();
    const c = client(app, '10.6.0.1');
    for (let i = 0; i < 6; i++) await c.call('auth.emailLink', 'wei.chen@family.example');
    const r = await c.raw('POST', '/api/auth/emailLink', { payload: { args: ['wei.chen@family.example'] }, headers: { 'x-flicky': '1' } });
    expect(r.statusCode).toBe(429);
    expect(r.json().error.code).toBe('rate_limited');
    expect(+r.headers['retry-after']).toBeGreaterThan(0);
  });

  it('a made-up X-Forwarded-For doesn’t buy more family-code guesses', async () => {
    app.flicky.limits.reset();
    const c = client(app, '10.6.0.2');
    const codes = [];
    for (let i = 0; i < 25; i++) {
      const r = await c.raw('POST', '/api/auth/familyChildren', { payload: { args: [String(100000 + i)] }, headers: { 'x-flicky': '1', 'x-forwarded-for': `203.0.113.${i}` } });
      codes.push(r.json().error?.code);
    }
    expect(codes.filter(x => x === 'locked' || x === 'rate_limited').length).toBeGreaterThan(5);
  });
});

describe('who may see what', () => {
  it('prototype room hosts can’t be started through the API', async () => {
    const kid = client(app, '10.6.1.1'); await kid.childSignIn('c_maya');
    expect((await kid.fails('live.join', 'orion_x', {})).code).toBe('unavailable');
    expect((await kid.fails('juniors.join', 'orion_x')).code).toBe('unavailable');
  });

  it('finance staff can’t open a child’s record', async () => {
    const fin = client(app, '10.6.1.2'); await fin.emailSignIn('finance@flicky.example');
    expect((await fin.fails('children.get', 'c_maya')).code).toBe('forbidden');
    const safe = client(app, '10.6.1.3'); await safe.emailSignIn('safety@flicky.example');
    expect((await safe.call('children.get', 'c_maya')).firstName).toBe('Maya');
  });

  it('squad members only for people in that squad; no children’s names while signed out', async () => {
    const amara = client(app, '10.6.1.4'); await amara.emailSignIn('amara@flicky.example');   /* kestra, not orion */
    expect((await amara.fails('squads.members', 'orion')).code).toBe('forbidden');
    const grace = client(app, '10.6.1.5'); await grace.emailSignIn('grace@flicky.example');
    expect((await grace.call('squads.members', 'orion')).length).toBeGreaterThan(0);
    const anon = client(app, '10.6.1.6');
    const list = await anon.call('squads.available', { ageBand: '8-10' });
    expect(list.length).toBeGreaterThan(0);
    expect(list.every(t => t.mates.length === 0)).toBe(true);
  });

  it('a staff member whose role changes is signed out', async () => {
    const owner = client(app, '10.6.1.7'); await owner.emailSignIn('owner@flicky.example');
    const sup = client(app, '10.6.1.8'); await sup.emailSignIn('support@flicky.example');
    const me = await sup.call('auth.current');
    await owner.call('admin.setStaffRole', me.userId, 'finance');
    expect(await sup.call('auth.current')).toBeNull();
    await owner.call('admin.setStaffRole', me.userId, 'support');
  });

  it('only the current policy version can be accepted', async () => {
    const c = client(app, '10.6.1.9'); const { finish } = await signUp(c); await finish();
    expect((await c.fails('family.acceptPolicy', 'c_m1')).field).toBe('version');
  });

  it('codes made by the rules come from the secure generator', () => {
    const { win } = makeSandbox();
    const inside = vm.runInContext('Math.random', vm.isContext(win) ? win : vm.createContext(win));
    expect(inside).not.toBe(Math.random);
    const xs = Array.from({ length: 1000 }, () => inside());
    expect(xs.every(x => x >= 0 && x < 1)).toBe(true);
    expect(new Set(xs).size).toBe(1000);
  });
});

describe('headers, logs and health', () => {
  it('pages carry a Content Security Policy with the page’s inline scripts by hash', async () => {
    const r = await client(app).raw('GET', '/');
    const csp = r.headers['content-security-policy'];
    expect(csp).toMatch(/script-src 'self' 'sha256-/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'self'");
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });

  it('/healthz answers without saying anything else', async () => {
    const r = await client(app).raw('GET', '/healthz');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });
  });

  it('source files stay hidden whatever their spelling', async () => {
    const c = client(app);
    for (const u of ['/Server/lib/env.js', '/MOCK/seed.js', '/Package.json', '/CLAUDE.MD', '/.env', '/server/.data/pg']) expect((await c.raw('GET', u)).statusCode).toBe(404);
  });
});

describe('private files, edge cases', () => {
  it('odd file names: a broken one gets a default, an Arabic one downloads', async () => {
    const c = client(app, '10.6.2.1');
    const { su } = await signUp(c, { method: 'signed_form' });
    const up = name => c.raw('POST', `/files/consent/${su.id}`, { payload: Buffer.from('%PDF-1.4\n%%EOF\n'), headers: { 'x-flicky': '1', 'content-type': 'application/pdf', 'x-file-name': name } });
    expect((await up('%E0%A4%A')).statusCode).toBe(200);
    const r = await up(encodeURIComponent('نموذج.pdf'));
    for (let i = 0; i < 3; i++) await up('more.pdf');
    expect((await up('one-too-many.pdf')).statusCode).toBe(429);   /* five per sign-up at most */
    await c.call('family.verifyConsent', su.id, { method: 'signed_form', signature: 'Ada Lovelace', form: { name: 'x', fileId: r.json().data.fileId } });
    const safe = client(app, '10.6.2.2'); await safe.emailSignIn('safety@flicky.example');
    const f = await safe.call('admin.consentForm', su.id);
    const got = await safe.raw('GET', f.url);
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('نموذج.pdf')}`);
    expect((await up('after-sending.pdf')).statusCode).toBe(404);  /* the form was sent: no more uploads */
  });

  it('an MP4 renamed as a HEIC photo is refused', async () => {
    const c = client(app, '10.6.2.3');
    const { su } = await signUp(c, { method: 'signed_form' });
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]);
    const r = await c.raw('POST', `/files/consent/${su.id}`, { payload: mp4, headers: { 'x-flicky': '1', 'content-type': 'image/heic' } });
    expect(r.statusCode).toBe(400);
  });
});

describe('backups', () => {
  it('backs up, survives a wipe, and restores everything, including private files and id counters', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flicky-bk-'));
    const real = await server({ memory: false, dataDir: dir, env: { ...baseEnv, dataDir: dir } });
    try {
      const c = client(real, '10.6.4.1');
      const { su, email } = await signUp(c, { method: 'signed_form' });
      const up = await c.raw('POST', `/files/consent/${su.id}`, { payload: Buffer.from('%PDF-1.4\n%%EOF\n'), headers: { 'x-flicky': '1', 'content-type': 'application/pdf' } });
      const fileId = up.json().data.fileId;
      const before = { users: (await real.flicky.db.one('select count(*)::int as n from users')).n, mail: (await real.flicky.db.one('select max(id)::int as n from outbox')).n };
      const out = path.join(dir, 'b.jsonl.gz');
      const r = await backup(real.flicky.db, { filesDir: path.join(dir, 'files'), out });
      expect(r.files).toBe(1);
      /* disaster: data and files gone */
      await real.flicky.db.q("delete from users where lower(email) = lower($1)", [email]);
      await real.flicky.db.q('delete from outbox');
      fs.rmSync(path.join(dir, 'files', fileId));
      await restore(real.flicky.db, { filesDir: path.join(dir, 'files'), from: out });
      expect((await real.flicky.db.one('select count(*)::int as n from users')).n).toBe(before.users);
      expect(fs.existsSync(path.join(dir, 'files', fileId))).toBe(true);
      /* the next email gets a new id after the restored ones */
      await real.flicky.mailer.send({ to: 'x@family.example', subject: 'After restore', text: 'Hello' });
      expect((await real.flicky.db.one("select id::int as n from outbox where subject = 'After restore'")).n).toBeGreaterThan(before.mail);
      /* a cut-off file is refused rather than half-restored */
      fs.writeFileSync(path.join(dir, 'cut.jsonl.gz'), zlib.gzipSync(zlib.gunzipSync(fs.readFileSync(out)).subarray(0, 2000)));
      await expect(restore(real.flicky.db, { filesDir: path.join(dir, 'files'), from: path.join(dir, 'cut.jsonl.gz') })).rejects.toThrow(/not a complete|incomplete|JSON/);
      expect((await real.flicky.db.one('select count(*)::int as n from users')).n).toBe(before.users);
    } finally { await real.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  }, 60000);
});

describe('a real install', () => {
  it('starts with content but no people, and the demo family code doesn’t work', async () => {
    const real = await server({ env: { ...baseEnv, seedDemo: false } });
    try {
      expect((await real.flicky.db.one('select count(*)::int as n from users')).n).toBe(0);
      expect((await real.flicky.db.one('select count(*)::int as n from children')).n).toBe(0);
      expect(real.flicky.engine.M.db().questions.length).toBeGreaterThan(0);
      const c = client(real, '10.6.3.1');
      expect((await c.fails('auth.childSignIn', '246810', 'c_maya')).code).toMatch(/invalid|not_found|locked|forbidden/);
      expect(await c.call('config.get')).toHaveProperty('plans');
      expect((await c.raw('GET', '/healthz')).statusCode).toBe(200);
    } finally { await real.close(); }
  });

  it('the start-up check stops unsafe settings and passes a good production set', () => {
    const bad = preflight({ ...baseEnv, production: true, appUrl: 'http://example.com', devTools: true, seedDemo: true, databaseUrl: '', smtpUrl: '', secret: 'short', livekit: { key: 'k', secret: '' }, stripe: {} });
    expect(bad.errors.join('\n')).toMatch(/DEV_TOOLS[\s\S]*SEED_DEMO[\s\S]*https[\s\S]*FLICKY_SECRET[\s\S]*DATABASE_URL[\s\S]*SMTP_URL[\s\S]*LIVEKIT/);
    const good = preflight({ ...baseEnv, production: true, host: '127.0.0.1', appUrl: 'https://app.example.com', devTools: false, seedDemo: false, databaseUrl: 'postgres://flicky@localhost/flicky',
      smtpUrl: 'smtps://u:p@smtp.example.com', mailFrom: 'Flicky <hello@example.com>', secret: 'x'.repeat(64), trustProxy: '127.0.0.1',
      livekit: { url: 'wss://live.example.com', key: 'k', secret: 's' }, stripe: { secret: 'sk_live_x', webhookSecret: 'whsec_x' }, anthropicKey: 'a' });
    expect(good.errors).toEqual([]);
    expect(preflight({ ...baseEnv, production: false, host: '127.0.0.1', appUrl: 'http://localhost:5320', devTools: true, seedDemo: true }).errors).toEqual([]);
  });
});
