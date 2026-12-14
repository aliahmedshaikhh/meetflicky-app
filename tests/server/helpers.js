/* A test server on an in-memory database, and a browser-like client with its own cookie jar. */
import { buildApp } from '../../server/app.js';
import WebSocket from 'ws';
import pg from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { totpAt } from '../../server/lib/crypto.js';

/* With FLICKY_TEST_PG=1 (npm run test:server:pg) every test server gets its own database on a real PostgreSQL 16
   (tests/server/pg-global.js); otherwise the built-in PGlite in memory. */
export async function server(opts = {}) {
  const base = process.env.FLICKY_TEST_PG_URL;
  if (!base) return buildApp({ memory: true, ...opts });
  const name = `t_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Client({ connectionString: base }); await admin.connect(); await admin.query(`create database ${name}`); await admin.end();
  const dataDir = opts.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'flicky-pgtest-'));
  return buildApp({ ...opts, memory: false, dataDir, databaseUrl: base.replace(/\/[^/]*$/, `/${name}`) });
}

export function client(app, ip = '10.0.0.1') {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const keep = r => { for (const c of [].concat(r.headers['set-cookie'] || [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar[k] = v; else delete jar[k]; } return r; };
  const c = {
    jar,
    raw: async (method, url, opts = {}) => keep(await app.inject({ method, url, remoteAddress: ip, ...opts, headers: { cookie: cookie(), ...(opts.headers || {}) } })),
    /* -> data, or throws { code, ...extra } like the browser client */
    call: async (name, ...args) => {
      const [ns, fn] = name.split('.');
      const r = await c.raw('POST', `/api/${ns}/${fn}`, { payload: { args }, headers: { 'x-flicky': '1' } });
      const body = r.json();
      if (body.error) throw Object.assign(new Error(body.error.message), body.error, { status: r.statusCode });
      return body.data;
    },
    fails: async (name, ...args) => { try { await c.call(name, ...args); } catch (e) { return e; } throw new Error(`${name} should have failed`); },
    /* Signs in through the real email-link flow, reading the link from the outbox like a person would. */
    emailSignIn: async (email, { code } = {}) => {
      app.flicky.limits.reset();   /* test set-up signs the same people in many times; rate limits have their own tests */
      await c.call('auth.emailLink', email);
      const mail = (await c.raw('GET', `/dev/outbox/latest?to=${encodeURIComponent(email)}`)).json();
      const tok = new URL(mail.link).searchParams.get('link');
      const r = await c.call('auth.verifyLink', tok);
      if (!r?.needs2fa) return r;
      const secret = (await app.flicky.db.one('select totp_secret from users where lower(email) = lower($1)', [email])).totp_secret;
      return c.call('auth.verify2fa', r.challenge, code ?? totpAt(secret));
    },
    childSignIn: (childId = 'c_maya', code = '246810') => c.call('auth.childSignIn', code, childId),
  };
  return c;
}

/* The 6-digit code in the newest email to an address. */
export async function codeFromEmail(c, to) {
  const r = await c.raw('GET', '/dev/outbox');
  const all = r.body.split('<section class="mail">').slice(1).find(x => x.includes(`To ${to}`));
  return all?.match(/\b(\d{6})\b/)?.[1] || null;
}

/* A complete sign-up through the real steps. -> { signup, finish } */
export async function signUp(c, { email = `p${Math.random().toString(36).slice(2, 8)}@family.example`, method = 'card_check', kids = [{ firstName: 'Zoe', ageBand: '8-10' }], plan = 'playground' } = {}) {
  const cfg = await c.call('config.get');
  const su = await c.call('family.signUp', { idempotencyKey: `key-${Math.random().toString(36).slice(2, 12)}`, parent: { firstName: 'Ada', email }, plan, tz: 'Asia/Dubai', language: 'en',
    children: kids.map(k => ({ language: 'en', wait: true, ...k })), consent: { version: cfg.policy.version, agreed: cfg.consent.items } });
  const code = await codeFromEmail(c, email);
  await c.call('family.confirmSignUpEmail', su.id, code);
  if (method === 'card_check') { await c.call('family.verifyConsent', su.id, { method }); await c.call('family.confirmMockCardCheck', su.id); }
  return { su, email, finish: () => c.call('family.finishSignUp', su.id) };
}

/* A browser in a live room over the real WebSocket: its messages, and next(test) to wait for one. */
export const liveSocket = (base, c, { origin = `http://${base}` } = {}) => new Promise((resolve, reject) => {
  const cookie = Object.entries(c?.jar || {}).map(([k, v]) => `${k}=${v}`).join('; ');
  const ws = new WebSocket(`ws://${base}/live/ws`, { headers: { cookie, origin, host: base } });
  const msgs = [], waiters = [];
  ws.on('message', d => { const m = JSON.parse(String(d)); msgs.push(m); for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.done(m); } });
  let req = 0;
  const p = {
    ws, msgs,
    send: m => ws.send(JSON.stringify(m)),
    next: (test, ms = 8000) => new Promise((res, rej) => { const hit = msgs.find(test); if (hit) return res(hit); const t = setTimeout(() => rej(new Error('timed out waiting')), ms); waiters.push({ test, done: m => { clearTimeout(t); res(m); } }); }),
    /* sends a room command and waits for its answer -> the ack */
    cmd: async (cmd, ms) => { const r = ++req; ws.send(JSON.stringify({ k: 'cmd', req: r, cmd })); return p.next(x => x.k === 'ack' && x.req === r, ms); },
    closed: new Promise(res => ws.on('close', code => res(code))),
  };
  ws.on('open', () => resolve(p)); ws.on('error', reject);
});

/* A stand-in for the Anthropic client: answer(kind, body) -> the reply object (or throws). Records every request. */
export function fakeClaude(answer) {
  const calls = [];
  const kindOf = body => { const sys = body.system?.[0]?.text || ''; return sys.includes('has challenged') ? 'review' : sys.includes('picked an') ? 'checkCatch' : sys.includes('weekly report') ? 'weekly' : 'judge'; };
  return {
    calls,
    beta: { messages: { create: async (body, opts) => {
      const kind = kindOf(body); calls.push({ kind, body, opts, input: JSON.parse(body.messages[0].content) });
      const out = await answer(kind, JSON.parse(body.messages[0].content), body);
      if (out && out.stop_reason) return out;
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }] };
    } } },
  };
}
