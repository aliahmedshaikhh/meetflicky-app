/* The rules engine (Phase B1, approach B agreed with Hassan on 11 Dec 2026).
   The prototype's rules (mock/*.js, the same code the 412 unit tests check) run here on the server, in one sandbox, on
   data loaded from Postgres. For each API call the engine:
     1. waits its turn (one call at a time, so no two calls change the same data at once),
     2. hands the sandbox the caller's session and device from the server's cookies (never from the browser),
     3. runs the function, which checks permissions exactly as the mock did,
     4. writes every changed record back to Postgres before answering,
     5. turns what the mock only pretended to do into real actions: codes are emailed instead of returned, and a
        session the rules start (a parent finishing sign-up) becomes a real sign-in cookie.
   Later phases move areas out of here into their own tables and services. */
import { makeSandbox } from './lib/sandbox.js';
import { makeFlick } from './flick.js';
import { toObj } from './lib/store.js';
import { hmac, encrypt, decrypt } from './lib/crypto.js';
import { ApiError, E } from './lib/errors.js';
import { makeEmails } from './emails.js';

const DB_KEY = 'flicky-mock-db', SES_KEY = 'flicky-mock-session', DEV_KEY = 'flicky-device';
const CORE = ['families', 'users', 'squads', 'schools', 'children'];   /* write order (children last: they need their family) */
const SEP = '\u0001';

/* Functions the browser may never call: prototype shortcuts. Test payments are allowed only with DEV_TOOLS on until
   Phase B4 brings the payment provider. */
/* Prototype functions the server replaces: rooms run in server/live.js (over the WebSocket), media in server/media.js. */
const BLOCKED = new Set(['auth.mockAs', 'live.join', 'juniors.join', 'live.host', 'live.leave']);
const DEV_ONLY = /^(confirmMock|mockProviderInfo)/;

/* Removes the mock's test-only fields (mockCode, mockToken, mockDecline…) from anything sent to a browser. */
const stripMock = v => {
  if (Array.isArray(v)) return v.map(stripMock);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (!/^mock[A-Z]/.test(k)) o[k] = stripMock(x); return o; }
  return v;
};

export async function makeEngine({ db, store, mailer, env, log, flickClient = null }) {
  /* ---------- the sandbox's storage: session, device and data come from here ---------- */
  let cur = null, initial = null;
  const other = new Map(), LIVE = 'flicky-live:', liveDirty = new Set();
  const storage = {
    getItem: k => {
      if (k === SES_KEY) return cur?.session ? JSON.stringify(cur.session) : null;
      if (k === DEV_KEY) return JSON.stringify(cur?.device || 'server');
      if (k === DB_KEY) { const s = initial; initial = null; return s; }
      return other.has(k) ? other.get(k) : null;
    },
    setItem: (k, v) => {
      if (k === SES_KEY) { if (cur) cur.newSession = JSON.parse(v); return; }
      if (k === DB_KEY || k === DEV_KEY) return;
      other.set(k, String(v));
      if (k.startsWith(LIVE)) liveDirty.add(k);
    },
    removeItem: k => { if (k === SES_KEY) { if (cur) cur.newSession = null; return; } other.delete(k); if (k.startsWith(LIVE)) liveDirty.add(k); },
    key: i => [...other.keys()][i] ?? null,
    get length() { return other.size; },
  };

  /* ---------- load the data ---------- */
  const doc = { version: 1 };
  for (const t of CORE) {
    doc[t] = {};
    for (const row of await db.all(`select * from ${t}`)) {
      const o = toObj(t, row);
      if (t === 'families') o.code = row.code_enc ? decrypt(row.code_enc) : null;
      doc[t][o.id] = o;
    }
  }
  const recs = await db.all('select collection, id, data from records order by collection, id');
  for (const r of recs) {
    if (r.id === '_') doc[r.collection] = r.data;
    else (doc[r.collection] = doc[r.collection] && !Array.isArray(doc[r.collection]) && typeof doc[r.collection] === 'object' ? doc[r.collection] : {})[r.id] = r.data;
  }
  doc.configPatch = (await db.one('select patch from config where id = 1'))?.patch || {};
  for (const r of await db.all('select id, state from live_rooms')) other.set(LIVE + r.id, JSON.stringify(r.state));
  initial = JSON.stringify(doc);

  const loaded = JSON.parse(JSON.stringify(doc));
  const { F, M, win } = makeSandbox(storage);
  M.serverMode = true;
  /* The mock re-read its data from storage in case another tab had changed it. Here the data in memory is the only copy. */
  M.reload = () => M.db();
  if (!doc.seeded) { doc.seeded = M.seeds.map(([n]) => n); initial = JSON.stringify(doc); }   /* first seeded by B0: every seed already ran */
  M.db();                                   /* reads `initial`, applies any new seeds */

  /* ---------- Flick with Claude (Phase B3, server/flick.js) ----------
     The rooms and the parents' practice call M.flick.judge, and the room's hooks, synchronously. Each returns the AI's
     answer when the server already has it (asked ahead, see prefetch below and server/live.js), merged under the rules'
     limits; otherwise the rules decide, exactly as in the prototype. */
  const Eng = win.FlickyLive;
  const flick = makeFlick({ getCfg: () => M.CONFIG, rules: Eng.flick, client: flickClient, apiKey: env?.anthropicKey, log: { warn: (o, m) => log?.warn?.(m, o) } });
  /* With credentials the AI is on unless staff switched it off in config. */
  if (flick.available && M.db().configPatch?.features?.flickAI === undefined) M.CONFIG.features.flickAI = true;
  let recording = null, evalRun = null;                     /* a dry run collects the calls instead of answering them */
  /* the AI's verdict on a line, under the rules' limits (the room's verdictFor applies the same limits again) */
  const merged = (input, ai) => {
    const cfg = M.CONFIG, rules = Eng.flick.judge(input, cfg);
    if (!ai || rules.safety?.hidden) return rules;
    let v = { ...Eng.flick.clean(ai, cfg), safety: rules.safety };
    v.sparks = Eng.flick.points(v, input.side, cfg);
    const safety = Eng.mergeSafety(rules.safety, ai.safety, cfg);   /* the AI may only add a flag */
    if (safety !== rules.safety) {
      v = { ...v, safety };
      if (safety.hidden) v = { ...v, rubric: 'hidden', reason: false, example: false, fairHearing: false, sparks: 0, character: null, feedback: Eng.flick.safetyMessage(safety, cfg), followUp: '' };
    }
    return v;
  };
  M.flick.judge = input => {
    if (recording) { recording.push(['judge', input]); return Eng.flick.judge(input, M.CONFIG); }
    return merged(input, flick.on() ? flick.peek('judge', input) : null);
  };
  Eng.hooks.review = input => (flick.on() ? flick.peek('review', input) : null);
  Eng.hooks.checkCatch = input => (flick.on() ? flick.peek('checkCatch', input) : null);
  /* API calls that judge a line but change nothing: run once to see what they ask, ask the AI, then run for real. */
  const AI_PURE = new Set(['familyMode.judge']);

  /* ---------- write changes back ---------- */
  let last = new Map();
  const snapshot = (data = M.db()) => {
    const now = new Map();
    for (const [coll, val] of Object.entries(data)) {
      if (coll === 'configPatch') { now.set(`config${SEP}patch`, JSON.stringify(val ?? {})); continue; }
      if (CORE.includes(coll) || (val && typeof val === 'object' && !Array.isArray(val))) for (const [id, v] of Object.entries(val || {})) now.set(`${coll}${SEP}${id}`, JSON.stringify(v ?? null));
      else now.set(`${coll}${SEP}_`, JSON.stringify(val ?? null));
    }
    return now;
  };
  const persist = async () => {
    if (liveDirty.size) {
      const keys = [...liveDirty]; liveDirty.clear();
      for (const k of keys) { const v = other.get(k), id = k.slice(LIVE.length); if (v == null) await db.q('delete from live_rooms where id = $1', [id]); else await db.q('insert into live_rooms (id, state, updated_at) values ($1, $2, $3) on conflict (id) do update set state = excluded.state, updated_at = excluded.updated_at', [id, v, Date.now()]); }
    }
    const now = snapshot(), changed = [], gone = [];
    for (const [k, v] of now) if (last.get(k) !== v) changed.push(k);
    for (const k of last.keys()) if (!now.has(k)) gone.push(k);
    if (!changed.length && !gone.length) return;
    const rank = k => { const i = CORE.indexOf(k.split(SEP)[0]); return i < 0 ? 99 : i; };
    changed.sort((a, b) => rank(a) - rank(b)); gone.sort((a, b) => rank(b) - rank(a));
    await db.tx(async t => {
      for (const k of gone) {
        const [coll, id] = k.split(SEP);
        if (CORE.includes(coll)) await t.q(`delete from ${coll} where id = $1`, [id]);
        else await t.q('delete from records where collection = $1 and id = $2', [coll, id]);
      }
      for (const k of changed) {
        const [coll, id] = k.split(SEP), v = JSON.parse(now.get(k));
        if (coll === 'config') { await t.q('update config set patch = $1, updated_at = $2 where id = 1', [JSON.stringify(v), Date.now()]); continue; }
        if (CORE.includes(coll)) {
          const { code, ...rest } = v || {};
          await store.put(coll, { ...rest, id }, t);
          if (coll === 'families') await t.q('update families set code_hash = $1, code_enc = $2 where id = $3', code ? [hmac(code), encrypt(code), id] : [null, null, id]);
        } else await t.q('insert into records (collection, id, data) values ($1, $2, $3) on conflict (collection, id) do update set data = excluded.data', [coll, id, JSON.stringify(v)]);
      }
    });
    last = now;
  };
  /* What Postgres holds now; anything the load changed (new seeds, the B0 data's missing seed list) is saved at once. */
  last = snapshot(loaded);
  await persist();

  /* ---------- emails (Phase B5) ----------
     The rules put what to send in db.outbox (M.mail); mock/emails.js says who gets it and what goes in it; server/emails.js
     writes it in each reader's language. New safety records at high or urgent priority also email safeguarding staff. */
  const emails = makeEmails({ mailer, appUrl: env?.appUrl || 'http://localhost:5320', log });
  const sendLetters = letters => emails.send(letters, M.fullConfig().emails || {});
  const urgent = r => r.severity === 'high' || ['high', 'urgent'].includes(r.priority);
  let outboxSeen = new Set((M.db().outbox || []).map(o => o.id));
  let safetySeen = new Set((M.db().safety || []).map(o => o.id));
  const relayOutbox = async () => {
    const letters = [];
    for (const item of M.db().outbox || []) {
      if (!item.id || outboxSeen.has(item.id)) continue;
      outboxSeen.add(item.id);
      if (['signup_code', 'confirm_code'].includes(item.kind)) continue;   /* sent by the hooks below, with the code */
      letters.push(...M.emailsFor(item));
    }
    for (const r of M.db().safety || []) {
      if (!r.id || safetySeen.has(r.id)) continue;
      safetySeen.add(r.id);
      if (urgent(r)) letters.push(...M.emailsFor({ kind: 'safety_flag', ref: r.ref, priority: r.priority || r.severity, category: r.category }));
    }
    if (letters.length) await sendLetters(letters);
  };
  const HOOKS = {
    'family.signUp': async out => { if (out?.mockCode) await sendLetters(M.emailsFor({ kind: 'signup_code', signupId: out.id, code: out.mockCode })); },
    'family.resendSignUpCode': async out => HOOKS['family.signUp'](out),
    'auth.sendCode': async (out, s) => { if (out?.mockCode) await sendLetters(M.emailsFor({ kind: 'confirm_code', userId: s.userId, code: out.mockCode })); },
  };

  /* ---------- calls ---------- */
  let queue = Promise.resolve();
  const lock = fn => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };
  const toApiError = e => {
    if (e && e.name === 'ApiError' && typeof e.code === 'string') { const { name, message, code, stack, ...extra } = e; void name; void stack; return new ApiError(code, message, JSON.parse(JSON.stringify(extra))); }
    return e;
  };
  const api = () => F.api;

  const engine = {
    has: (ns, fn) => {
      const name = `${ns}.${fn}`;
      if (BLOCKED.has(name) || (DEV_ONLY.test(fn) && !env.devTools)) return false;
      const n = api()[ns]; return !!n && Object.hasOwn(n, fn) && typeof n[fn] === 'function';
    },
    /* ctx: the server context (session from the cookie). -> the function's result, safe to send to the browser */
    call: async (ctx, ns, fn, args) => {
      if (AI_PURE.has(`${ns}.${fn}`) && flick.on()) {
        const asks = await lock(async () => {
          cur = { session: ctx.s ? Object.fromEntries(Object.entries(ctx.s).filter(([k]) => !k.startsWith('_'))) : null, device: ctx.device, newSession: undefined };
          recording = [];
          try { await api()[ns][fn](...JSON.parse(JSON.stringify(args ?? []))); } catch { /* the real call reports it */ }
          const r = recording; recording = null; cur = null; return r;
        });
        await flick.prefetchAll(asks);
      }
      return engine.callNow(ctx, ns, fn, args);
    },
    callNow: (ctx, ns, fn, args) => lock(async () => {
      cur = { session: ctx.s ? Object.fromEntries(Object.entries(ctx.s).filter(([k]) => !k.startsWith('_'))) : null, device: ctx.device, newSession: undefined };
      const hadSession = cur.session;
      let out, err;
      try { out = await api()[ns][fn](...JSON.parse(JSON.stringify(args ?? []))); } catch (e) { err = toApiError(e); }
      const newSession = cur.newSession;
      cur = null;
      try { await persist(); await relayOutbox(); } catch (e) { log?.error(e); throw E('unavailable', 'Could not save'); }
      if (err) throw err;
      if (HOOKS[`${ns}.${fn}`]) await HOOKS[`${ns}.${fn}`](out, hadSession || {});
      /* A session the rules started or ended becomes the real cookie. */
      if (newSession !== undefined) { if (newSession) await ctx.signIn(newSession, newSession.role === 'child' ? 7 : 30); else await ctx.signOut(); }
      return stripMock(out === undefined ? null : JSON.parse(JSON.stringify(out)));
    }),
    /* Scheduled work the mock only did when someone opened a page: deletions after the cooling-off period, gifts that
       start or end. Runs every few minutes (app.js) and on start. */
    runJobs: () => lock(async () => { cur = { session: null, device: 'server', newSession: undefined }; try { M.runDataJobs?.(); M.runGiftJobs?.(); M.runBillingJobs?.(); M.runVoteJobs?.(); M.runWaitlistJobs?.(); } finally { cur = null; } await persist(); await relayOutbox(); }),
    /* Runs fn inside the sandbox, in turn with API calls, as `session` (or as the server), then saves. For live rooms. */
    exec: (fn, session = null) => lock(async () => {
      cur = { session, device: 'server', newSession: undefined };
      let out, err;
      try { out = await fn(M, F); } catch (e) { err = toApiError(e); }
      cur = null;
      await persist(); await relayOutbox();
      if (err) throw err;
      return out;
    }),
    /* Phase B5: Saturday reports. What is due is worked out by the rules; Claude writes the two personal lines outside
       the rules' turn (it can take seconds); the report is then written, with the templates when Claude didn't answer. */
    runWeekly: async (now = Date.now()) => {
      const due = await engine.exec(M => M.weeklyDue(now));
      for (const item of due) {
        const notes = flick.on() ? await flick.ask('weekly', item.input) : null;
        await engine.exec(M => M.writeWeekly(item, notes));
      }
      return due.length;
    },
    flick, Eng,
    /* Phase B4: with Stripe on, renewals, retries and refunds wait for the server to charge (server/payments.js). */
    setPaymentsDeferred: v => { if (M.payments) M.payments.deferred = !!v; },
    /* Flick's evaluation set through Claude (admin.runFlickEval). Stores the summary in db.flickAiQuality. */
    runFlickEvalAi: async () => {
      if (!flick.on()) throw E('unavailable', 'Flick’s AI is off: add ANTHROPIC_API_KEY to .env and switch on features.flickAI');
      if (evalRun) return { started: false, running: true };
      const EV = M.flickEval, sets = { main: EV.SAMPLES, holdout: EV.HOLDOUT }, asks = [];
      for (const set of Object.values(sets)) EV.run(i => { asks.push(i); return Eng.flick.judge(i, M.CONFIG); }, M.CONFIG, set);
      evalRun = (async () => {
        const got = new Map(), key = i => JSON.stringify(i);
        let next = 0;
        await Promise.all(Array.from({ length: 4 }, async () => { while (next < asks.length) { const a = asks[next++]; got.set(key(a), await flick.ask('judge', a)); } }));
        const judge = i => merged(i, got.get(key(i)) || null), answered = [...got.values()].filter(Boolean).length;
        await engine.exec(() => {
          const s = EV.run(judge, M.CONFIG, sets.main), h = EV.run(judge, M.CONFIG, sets.holdout);
          M.db().flickAiQuality = { ...s, misses: s.misses.slice(0, 20), holdout: { samples: h.samples, accuracy: h.accuracy, safety: h.safety, passed: h.passed },
            model: M.CONFIG.flick.model, asked: asks.length, sent: asks.filter(a => !Eng.flick.safety(a.text, M.CONFIG).hidden).length, answered, at: Date.now() };   /* lines the rules hide are never sent */
        });
      })().catch(e => log?.error?.(e)).finally(() => { evalRun = null; });
      return { started: true, samples: asks.length };
    },
    /* Server-side jobs and tests read the data through here. */
    data: () => M.db(),
    M, F,
  };
  return engine;
}
