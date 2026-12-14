/* The mock backend. It implements the Flicky API (API-CONTRACT.md) in the browser, on made-up data, so every app works
   with no server. It also acts out the permission rules the real backend must enforce (row-level security): a call
   from the wrong role throws 'forbidden', exactly as the real one should. The backend team does not ship this file.

   Data lives in localStorage 'flicky-mock-db' (one JSON object) and the session in 'flicky-mock-session'.
   Flicky.mock.reset() puts the made-up data back. App files (mock/<app>.js) add their own functions with
   Flicky.mock.extend('<namespace>', { fn }) and their own data with Flicky.mock.seed(db => …). */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const M = F.mock = F.mock || { seeds: [] };
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const DB_KEY = 'flicky-mock-db', SES_KEY = 'flicky-mock-session';
const ls = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: data lasts this page */ } },
  del: k => { try { localStorage.removeItem(k); } catch (e) { /* fine */ } },
};
const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
const id = p => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const day = 864e5;

/* ---------- store ---------- */
let mem = null;
const applySeeds = db => { db.seeded = db.seeded || []; let n = 0; for (const [name, fn] of M.seeds) if (!db.seeded.includes(name)) { fn(db); db.seeded.push(name); n++; } return n; };
M.db = () => { if (!mem) { mem = ls.get(DB_KEY); if (!mem || mem.version !== 1) mem = M.base(); if (applySeeds(mem) || !ls.get(DB_KEY)) ls.set(DB_KEY, mem); } return mem; };
M.save = () => ls.set(DB_KEY, mem);
/* Forget the copy in memory so the next M.db() reads storage again. Another tab (or the live-session host) may have saved. */
M.reload = () => { mem = null; return M.db(); };
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('storage', e => { if (e.key === DB_KEY) mem = null; });
M.reset = () => { ls.del(DB_KEY); ls.del(SES_KEY); try { sessionStorage.removeItem(SES_KEY); Object.keys(localStorage).filter(k => k.startsWith('flicky-live:')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* fine */ } mem = null; M.db(); };
/* A short wait so the apps are built for a real network from day one. */
const wait = (v, ms = 60) => new Promise(r => setTimeout(() => r(clone(v)), ms));
M.wait = wait;
M.id = id;

/* ---------- session and permission checks (the real backend does these in the database) ---------- */
/* Each tab keeps its own sign-in (sessionStorage), so a facilitator tab and child tabs can share a live room.
   A new tab starts as whoever signed in last (localStorage). */
const ss = { get: k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } }, del: k => { try { sessionStorage.removeItem(k); } catch (e) { /* fine */ } } };
M.session = () => ss.get(SES_KEY) || ls.get(SES_KEY);
const setSession = s => { if (s) { ss.set(SES_KEY, s); ls.set(SES_KEY, s); } else { ss.del(SES_KEY); ls.del(SES_KEY); } return s; };
M.need = (...roles) => { const s = M.session(); if (!s) throw E('signed_out'); if (roles.length && !roles.includes(s.role) && !roles.includes(`admin:${s.staffRole}`)) throw E('forbidden'); return s; };
/* Admin sub-roles: owner sees everything. */
M.staff = (...staffRoles) => { const s = M.need('admin'); if (s.staffRole !== 'owner' && !staffRoles.includes(s.staffRole)) throw E('forbidden'); return s; };
/* Only this family's grown-ups, the child themself, or staff. */
M.ownFamily = familyId => { const s = M.need(); if (s.role === 'admin') { if (['owner', 'safeguarding', 'support', 'programme'].includes(s.staffRole)) return s; throw E('forbidden'); } if ((s.role === 'parent' || s.role === 'child') && s.familyId === familyId) return s; throw E('forbidden'); };
M.ownChild = childId => { const c = M.db().children[childId]; if (!c) throw E('not_found'); const s = M.need(); if (s.role === 'child' && s.childId !== childId) throw E('forbidden'); if (s.role === 'facilitator') { const t = M.db().squads[c.squadId]; if (!t || t.facilitatorId !== s.userId) throw E('forbidden'); return { s, c }; } if (s.role !== 'facilitator') M.ownFamily(c.familyId); return { s, c }; };
M.audit = (action, detail) => { const db = M.db(), s = M.session(); (db.audit = db.audit || []).unshift({ id: id('a'), at: Date.now(), by: s?.userId || 'system', role: s?.staffRole || s?.role, action, detail }); M.save(); };

/* A child's name as other children and other families see it: the first name only, trimmed, never a surname.
   If a parent typed more than one word, only the first is shown. Decided 11 Dec 2026 (DECISIONS.md). */
M.publicName = n => String(n ?? '').trim().split(/\s+/)[0] || '';
/* A child's record as each viewer may see it. Other families get the first name and avatar only. */
M.childView = (c, viewer = M.session()) => {
  if (!c) return null;
  const own = viewer && ((viewer.role === 'parent' && viewer.familyId === c.familyId) || (viewer.role === 'child' && viewer.childId === c.id));
  const staff = viewer && (viewer.role === 'admin' || (viewer.role === 'facilitator' && M.db().squads[c.squadId]?.facilitatorId === viewer.userId));
  if (own || staff) { const out = clone(c); if (!own) delete out.likes; return out; }
  return { id: c.id, firstName: M.publicName(c.firstName), colour: c.colour, icon: c.icon || null, world: c.world, kudos: c.kudos || 0 };
};
/* A family record as the caller may see it. Flicky keeps no religion, ethnicity or health fields; any such key left in
   old data is never returned. */
const NEVER = ['religion', 'ethnicity', 'health'];
const familyView = f => { const out = clone(f); for (const k of NEVER) delete out[k]; return out; };

/* ---------- namespaces ---------- */
const A = {
  auth: {
    current: () => wait(M.session(), 0),
    /* Parent or staff email link. The real backend emails a one-time link; the mock returns it so the prototype can "open" it. */
    emailLink: email => {
      const u = Object.values(M.db().users).find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
      const token = id('link'); M.db().pendingLinks = { ...(M.db().pendingLinks || {}), [token]: u ? u.id : `new:${email}` }; M.save();
      return wait({ sent: true, mockToken: token }, 300);
    },
    verifyLink: token => {
      const who = M.db().pendingLinks?.[token]; if (!who) return Promise.reject(E('invalid', 'This link has expired.'));
      delete M.db().pendingLinks[token]; M.save();
      if (who.startsWith('new:')) return wait({ needsSignUp: true, email: who.slice(4) });
      const u = M.db().users[who];
      /* Two-step sign-in: the link alone is not enough. It returns a one-time challenge that verify2fa needs with the code. */
      if (u.twoFactor && u.role !== 'parent') {
        const challenge = M.secret('ch'); M.db().pendingChallenges = { ...(M.db().pendingChallenges || {}), [challenge]: { userId: u.id, until: Date.now() + (M.CONFIG.limits.emailLinkMinutes || 15) * 6e4, tries: 0 } }; M.save();
        return wait({ needs2fa: true, challenge });
      }
      return wait(setSession(M.sessionFor(u)));
    },
    /* verify2fa(challenge, code): the challenge from verifyLink (never a user id). Wrong codes count; too many end the challenge.
       The mock accepts any 6 digits as the authenticator code; the real backend checks the TOTP. */
    verify2fa: (challenge, code) => {
      const db = M.db(), ch = db.pendingChallenges?.[challenge];
      if (!ch || ch.until < Date.now()) { if (ch) { delete db.pendingChallenges[challenge]; M.save(); } return Promise.reject(E('invalid', 'This sign-in has expired. Ask for a new link.', { field: 'challenge', reason: 'expired' })); }
      if (!/^\d{6}$/.test(String(code))) {
        ch.tries++; const max = M.CONFIG.limits.twoFactorTries || 5;
        if (ch.tries >= max) { delete db.pendingChallenges[challenge]; M.save(); return Promise.reject(E('locked', 'Too many wrong codes. Ask for a new link.', { field: 'code' })); }
        M.save(); return Promise.reject(E('invalid', 'Wrong code', { field: 'code', triesLeft: max - ch.tries }));
      }
      delete db.pendingChallenges[challenge]; M.save();
      return wait(setSession(M.sessionFor(db.users[ch.userId])));
    },
    /* Children: the family code, checked on the server with a lockout. Returns the family's children to pick from. */
    /* Lockouts (config.limits.codeTries, codeLockMinutes) are kept per device and per family; the real backend also
       keeps one per IP address. A locked family can't be opened by the right code until the lock ends. */
    familyChildren: code => {
      const db = M.db(), dev = M.device();
      if (M.locked(`dev:${dev}`)) return Promise.reject(E('locked', null, { until: M.locked(`dev:${dev}`) }));
      const fam = Object.values(db.families).find(f => f.code && f.code === String(code).replace(/\D/g, ''));
      if (!fam) return Promise.reject(M.miss(`dev:${dev}`));
      if (M.locked(`fam:${fam.id}`)) return Promise.reject(E('locked', null, { until: M.locked(`fam:${fam.id}`) }));
      delete db.codeTries[`dev:${dev}`]; M.save();
      return wait(Object.values(db.children).filter(c => c.familyId === fam.id && !c.suspended).map(c => ({ id: c.id, firstName: c.firstName, colour: c.colour })), 250);
    },
    childSignIn: (code, childId) => {
      const db = M.db(), dev = M.device(), c = db.children[childId], fam = c && db.families[c.familyId];
      for (const k of [`dev:${dev}`, fam && `fam:${fam.id}`]) if (k && M.locked(k)) return Promise.reject(E('locked', null, { until: M.locked(k) }));
      if (!fam || c.suspended || fam.code !== String(code).replace(/\D/g, '')) { const e = M.miss(`dev:${dev}`); if (fam) M.miss(`fam:${fam.id}`); return Promise.reject(e.code === 'locked' ? e : E('invalid', 'Wrong code', { field: 'code', triesLeft: e.triesLeft })); }
      delete db.codeTries[`dev:${dev}`]; delete db.codeTries[`fam:${fam.id}`]; M.save();
      return wait(setSession({ role: 'child', userId: c.id, childId: c.id, familyId: fam.id, name: c.firstName, language: c.language }));
    },
    signOut: () => wait(setSession(null)),
    /* Prototype only: jump straight in as a demo account. Not part of the real API. */
    mockAs: (who = 'parent') => {
      const db = M.db(), map = { parent: 'u_wei', facilitator: 'u_grace', school: 'u_school', owner: 'u_owner', safeguarding: 'u_safe', support: 'u_support', finance: 'u_finance', programme: 'u_prog' };
      if (who === 'child' || who.startsWith('c_')) { const c = db.children[who.startsWith('c_') ? who : 'c_maya']; return wait(setSession({ role: 'child', userId: c.id, childId: c.id, familyId: c.familyId, name: c.firstName, language: c.language })); }
      return wait(setSession(M.sessionFor(db.users[map[who] || who])));
    },
  },
  /* Settings saved in the admin portal (db.configPatch) apply to every app, as they will from the real database. */
  config: { get: () => { const out = M.fullConfig();
    /* Answer keys stay on the server: the browser never gets them (Flick's hidden flaws, real-or-fake answers, check and case answers). */
    const strip = (node, keys) => { if (Array.isArray(node)) node.forEach(n => strip(n, keys)); else if (node && typeof node === 'object') for (const k of Object.keys(node)) { if (keys.includes(k)) delete node[k]; else strip(node[k], keys); } };
    strip(out.flick?.catchFlick?.bank, ['flaw']); strip(out.spotFake?.bank, ['real', 'tell']);
    strip(out.reasoningCheck?.items, ['a']); strip(out.puzzles, ['answer']); strip(out.detectiveCases?.bank, ['trust', 'points', 'why', 'answer', 'best', 'explain']);
    return wait(out, 0); } },
  profile: {
    get: () => { const s = M.need(), db = M.db(); if (s.role !== 'child') return wait(db.users[s.userId]); const c = db.children[s.childId], f = db.families[c.familyId], g = f && db.users[f.guardians?.[0]]; /* the family's time zone, so a child sees session times as their parents do */ return wait({ ...M.childView(c), tz: f?.tz || g?.tz || null }); },
    update: patch => {
      const s = M.need(), allowed = s.role === 'child' ? ['colour', 'icon', 'world', 'costume', 'look', 'sound', 'language'] : ['firstName', 'lastName', 'tz', 'language', 'notify', 'twoFactor'];
      const rec = s.role === 'child' ? M.db().children[s.childId] : M.db().users[s.userId];
      for (const k of Object.keys(patch)) if (!allowed.includes(k)) return Promise.reject(E('invalid', `Cannot change ${k}`, { field: k }));
      const bad = M.checkPatch(patch, s.role === 'child' ? 'child' : 'adult'); if (bad) return Promise.reject(bad);
      if (s.role === 'admin' && patch.twoFactor === false) return Promise.reject(E('forbidden', 'Staff accounts must keep two-step sign-in.'));
      Object.assign(rec, patch); M.save(); return wait(rec);
    },
    /* A changed email only takes effect once the new address confirms it. */
    changeEmail: email => { const s = M.need('parent', 'facilitator', 'school', 'admin'); M.db().users[s.userId].pendingEmail = email; M.save(); return wait({ sent: true }); },
  },
  family: {
    /* The signed-in parent's (or child's) family, with its children. */
    /* Never returns the children's sign-in code: a parent reads it with family.revealCode (step-up). */
    get: () => { const s = M.need('parent', 'child'); const db = M.db(), f = db.families[s.familyId]; if (!f) return Promise.reject(E('not_found')); const { code, ...rest } = familyView(f); void code; return wait({ ...rest, guardians: f.guardians.map(g => { const u = db.users[g]; return { id: u.id, firstName: u.firstName, lastName: u.lastName, email: s.role === 'parent' ? u.email : undefined }; }), children: Object.values(db.children).filter(c => c.familyId === f.id).map(c => M.childView(c)) }); },
    acceptPolicy: version => { const s = M.need('parent'); if (version !== M.fullConfig().policy?.version) return Promise.reject(E('invalid', 'Not the current policy', { field: 'version' })); const f = M.db().families[s.familyId]; f.consent = { version, at: Date.now(), by: s.userId, method: 'in_app' }; M.save(); return wait(f.consent); },
    requestDeletion: () => { const s = M.need('parent'); const db = M.db(); (db.dataRequests = db.dataRequests || []).unshift({ id: id('dr'), familyId: s.familyId, type: 'delete', at: Date.now(), status: 'open' }); M.save(); return wait({ requested: true, confirmBy: 'email' }); },
  },
  children: {
    get: childId => { M.ownChild(childId); return wait(M.childView(M.db().children[childId])); },
    /* Children are added with family.addChild and removed with family.deleteChild (mock/account.js: matching, consent,
       billing, step-up). Age, squad and XP are never set from a browser: the server changes them (placement, puzzles, sessions). */
    update: (childId, patch) => {
      const { s, c } = M.ownChild(childId);
      const allowed = s.role === 'parent' ? ['firstName', 'likes', 'language', 'promised'] : s.role === 'child' ? ['colour', 'icon', 'world', 'costume', 'promised', 'practiced', 'look', 'sound'] : [];
      for (const k of Object.keys(patch || {})) if (!allowed.includes(k)) return Promise.reject(E('forbidden', `Cannot change ${k}`, { field: k }));
      const bad = M.checkPatch(patch, s.role === 'child' ? 'child' : 'childName', c); if (bad) return Promise.reject(bad);
      if (patch.firstName != null) patch = { ...patch, firstName: String(patch.firstName).trim() };
      Object.assign(c, patch); M.save(); return wait(M.childView(c));
    },
    /* A puzzle answer, checked on the server (the answer key is never sent to the browser). XP is awarded once per puzzle:
       config.xp.puzzleFirstTry on a first-try win, else puzzleRetry. -> { correct, xp } (xp awarded by this call). */
    puzzleAnswer: ({ childId, puzzleId, answer } = {}) => {
      const s = M.need('child'); const { c } = M.ownChild(childId || s.childId);
      const pz = M.CONFIG.puzzles?.[puzzleId]; if (!pz) return Promise.reject(E('not_found'));
      const rec = (c.puzzles = c.puzzles || {})[puzzleId] = c.puzzles[puzzleId] || { tries: 0, solved: false };
      if (rec.solved) return wait({ correct: String(answer) === String(pz.answer), xp: 0, again: true });
      const correct = String(answer) === String(pz.answer);
      let xp = 0;
      if (correct) { xp = rec.tries ? M.CONFIG.xp.puzzleRetry : M.CONFIG.xp.puzzleFirstTry; rec.solved = true; rec.at = Date.now(); c.xp = (c.xp || 0) + xp; } else rec.tries++;
      M.save(); return wait({ correct, xp });
    },
  },
  squads: {
    /* Squads with space for this age band, in the family's time zone. Used at sign-up. */
    available: ({ ageBand, plan } = {}) => { const db = M.db(); return wait(Object.values(db.squads).filter(t => (!ageBand || t.ageBand === ageBand) && (!plan || t.type === plan)).map(t => { const kids = Object.values(db.children).filter(c => c.squadId === t.id); const f = db.users[t.facilitatorId]; return { ...t, taken: kids.length, facilitator: f ? { firstName: f.firstName } : null, mates: M.session() ? kids.slice(0, 6).map(c => ({ firstName: M.publicName(c.firstName), colour: c.colour, world: c.world || null })) : [] }; })); },
    get: squadId => { const t = M.db().squads[squadId]; if (!t) return Promise.reject(E('not_found')); const f = M.db().users[t.facilitatorId]; return wait({ ...t, facilitator: f ? { firstName: f.firstName } : null }); },
    /* Members as the caller may see them: first name and avatar only, unless the caller is the child's family, facilitator or staff. */
    members: squadId => {
      const s = M.need(), db = M.db(), t = db.squads[squadId]; if (!t) return Promise.reject(E('not_found'));
      const mine = s.role === 'admin' ? ['owner', 'safeguarding', 'support', 'programme'].includes(s.staffRole) : s.role === 'facilitator' ? t.facilitatorId === s.userId
        : s.role === 'child' ? db.children[s.childId]?.squadId === squadId : s.role === 'parent' ? Object.values(db.children).some(c => c.familyId === s.familyId && c.squadId === squadId) : false;
      if (!mine) return Promise.reject(E('forbidden'));
      return wait(Object.values(M.db().children).filter(c => c.squadId === squadId).map(c => M.childView(c))); },
  },
  sessions: {
    /* The child's last session result, written only by the live room on the server when a session ends (mock/live.js).
       Holds only the child's own reasons, Sparks, Character points and Ladder steps; other children appear by first name only. Recaps are claimed with claimRecap. */
    lastResult: childId => { M.ownChild(childId); return wait(M.db().sessionResults[childId] || null); },
  },
  reports: {}, safety: {}, messages: {}, billing: {}, practice: {}, facilitator: {}, admin: {},
};

/* ---------- helpers ---------- */
M.sessionFor = u => ({ role: u.role, userId: u.id, familyId: u.familyId, schoolId: u.schoolId, staffRole: u.staffRole, name: u.firstName, language: u.language, twoFactor: !!u.twoFactor });
/* Config as the server holds it: the defaults plus settings saved in the portal, answer keys included. Only "server"
   code (mock hosts, the live room) reads it; pages get config.get(), which strips the keys. */
M.fullConfig = () => { const merge = (a, b) => { const o = clone(a); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? merge(o[k], v) : v; return o; }; return merge(M.CONFIG, M.db().configPatch); };
/* A random, non-guessable id for things a person must not be able to guess (refs, challenges). */
M.secret = (p = 'x') => { let r = ''; try { const a = new Uint8Array(12); crypto.getRandomValues(a); r = [...a].map(b => b.toString(36).padStart(2, '0')).join(''); } catch (e) { r = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); } return `${p}_${r}`; };
/* Wrong-code lockouts, by key ('dev:<device>', 'fam:<familyId>'; the real backend adds 'ip:<address>'). */
M.locked = k => { const t = M.db().codeTries?.[k]; return t && t.until > Date.now() ? t.until : 0; };
M.miss = k => {
  const db = M.db(), cfg = M.CONFIG.limits; db.codeTries = db.codeTries || {};
  const t = db.codeTries[k] && db.codeTries[k].until <= Date.now() && db.codeTries[k].until ? { n: 0, until: 0 } : db.codeTries[k] || { n: 0, until: 0 };
  t.n++; if (t.n >= cfg.codeTries) { t.until = Date.now() + cfg.codeLockMinutes * 6e4; t.n = 0; }
  db.codeTries[k] = t; M.save();
  return t.until > Date.now() ? E('locked', null, { until: t.until }) : E('invalid', 'Wrong code', { field: 'code', triesLeft: cfg.codeTries - t.n });
};
/* Names: letters (any script), combining marks, apostrophes, spaces and hyphens; 1 to max characters.
   max: config.limits.childNameMax for children, limits.nameMax for grown-ups. -> the trimmed name, or null if not allowed. */
M.validName = (v, max = M.CONFIG.limits.nameMax || 40) => { const n = String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim(); return n && [...n].length <= max && /^[\p{L}\p{M}'’ -]+$/u.test(n) && /\p{L}/u.test(n) ? n : null; };
/* Checks a profile or child patch against config: names, and the allow-lists for colour, world, costume and look.
   -> an 'invalid' ApiError naming the field, or null. */
M.checkPatch = (patch, who, child) => {
  const C = M.CONFIG, bad = f => E('invalid', `Not allowed: ${f}`, { field: f });
  for (const [k, v] of Object.entries(patch || {})) {
    if ((k === 'firstName' || k === 'lastName') && !(k === 'lastName' && v === '') && !M.validName(v, who === 'adult' ? C.limits.nameMax : C.limits.childNameMax)) return bad(k);
    if (k === 'colour' && !(C.colours || []).includes(v)) return bad(k);
    if (k === 'icon' && !(C.icons || []).includes(v)) return bad(k);
    if (k === 'world' && !(C.worlds || []).includes(v)) return bad(k);
    if (k === 'costume' && !Object.prototype.hasOwnProperty.call(C.costumes || {}, v)) return bad(k);
    if (k === 'costume' && child && (C.costumes[v] || 0) > (child.xp || 0)) return bad(k);
    if (k === 'look' && !(C.looks || []).includes(v)) return bad(k);
    if (k === 'language' && !(F.i18n?.LANGS ? Object.keys(F.i18n.LANGS) : ['en']).includes(v)) return bad(k);
    if (k === 'sound' && typeof v !== 'boolean') return bad(k);
  }
  return null;
};
/* The trial covers the first live session (config.trial.coversFirstSession): null while the family has no real session
   yet, then the end of its children's first real session (demo sessions don't count) + trial.hoursAfterFirstSession. */
M.trialEndsFor = familyId => {
  const db = M.db(), T = M.CONFIG.trial || {}; if (!T.coversFirstSession || typeof M.slots !== 'function') return null;
  const firsts = Object.values(db.children).filter(c => c.familyId === familyId && c.squadId && db.squads[c.squadId]).map(c => { const t = db.squads[c.squadId], at = M.slots(t, 1, db.families[familyId]?.since || Date.now())[0]?.at; return at ? at + (M.CONFIG.plans[t.type]?.minutes || 45) * 6e4 : null; }).filter(Boolean);
  return firsts.length ? Math.min(...firsts) + (T.hoursAfterFirstSession ?? 24) * 36e5 : null;
};
M.device = () => { let d = ls.get('flicky-device'); if (!d) { d = id('dev'); ls.set('flicky-device', d); } return d; };
M.newCode = () => { const used = new Set(Object.values(M.db().families).map(f => f.code)); let c; do { c = String(Math.floor(100000 + Math.random() * 900000)); } while (used.has(c)); return c; };
M.band = age => (M.CONFIG.ageBands.find(b => +age >= b.min && +age <= b.max) || M.CONFIG.ageBands[0]).id;
M.addChild = (familyId, k, i) => { const cid = id('c'); const c = { id: cid, familyId, firstName: String(k.firstName || k.name).trim(), age: +k.age, ageBand: M.band(k.age), language: k.language || F.i18n.lang, colour: M.CONFIG.colours[i % 6], world: 'creatures', costume: 'creatures', xp: 0, streak: 0, logic: null, character: null, week: 1, practiced: 0, squadId: k.squadId || null, likes: k.likes || [], promised: [], look: +k.age >= 12 ? 'cool' : 'bright', sound: true }; M.db().children[cid] = c; return c; };

/* App files add functions here. A name that already exists is a mistake, so it warns. */
M.extend = (ns, fns) => { A[ns] = A[ns] || {}; for (const [k, fn] of Object.entries(fns)) { if (A[ns][k]) console.warn(`[Flicky mock] ${ns}.${k} defined twice`); A[ns][k] = fn; } if (F.api) M.install(); };
M.unavailable = what => () => Promise.reject(E('unavailable', `${what} arrives in a later phase`));

/* Every function returns a Promise: a permission check that throws becomes a rejected Promise, as with a real server. */
const safe = fn => (...a) => { try { return Promise.resolve(fn(...a)); } catch (e) { return Promise.reject(e); } };
M.install = () => { const out = {}; for (const [ns, fns] of Object.entries(A)) { out[ns] = {}; for (const [k, fn] of Object.entries(fns)) if (typeof fn === 'function' && !k.startsWith('_')) out[ns][k] = safe(fn); } F.useAdapter(out); };
M.install();
})();
