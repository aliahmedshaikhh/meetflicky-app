/* Phase B5: real emails in three languages, the Saturday weekly report, private files (signed consent forms, data
   exports) and the scheduled jobs (question votes, the waiting list). Claude is played by a stand-in. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { server, client, signUp, codeFromEmail, fakeClaude } from './helpers.js';
import { makeEmails } from '../../server/emails.js';

let script = () => null;
const claude = fakeClaude((kind, input, body) => script(kind, input, body));
let app, engine, M;
beforeAll(async () => { app = await server({ flickClient: claude }); engine = app.flicky.engine; M = engine.M; });
afterAll(() => app.close());
beforeEach(() => { claude.calls.length = 0; M.CONFIG.features.flickAI = true; });

const mails = to => app.flicky.db.all('select * from outbox where lower(to_email) = lower($1) order by id desc', [to]);
const PDF = Buffer.from('%PDF-1.4\n% made-up signed form for a test\n%%EOF\n');

describe('emails', () => {
  it('sign-up codes use the wording in config, not a data dump', async () => {
    const c = client(app, '10.5.0.1');
    const { email } = await signUp(c, { method: 'signed_form' });
    const [m] = await mails(email);
    expect(m.subject).toBe('Your Flicky code');
    expect(m.body).toMatch(/Your code to confirm your email for Flicky is \d{6}/);
    expect(m.body).toContain('You get this email because you have a Flicky account');
    const dumps = await app.flicky.db.all("select id from outbox where body like '%Phase B5%' or body like '%{\"%'");
    expect(dumps).toEqual([]);
  });

  it('a parent who reads French gets the email in French', async () => {
    await engine.exec(M => { M.db().users.u_wei.language = 'fr'; M.mail('report_ready', { childId: 'c_maya' }); });
    const [m] = await mails('wei.chen@family.example');
    await engine.exec(M => { M.db().users.u_wei.language = 'en'; });
    expect(m.subject).toBe('Le bilan Flicky de la semaine de Maya');
    expect(m.body).toContain('Lisez-le dans l’appli parents');
    expect(m.link).toMatch(/\/parent\/#reports$/);
  });

  it('report emails respect the parent’s notification setting', async () => {
    const before = (await mails('wei.chen@family.example')).length;
    await engine.exec(M => { M.db().users.u_wei.notify = { ...M.db().users.u_wei.notify, reports: false }; M.mail('report_ready', { childId: 'c_maya' }); });
    expect((await mails('wei.chen@family.example')).length).toBe(before);
    await engine.exec(M => { M.db().users.u_wei.notify.reports = true; });
  });

  it('writes Arabic with Latin digits, money and dates in the reader’s zone', () => {
    const e = makeEmails({ mailer: { send: async () => {} }, appUrl: 'https://flicky.test/' });
    const m = e.render({ to: 'a@family.example', lang: 'ar', tz: 'Asia/Dubai', kind: 'payment_receipt', vars: { amount: { money: [149, 'AED'] }, date: { date: Date.UTC(2026, 11, 5, 22) }, ref: 'R-1' }, link: '/account/#billing' }, M.fullConfig().emails);
    expect(m.subject).toBe('إيصال فليكي R-1');
    expect(m.text).toContain('149');
    expect(m.text).toMatch(/6/);                       /* 22:00 UTC on the 5th is the 6th in Dubai */
    expect(m.link).toBe('https://flicky.test/account/#billing');
  });

  it('an urgent safety flag emails safeguarding staff, without the child’s name', async () => {
    await engine.exec(M => { M.db().safety.unshift({ id: 'sf_b5test', ref: 'SF-B5TEST', at: Date.now(), priority: 'urgent', category: 'upset', childId: 'c_maya', childName: 'Maya', text: 'made up', status: 'open' }); });
    const [m] = await mails('safety@flicky.example');
    expect(m.subject).toContain('SF-B5TEST');
    expect(m.body).not.toContain('Maya');
    expect(m.link).toMatch(/\/portal\/#safety$/);
    expect(await mails('support@flicky.example')).not.toContainEqual(expect.objectContaining({ subject: m.subject }));
  });
});

describe('the Saturday weekly report', () => {
  const week = (at, extra = {}) => engine.exec(M => {
    const db = M.db(); db.weeklyDone = { ...(db.weeklyDone || {}), c_maya: 0 }; db.sessionScores = db.sessionScores || {};
    db.sessionScores.c_maya = [{ sessionId: `s_b5_${at}`, at: at - 2 * 864e5, kind: 'squad', logic: 6, character: 2, characterPoints: { fairness: 2 }, side: 'yes', question: 'Should homework be banned?',
      best: 'No, because practising helps, for example my spelling got better.', bestPoints: 3, reasons: 3, examples: 1, changedMind: false, steelmen: 1, caught: 0, stepFrom: 4, stepTo: 3, squadId: 'orion', ...extra }];
  });
  const dueAt = () => { const tz = M.db().users.u_wei.tz; return M.reportTime(Date.now(), tz); };

  it('falls on Saturday at 09:00 in the family’s time zone', () => {
    const at = M.reportTime(Date.UTC(2026, 11, 10, 12), 'Asia/Dubai');      /* Thursday 10 Dec */
    expect(new Date(at).toISOString()).toBe('2026-12-05T05:00:00.000Z');   /* Saturday 5 Dec, 09:00 in Dubai */
    expect(new Date(M.reportTime(Date.UTC(2026, 11, 12, 5, 30), 'Asia/Dubai')).toISOString()).toBe('2026-12-12T05:00:00.000Z');
  });

  it('Claude writes the two personal lines; the rest comes from the week’s sessions', async () => {
    const at = dueAt(); await week(at);
    script = kind => kind === 'weekly' ? { workedOn: 'Backing reasons with examples', flickNote: '{name} backed a reason with a real example. Next week, try one for the other side.' } : null;
    await engine.runWeekly(at + 36e5);
    const call = claude.calls.find(x => x.kind === 'weekly');
    expect(call.input).not.toHaveProperty('name');
    expect(JSON.stringify(call.input)).not.toContain('Maya');
    const r = M.db().reports.filter(x => x.childId === 'c_maya' && x.source === 'flick').at(-1);
    expect(r).toMatchObject({ ai: true, workedOn: 'Backing reasons with examples', logicDelta: 6, step: { from: 4, to: 3 }, attended: 1 });
    expect(r.flickNote).toBe('Maya backed a reason with a real example. Next week, try one for the other side.');
    expect(r.bestReason).toContain('spelling');
    const [m] = await mails('wei.chen@family.example');
    expect(m.subject).toBe('Maya’s weekly Flicky report');
    /* once a week only */
    expect(await engine.runWeekly(at + 2 * 36e5)).toBe(0);
  });

  it('uses the template when Claude fails, and when its line breaks a safety rule', async () => {
    for (const s of [() => { throw new Error('down'); }, () => ({ workedOn: 'Listening', flickNote: 'Email me at someone@example.com about {name}.' })]) {
      const at = dueAt(); await week(at); script = s;
      await engine.runWeekly(at + 36e5);
      const r = M.db().reports.filter(x => x.childId === 'c_maya' && x.source === 'flick').at(-1);
      expect(r.ai).toBe(false);
      expect(r.flickNote).toMatch(/^Maya gave 3 reasons this week and backed 1 with an example\./);
      expect(r.flickNote).not.toContain('@');
    }
  });

  it('no session that week, no report', async () => {
    const at = dueAt();
    await engine.exec(M => { M.db().weeklyDone.c_maya = 0; (M.db().sessionScores = M.db().sessionScores || {}).c_maya = []; });
    const n = M.db().reports.length;
    await engine.runWeekly(at + 36e5);
    expect(M.db().reports.length).toBe(n);
  });
});

describe('private files', () => {
  it('a signed consent form is uploaded, kept private and opened by safeguarding through a short link', async () => {
    const c = client(app, '10.5.1.1');
    const { su } = await signUp(c, { method: 'signed_form' });
    const up = (cl, body, type = 'application/pdf') => cl.raw('POST', `/files/consent/${su.id}`, { payload: body, headers: { 'x-flicky': '1', 'content-type': type, 'x-file-name': 'signed%20form.pdf' } });
    expect((await up(client(app, '10.5.1.2'), PDF)).statusCode).toBe(404);              /* another browser */
    expect((await up(c, Buffer.from('not really a pdf'))).statusCode).toBe(400);        /* the bytes must match the type */
    const r = await up(c, PDF); expect(r.statusCode).toBe(200);
    const { fileId } = r.json().data;
    expect((await c.fails('family.verifyConsent', su.id, { method: 'signed_form', signature: 'Ada Lovelace', form: { name: 'x.pdf' } })).field).toBe('form');
    const done = await c.call('family.verifyConsent', su.id, { method: 'signed_form', signature: 'Ada Lovelace', form: { name: 'whatever.pdf', fileId } });
    expect(done.status).toBe('review');

    const sup = client(app, '10.5.1.3'); await sup.emailSignIn('support@flicky.example');
    expect((await sup.fails('admin.consentForm', su.id)).code).toBe('forbidden');
    const safe = client(app, '10.5.1.4'); await safe.emailSignIn('safety@flicky.example');
    const f = await safe.call('admin.consentForm', su.id);
    expect(f.fileName).toBe('signed form.pdf');
    expect(f.url).toMatch(/^\/files\/file_\w+\?e=\d+&s=/);
    const got = await safe.raw('GET', f.url);
    expect(got.statusCode).toBe(200);
    expect(got.headers['cache-control']).toContain('no-store');
    expect(Buffer.from(got.rawPayload).equals(PDF)).toBe(true);
    expect((await safe.raw('GET', f.url.replace(/s=./, 's=X'))).statusCode).toBe(404);
    expect((await safe.raw('GET', f.url.replace(/e=\d+/, `e=${Date.now() - 1000}`))).statusCode).toBe(404);
    expect(M.db().audit.find(a => a.action === 'consent.viewForm')).toBeTruthy();
    expect((await app.flicky.db.one('select size, owner from files where id = $1', [fileId]))).toEqual({ size: PDF.length, owner: su.id });
  });

  it('a data export is a private link, emailed, that stops working after its date', async () => {
    const c = client(app, '10.5.2.1');
    const { finish, email } = await signUp(c); await finish();
    await c.call('auth.sendCode', { purpose: 'export' }); await c.call('auth.confirmCode', await codeFromEmail(c, email));
    const x = await c.call('family.exportPackage');
    expect(x).not.toHaveProperty('data');
    expect(x.emailed).toBe(true);
    const got = await c.raw('GET', x.url);
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-disposition']).toMatch(/^attachment; filename="flicky-data-/);
    expect(JSON.parse(got.body).readme).toContain('Everything Flicky keeps');
    const [m] = await mails(email);
    expect(m.subject).toBe('Your Flicky data is ready');
    expect(m.link).toContain(x.url);
    await app.flicky.db.q('update files set expires_at = $1 where kind = $2', [Date.now() - 1, 'export']);
    expect((await c.raw('GET', x.url)).statusCode).toBe(404);
    await app.flicky.files.sweep();
    expect(await app.flicky.db.all("select id from files where kind = 'export'")).toEqual([]);
  });
});

describe('scheduled jobs', () => {
  it('closes question votes that are due', async () => {
    await engine.exec(M => { const sl = M.db().questionShortlist.orion; sl.closed = false; sl.closesAt = Date.now() - 1000; });
    await engine.runJobs();
    const sl = M.db().questionShortlist.orion;
    expect(sl.closed).toBe(true);
    expect(M.db().squadQuestion.orion.key).toBe(sl.winner);
  });

  it('places a waiting child when a squad fits and emails the family', async () => {
    const c = client(app, '10.5.3.1');
    const { finish, email } = await signUp(c, { kids: [{ firstName: 'Noor', ageBand: '8-10' }] });
    await finish();
    const kid = Object.values(M.db().children).find(k => k.firstName === 'Noor' && !k.squadId);
    await engine.exec(M => { const db = M.db(); for (const w of db.waitlist) if (w.childId !== kid.id && w.status === 'waiting') w.status = 'paused-for-test';
      db.squads.comet_b5 = { id: 'comet_b5', name: 'Comet', colour: '#3a7bd5', ageBand: '8-10', type: 'playground', tz: 'Asia/Dubai', language: 'en', days: [1, 3], time: '17:00', max: 12 }; });
    await engine.runJobs();
    const w = M.db().waitlist.find(x => x.childId === kid.id);
    expect(w.status).toBe('placed');
    expect(M.db().children[kid.id].squadId).toBe(w.squadId);
    const [m] = await mails(email);
    expect(m.subject).toBe('A squad place is ready for Noor');
  });
});
