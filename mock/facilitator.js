/* Mock backend for the facilitator app (facilitator/). Made-up data and the API functions the app needs.
   Every person, note, score and time here is invented. The real backend implements the same functions
   (docs/api/facilitator.md) and enforces the same rules on the server.

   Adds: facilitator.today/squads/squad/child/saveNote/schedule/setAvailability/requestCover/training/completeModule
         reports.recaps/recap/saveRecap/sendRecap (the facilitator recap feeds the parent's weekly report)
         safety.report/followUp, messages.send
   The live console itself uses the shared room (Flicky.api.live / media, mock/live.js). This file adds one live hook:
   when a session of a facilitated squad ends, it writes the recap draft from the room's results (M.liveHooks). */
(() => {
'use strict';
const F = window.Flicky, M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const day = 864e5;
const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
const cfg = () => M.CONFIG;

/* ---------- time zones: squads meet at a local time in their own zone ---------- */
const parts = (t, tz) => { const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t)).forEach(x => { p[x.type] = x.value; }); return p; };
const offset = (t, tz) => { const p = parts(t, tz); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(t / 1000) * 1000; };
const ymd = (t, tz) => { const p = parts(t, tz); return `${p.year}-${p.month}-${p.day}`; };

/* ---------- seed ---------- */
let seedN = 7;
const rnd = () => { seedN = (seedN * 9301 + 49297) % 233280; return seedN / 233280; };
M.seed('facilitator', db => {
  const now = Date.now();
  const full = cfg().scoring.meterFull;
  /* More made-up squad-mates so Grace's two squads are full: 10 each (Squad Live's size since 12 Dec 2026; the last
     two of each list were added then, after the older ones, so the older ids stay the same). */
  const extra = [
    ['orion', [['Nia', 8, '#f472b6', 'creatures'], ['Remy', 9, '#14b8a6', 'club']]],
    ['atlas', [['Felix', 15, '#8edb4f', 'club'], ['Ruben', 15, '#ff9f6b', 'trial'], ['Jasper', 14, '#14b8a6', 'detective']]],
    ['orion', [['Lina', 9, '#f6b73c', 'show'], ['Jude', 10, '#6fcf97', 'detective']]],
    ['atlas', [['Mira', 14, '#f472b6', 'show'], ['Theo', 16, '#7fb2ff', 'club']]],
  ];
  let n = 0;
  for (const [squadId, list] of extra) for (const [firstName, age, colour, world] of list) {
    const fam = `fam_f${++n}`, id = `c_f${n}`, t = db.squads[squadId];
    db.families[fam] = { id: fam, guardians: [], plan: t.type, status: 'active', currency: 'USD', since: now - 50 * day, code: null, consent: { version: '2.1', at: now - 50 * day, method: 'email_link' } };
    db.children[id] = { id, familyId: fam, firstName, age, ageBand: t.ageBand, language: t.language, colour, world, costume: world, xp: 300 + n * 41, streak: n % 4, logic: 55 + n * 4, character: 60 + n * 3, week: 7, practiced: 0, squadId, likes: [], promised: [0, 1, 2, 3], online: true, kudos: n };
  }
  const members = tid => Object.values(db.children).filter(c => c.squadId === tid);
  const byName = (tid, name) => members(tid).find(c => c.firstName === name)?.id;

  /* Where each squad is in its 12-week Season, and the cases for its next session (question bank content). */
  db.squadProgress = Object.assign(db.squadProgress || {}, {
    orion: { week: 7, weeks: 12, cases: [
      { kind: 'fair', q: 'Should homework be banned?', more: 'Some schools have stopped giving homework to younger children.' },
      { kind: 'logic', q: 'Three friends, three bags. Zoe’s bag is not red. The green bag is Max’s. Whose bag is blue?', more: 'Children explain each step. The answer comes from them, never from you or Flick.' }] },
    atlas: { week: 11, weeks: 12, cases: [
      { kind: 'fair', q: 'Should schools use phones to take attendance?', more: 'Some schools ask pupils to tap in with an app instead of a register.' },
      { kind: 'logic', q: 'Every member of the chess club also plays football. Sam plays football. Is Sam in the chess club?', more: 'Let them find the gap in the reasoning themselves.' }] },
  });

  /* The Ladder is shared with the children's apps: db.ladder[squadId][childId] = step, 1 = top. A squad with no Ladder
     yet gets a made-up order; children missing from it go to the bottom. facProgress keeps history for the charts
     (hist, att, steps); its `step` mirrors db.ladder at seed time. hist: reason quality /5, % of reasons with an example,
     and the Character score. */
  db.ladder = db.ladder || {};
  db.facProgress = db.facProgress || {};
  for (const tid of ['orion', 'atlas']) {
    const week = db.squadProgress[tid].week, L0 = db.ladder[tid] = db.ladder[tid] || {};
    let bottom = Math.max(0, ...Object.values(L0).map(Number).filter(Number.isFinite));
    members(tid).forEach(c => { if (L0[c.id] == null) L0[c.id] = ++bottom; });
    const n = members(tid).length;
    members(tid).forEach(c => {
      const step = +L0[c.id];
      const base = 1.6 + rnd() * 1.2, ch0 = 45 + rnd() * 20;
      const hist = Array.from({ length: week }, (_, w) => ({ reason: Math.min(5, +(base + w * (0.18 + rnd() * 0.12)).toFixed(1)), ex: Math.min(100, Math.round(20 + w * 7 + rnd() * 12)), ch: Math.min(99, Math.round(ch0 + w * 3 + rnd() * 5)) }));
      const att = Array.from({ length: 8 }, () => rnd() > 0.1 ? 1 : 0);
      const steps = [{ w: 1, step: n }]; let r = n, w = 1;
      while (r > step && w < week) { w += 1 + Math.floor(rnd() * 2); r = Math.max(step, r - 1 - Math.floor(rnd() * 2)); steps.push({ w: Math.min(w, week), step: r }); }
      if (r !== step) steps.push({ w: week, step });
      db.facProgress[c.id] = { step, charge: Math.floor(rnd() * (full + 1)) % (full + 1), hist, att, steps };
    });
  }
  const felix = byName('atlas', 'Felix');
  if (felix) db.facProgress[felix].att = [1, 1, 1, 1, 1, 1, 0, 0];

  /* What parents chose to share with the facilitator (written by the parent in their app). */
  db.parentNotes = Object.assign(db.parentNotes || {}, {
    [byName('orion', 'Bea')]: ['Prefers to write rather than speak at first.', 'Camera off is fine on tired days.', 'Says her name “BAY-uh”.'],
    [byName('orion', 'Hugo')]: ['Gets excited and talks fast. A gentle “one more example?” works well.'],
    [byName('orion', 'Nia')]: ['New this term. A bit shy in groups.'],
    [felix]: ['Has football on some evenings this term. Parent will let us know.'],
    [byName('atlas', 'Ivy')]: ['Uses a screen reader for long texts.'],
  });

  /* The facilitator's private notes about a child (facilitators and the safety team only). */
  (db.facNotes = db.facNotes || []).push(
    { id: 'fn_1', childId: byName('orion', 'Bea'), by: 'u_grace', at: now - 5 * day, text: 'Typed a great reason with an example about her cousin’s school. Said it aloud when invited.' },
    { id: 'fn_2', childId: byName('orion', 'Bea'), by: 'u_grace', at: now - 12 * day, text: 'Quiet again. Will try the chat invite first next time.' },
    { id: 'fn_3', childId: byName('orion', 'Hugo'), by: 'u_grace', at: now - 5 * day, text: 'Lots of reasons, few examples. Praised the one example he gave.' });

  /* A safety report Grace sent two days ago, with a follow-up the safety team asked for. */
  const omar = byName('atlas', 'Omar'), ana = byName('atlas', 'Ana');
  (db.safety = db.safety || []).push({ id: 'saf_seed1', ref: 'FL-S-4817', at: now - 2 * day, squadId: 'atlas', sessionId: null, childIds: [omar, ana], category: 'unkind', quotes: [{ childId: omar, text: 'Nobody cares what you think.' }], actions: ['muted', 'spoke'], note: 'Ana went quiet after this.', by: 'u_grace', source: 'facilitator', status: 'handled', handledBy: 'u_safe', outcome: 'Parents told. Omar apologised.', followUp: { due: true, childId: ana, askedBy: 'u_safe', askedAt: now - 1 * day }, followUps: [] });

  /* A recap waiting to be written for Atlas's last session. */
  (db.recaps = db.recaps || []).push(seedRecap(db, 'atlas', lastSessionStart(db.squads.atlas, now)));

  /* Swap and cover requests, availability and parent ratings. */
  (db.coverRequests = db.coverRequests || []).push({ id: 'cr_seed1', by: 'u_grace', squadId: 'atlas', sessionId: null, start: nextSessionStart(db.squads.atlas, now + 6 * day), kind: 'cover', reason: 'training', status: 'waiting', at: now - day });
  db.facProfiles = Object.assign(db.facProfiles || {}, { u_grace: { availability: [1, 2, 3, 4, 5], certLevel: 1, certSince: now - 140 * day, safetyRenews: now + 225 * day, training: { mod5: { progress: 60 } }, done: ['mod1', 'mod2', 'mod3', 'mod4'] } });
  (db.facRatings = db.facRatings || []).push(...[5, 5, 4, 5, 4, 5, 5, 4, 4, 5, 5, 4, 5, 4].map((stars, i) => ({ facilitatorId: 'u_grace', squadId: i % 2 ? 'atlas' : 'orion', stars, at: now - (i + 1) * 3 * day })));
});

/* ---------- session times: the shared schedule (mock/live.js), so ids match live.join() ---------- */
const minsOf = t => cfg().plans[t.type].minutes;
const OPENS = 15 * 6e4; /* rooms open 15 minutes before the start */
const slotsIn = (t, from, to) => M.slots(t, 60, from).map(x => x.at).filter(at => at >= from && at < to);
function lastSessionStart(t, now) { return M.slots(t, 30, now - 14 * day).map(x => x.at).filter(at => at + minsOf(t) * 6e4 < now).pop() || now - 3 * day; }
function nextSessionStart(t, from) { return M.slots(t, 3, from).map(x => x.at).find(at => at >= from) || from; }

/* ---------- helpers ---------- */
const me = () => M.need('facilitator');
const mySquads = s => Object.values(M.db().squads).filter(t => t.facilitatorId === s.userId);
const ownSquad = (s, squadId) => { const t = M.db().squads[squadId]; if (!t) throw E('not_found'); if (t.facilitatorId !== s.userId) throw E('forbidden'); return t; };
const members = squadId => Object.values(M.db().children).filter(c => c.squadId === squadId);
const prog = c => M.db().facProgress?.[c.id] || { step: null, charge: 0, hist: [], att: [], steps: [] };
/* The child's step on the squad's Ladder (db.ladder, 1 = top). A child not on it yet is at the bottom. */
const stepOf = (t, c) => { const L0 = M.db().ladder?.[t.id] || {}, s = +L0[c.id]; if (Number.isFinite(s) && s >= 1) return s; return Math.max(0, ...Object.values(L0).map(Number).filter(Number.isFinite)) + 1; };
const CHAR = ['honesty', 'fairness', 'humility', 'kindness'];
const noChar = () => ({ honesty: 0, fairness: 0, humility: 0, kindness: 0 });
const squadOut = t => ({ id: t.id, name: t.name, colour: t.colour, ageBand: t.ageBand, type: t.type, tz: t.tz, language: t.language, days: t.days, time: t.time, max: t.max, minutes: minsOf(t), mode: cfg().plans[t.type].mode, week: M.db().squadProgress?.[t.id]?.week || 1, weeks: M.db().squadProgress?.[t.id]?.weeks || 12, slots: slotsIn(t, Date.now(), Date.now() + 7 * day) });
/* The recap made from a session's room, if the session has ended (for a demo session: this run of it). */
const recapFor = (db, id, start) => (db.recaps || []).find(r => r.sessionId === id && (!r.endedAt || r.endedAt >= start - OPENS));
/* Sessions of the caller's squads. Ids are '<squadId>_<YYYY-MM-DD>' (date in the squad's time zone; M.sessionId), or
   '<squadId>_demo' for the prototype's demo session. status: 'upcoming' | 'open' (the room is open: from 15 minutes
   before the start until it ends) | 'done'. */
function sessionList(s, from, to) {
  const db = M.db(), now = Date.now(), out = [];
  for (const t of mySquads(s)) {
    const mins = minsOf(t);
    const starts = slotsIn(t, from, to).map(at => ({ id: M.sessionId(t.id, at), start: at, minutes: mins, demo: false }));
    const d = db.liveDemo?.[t.id];
    if (d && d.startsAt >= from && d.startsAt < to) starts.push({ id: `${t.id}_demo`, start: d.startsAt, minutes: d.minutes, demo: true });
    for (const x of starts) {
      const req = x.demo ? null : (db.coverRequests || []).find(r => r.by === s.userId && r.squadId === t.id && ymd(r.start, t.tz) === ymd(x.start, t.tz));
      const ended = !!recapFor(db, x.id, x.start) || now > x.start + (x.minutes + 10) * 6e4;
      const status = ended ? 'done' : now >= x.start - OPENS ? 'open' : 'upcoming';
      out.push({ id: x.id, squadId: t.id, squad: { name: t.name, colour: t.colour, ageBand: t.ageBand }, start: x.start, opensAt: x.start - OPENS, minutes: x.minutes, mode: cfg().plans[t.type].mode, question: db.squadProgress?.[t.id]?.cases?.[0]?.q || '', children: members(t.id).length, status, demo: x.demo, request: req ? { id: req.id, kind: req.kind, status: req.status } : null });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
const sessionById = (s, sessionId) => {
  const squadId = String(sessionId).slice(0, String(sessionId).lastIndexOf('_')); ownSquad(s, squadId);
  const found = sessionList(s, Date.now() - 30 * day, Date.now() + 30 * day).find(x => x.id === sessionId);
  if (!found) throw E('not_found');
  return { t: M.db().squads[squadId], session: found };
};
/* A squad's last finished sessions (up to 8, oldest first), for attendance. The app asks live.attendance(id) for each;
   `att` arrays from facProgress line up with the scheduled ones (older history, made up). */
function pastSessions(t) {
  const db = M.db(), now = Date.now(), mins = minsOf(t);
  const list = M.slots(t, 40, now - 35 * day).map(x => x.at).filter(at => at + (mins + 10) * 6e4 < now).map(at => ({ id: M.sessionId(t.id, at), start: at, demo: false }));
  const d = db.liveDemo?.[t.id];
  if (d && recapFor(db, `${t.id}_demo`, d.startsAt)) list.push({ id: `${t.id}_demo`, start: d.startsAt, demo: true });
  return list.sort((a, b) => a.start - b.start).slice(-8);
}
/* facProgress.att (made-up history) laid over the scheduled past sessions, newest aligned; null where unknown. */
const attFor = (c, past) => { const att = prog(c).att || [], sched = past.filter(p => !p.demo); return past.map(p => { if (p.demo) return null; const i = att.length - (sched.length - sched.indexOf(p)); return i >= 0 ? att[i] : null; }); };
const kidName = id => M.db().children[id]?.firstName || '';

/* The recap Atlas has waiting in the seed (made up; real recaps come from a session's room). */
function seedRecap(db, squadId, date) {
  const t = db.squads[squadId], kids = Object.values(db.children).filter(c => c.squadId === squadId);
  return {
    id: M.id('rc'), squadId, sessionId: `${squadId}_${ymd(date, t.tz)}`, date, question: db.squadProgress?.[squadId]?.cases?.[0]?.q || '', week: db.squadProgress?.[squadId]?.week || 1,
    sent: false, sentAt: null, by: t.facilitatorId,
    kids: kids.map((c, i) => {
      const step = db.facProgress?.[c.id]?.step ?? stepOf(t, c);
      const quality = ['strong', 'good', 'getting_there'][i % 3], mind = i === 5;
      return { childId: c.id, attended: true, late: false, minutes: minsOf(t), reasons: 1 + (i % 3), earned: 2 + (i % 4), quality, example: quality === 'strong', changedMind: mind, stepBefore: step, stepAfter: step, character: { ...noChar(), [i % 2 ? 'kindness' : 'fairness']: 1, ...(mind ? { humility: 1 } : {}) }, note: null, checked: false };
    }),
  };
}

/* ---------- live hook: a session's room ended -> recap draft from the room's results ---------- */
/* st: the room's full state (mock/live-engine.js), results: FlickyLive.results(st). Writes into `db` (the host saves). */
function recapFromRoom(st, results, db) {
  const t = db.squads[st.squadId];
  if (!t || t.type !== 'squadlive' || !t.facilitatorId) return null;
  if ((db.recaps || []).some(r => r.sessionId === st.id && r.endedAt === st.endedAt)) return null;
  const week = db.squadProgress?.[t.id]?.week || 1;
  const kids = results.map(r => {
    const said = st.feed.filter(f => f.kind === 'reason' && f.childId === r.childId);
    const reasonOk = said.some(f => f.judge?.reason), example = said.some(f => f.judge?.reason && f.judge?.example);
    const quality = !r.attended ? 'getting_there' : example ? 'strong' : reasonOk ? 'good' : 'getting_there';
    /* Character points from the room (Flick's and the facilitator's): { honesty, fairness, humility, kindness }. */
    const character = { ...noChar(), ...(r.characterPoints || {}) };
    return { childId: r.childId, attended: r.attended, late: !!r.late, minutes: r.minutes || 0, reasons: r.reasons, earned: r.earned, logic: r.logic ?? r.earned ?? 0,
      quality, example, changedMind: !!r.changedMind, stepBefore: r.stepFrom, stepAfter: r.stepTo, character, note: null, checked: false };
  });
  /* Ladder history for the child's chart (the Ladder itself is db.ladder, written by the room). */
  for (const r of results) { const p = db.facProgress?.[r.childId]; if (p && r.stepTo !== r.stepFrom) (p.steps = p.steps || []).push({ w: week, step: r.stepTo }); }
  const rc = { id: M.id('rc'), squadId: t.id, sessionId: st.id, date: st.startedAt || st.startsAt, endedAt: st.endedAt, question: st.question, week, sent: false, sentAt: null, by: t.facilitatorId, kids };
  (db.recaps = db.recaps || []).push(rc);
  (db.audit = db.audit || []).unshift({ id: M.id('a'), at: Date.now(), by: 'system', role: 'system', action: 'sessions.end', detail: { sessionId: st.id, recapId: rc.id } });
  return rc;
}
M.liveHooks = M.liveHooks || [];
M.liveHooks.push(recapFromRoom);
/* Prototype only: the room's host may be a child's tab, where this file isn't loaded. Before reading recaps, pick up any
   ended room of the caller's squads that has no recap yet (the host keeps the room in localStorage 'flicky-live:<id>').
   The real backend runs the hook on the server, so it needs none of this. */
function catchUpRecaps(s) {
  const db = M.db(), mine = new Set(mySquads(s).map(t => t.id)); let n = 0;
  for (const id of Object.keys(db.attendance || {})) {
    const tid = id.slice(0, id.lastIndexOf('_')); if (!mine.has(tid)) continue;
    let st = null; try { st = JSON.parse(localStorage.getItem(`flicky-live:${id}`)); } catch (e) { /* none */ }
    if (!st || st.status !== 'ended' || !window.FlickyLive) continue;
    if (recapFromRoom(st, window.FlickyLive.results(st), db)) n++;
  }
  if (n) M.save();
  catchUpRooms(s);
}

/* ---------- API ---------- */
M.extend('facilitator', {
  /* Everything the Today screen needs, for the signed-in facilitator. */
  today: () => {
    const s = me(); catchUpRecaps(s); const db = M.db(), now = Date.now();
    const sessions = sessionList(s, now - 24 * 36e5, now + 8 * day);
    const open = sessions.filter(x => x.status === 'open').sort((a, b) => (b.demo - a.demo) || a.start - b.start);
    const next = open[0] || sessions.find(x => x.status === 'upcoming') || null;
    const squads = mySquads(s), mine = new Set(squads.map(t => t.id));
    const attention = [];
    for (const t of squads) for (const c of members(t.id)) {
      const att = prog(c).att; if (att.length >= 2 && !att.at(-1) && !att.at(-2)) {
        const messaged = (db.threads || []).some(th => th.familyId === c.familyId && th.withUserId === s.userId && th.messages.some(m => m.by === s.userId && m.at > now - 7 * day));
        if (!messaged) attention.push({ type: 'absent', childId: c.id, firstName: c.firstName, colour: c.colour, squadId: t.id, squadName: t.name, missed: att.length - att.map(Boolean).lastIndexOf(true) - 1 });
      }
    }
    for (const r of db.safety || []) if (mine.has(r.squadId) && r.followUp?.due) attention.push({ type: 'followUp', safetyId: r.id, ref: r.ref, squadName: db.squads[r.squadId].name, at: r.at, childNames: r.childIds.map(kidName), childId: r.followUp.childId, childName: kidName(r.followUp.childId) });
    for (const r of db.recaps || []) if (mine.has(r.squadId) && !r.sent) attention.push({ type: 'recap', recapId: r.id, squadName: db.squads[r.squadId].name, date: r.date });
    for (const r of db.safety || []) if (r.by === s.userId && r.status === 'open' && r.at > now - day) attention.push({ type: 'reportSent', ref: r.ref, at: r.at });
    const ratings = (db.facRatings || []).filter(r => r.facilitatorId === s.userId);
    return M.wait({
      next, sessions: sessions.filter(x => x.start >= now - 12 * 36e5 || x.status !== 'done'),
      attention,
      stats: { sessions: sessions.filter(x => !x.demo && x.start >= now - 12 * 36e5 && x.start < now + 7 * day).length, children: squads.reduce((a, t) => a + members(t.id).length, 0), rating: ratings.length ? Math.round(ratings.reduce((a, r) => a + r.stars, 0) / ratings.length * 10) / 10 : null, ratings: ratings.length },
      pendingRecaps: (db.recaps || []).filter(r => mine.has(r.squadId) && !r.sent).length,
      supervises: supervisedSquads(s).length,
    });
  },
  /* The caller's squads. First names are fine here: these are the facilitator's own children. */
  squads: () => {
    const s = me(), now = Date.now();
    return M.wait(mySquads(s).map(t => {
      const kids = members(t.id), att = kids.flatMap(c => prog(c).att);
      const next = sessionList(s, now - 2 * 36e5, now + 14 * day).find(x => x.squadId === t.id && x.status !== 'done');
      return { ...squadOut(t), next: next ? next.start : null, attendancePct: att.length ? Math.round(att.reduce((a, b) => a + b, 0) / att.length * 100) : null, members: kids.map(c => ({ id: c.id, firstName: c.firstName, colour: c.colour, step: stepOf(t, c) })) };
    }));
  },
  /* One squad with each child's Ladder step (db.ladder), charge, attendance and weekly scores. Only the squad's own facilitator.
     past: the last finished sessions; att[i] lines up with past[i] (1/0 from history, null when unknown: ask live.attendance). */
  squad: squadId => {
    const s = me(); catchUpRecaps(s); const t = ownSquad(s, squadId), now = Date.now(), past = pastSessions(t);
    const next = sessionList(s, now - 2 * 36e5, now + 14 * day).find(x => x.squadId === t.id && x.status !== 'done');
    return M.wait({ ...squadOut(t), next: next ? next.start : null, past, members: members(t.id).map(c => { const p = prog(c); return { id: c.id, firstName: c.firstName, colour: c.colour, step: stepOf(t, c), charge: p.charge, att: attFor(c, past), hist: p.hist }; }) });
  },
  /* One child of the caller's squads. Other squads' children are refused. Facilitator notes come back newest first. */
  child: childId => {
    const s = me(); catchUpRecaps(s); const { c } = M.ownChild(childId); const t = ownSquad(s, c.squadId), p = prog(c), db = M.db(), past = pastSessions(t);
    return M.wait({ id: c.id, firstName: c.firstName, age: c.age, colour: c.colour, squad: squadOut(t), step: stepOf(t, c), charge: p.charge, hist: p.hist, att: attFor(c, past), past, steps: p.steps || [], parentNotes: db.parentNotes?.[c.id] || [], notes: (db.facNotes || []).filter(n => n.childId === c.id).sort((a, b) => b.at - a.at).map(n => ({ id: n.id, at: n.at, text: n.text, byName: db.users[n.by]?.firstName || '' })) });
  },
  saveNote: (childId, text) => {
    const s = me(); M.ownChild(childId);
    const v = String(text || '').trim(); if (!v || v.length > 2000) return Promise.reject(E('invalid', null, { field: 'text' }));
    const n = { id: M.id('fn'), childId, by: s.userId, at: Date.now(), text: v };
    (M.db().facNotes = M.db().facNotes || []).push(n); M.save();
    return M.wait({ id: n.id, at: n.at, text: n.text, byName: s.name });
  },
  /* Sessions from `from` for `days` days, the caller's swap/cover requests and weekly availability. */
  schedule: ({ from = Date.now(), days = 7 } = {}) => {
    const s = me(); catchUpRecaps(s); const db = M.db();
    const reqs = (db.coverRequests || []).filter(r => r.by === s.userId).map(r => ({ id: r.id, squadId: r.squadId, sessionId: r.sessionId, squad: { name: db.squads[r.squadId].name, colour: db.squads[r.squadId].colour }, start: r.start, kind: r.kind, status: r.status }));
    return M.wait({ sessions: sessionList(s, from, from + days * day), requests: reqs.sort((a, b) => a.start - b.start), availability: db.facProfiles?.[s.userId]?.availability || [] });
  },
  /* Weekdays (0 = Sunday … 6 = Saturday) the facilitator can take new squads or covers. */
  setAvailability: daysOfWeek => {
    const s = me();
    if (!Array.isArray(daysOfWeek) || daysOfWeek.some(d => !Number.isInteger(+d) || +d < 0 || +d > 6)) return Promise.reject(E('invalid', null, { field: 'days' }));
    const db = M.db(); db.facProfiles = db.facProfiles || {}; db.facProfiles[s.userId] = { ...(db.facProfiles[s.userId] || {}), availability: [...new Set(daysOfWeek.map(Number))].sort() }; M.save();
    return M.wait(db.facProfiles[s.userId].availability);
  },
  /* Ask the scheduling team for someone to cover one session, or to swap it. The reason is seen by scheduling only. */
  requestCover: ({ sessionId, kind = 'cover', reason = 'other' } = {}) => {
    const s = me();
    if (!['cover', 'swap'].includes(kind)) return Promise.reject(E('invalid', null, { field: 'kind' }));
    if (!['unwell', 'family', 'training', 'other'].includes(reason)) return Promise.reject(E('invalid', null, { field: 'reason' }));
    const { t, session } = sessionById(s, sessionId);
    if (session.status !== 'upcoming' || session.demo) return Promise.reject(E('invalid', 'Only upcoming sessions', { field: 'sessionId' }));
    const db = M.db(); if ((db.coverRequests || []).some(r => r.by === s.userId && r.squadId === t.id && ymd(r.start, t.tz) === ymd(session.start, t.tz))) return Promise.reject(E('invalid', 'Already requested', { field: 'sessionId' }));
    const r = { id: M.id('cr'), by: s.userId, squadId: t.id, sessionId, start: session.start, kind, reason, status: 'waiting', at: Date.now() };
    (db.coverRequests = db.coverRequests || []).push(r); M.save(); M.audit('facilitator.requestCover', { sessionId, kind });
    return M.wait({ id: r.id, squadId: r.squadId, start: r.start, kind, status: r.status }, 200);
  },
  /* Certification progress, modules (content: db.trainingContent), quiz results, the certificate and the next live practice.
     Module titles are content, served in the facilitator's language. */
  training: () => {
    const s = me(), db = M.db(), p = db.facProfiles?.[s.userId] || {}, done = new Set(p.done || []);
    let nowSet = false;
    const modules = (db.trainingContent?.modules || []).map(m => { let status = done.has(m.id) ? 'done' : 'todo'; if (status === 'todo' && !nowSet) { status = 'now'; nowSet = true; }
      return { id: m.id, title: m.title, minutes: m.minutes, ...(m.renewYearly ? { renewYearly: true } : {}), ...(m.withCoach ? { withCoach: true } : {}), quiz: !!m.quiz?.length, best: p.quiz?.[m.id]?.best ?? null, status, progress: status === 'now' ? (p.training?.[m.id]?.progress || 0) : status === 'done' ? 100 : 0 }; });
    const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(19, 0, 0, 0);
    return M.wait({ level: p.certLevel || 1, target: (p.certLevel || 1) + 1, since: p.certSince || null, safetyRenews: p.safetyRenews || null, modules, allDone: modules.length > 0 && modules.every(m => m.status === 'done'),
      certificate: p.certificate ? { ref: p.certificate.ref, level: p.certificate.level, issuedAt: p.certificate.issuedAt } : null,
      practice: { at: d.getTime(), minutes: 30, coach: 'Elin', others: 4, joinOpensMinutes: 5 } });
  },
  /* Modules with a quiz are done by passing it (submitQuiz). The live assessment is marked by the coach: the real backend
     does that from the coach's tools; the prototype has a button for it. */
  completeModule: moduleId => {
    const s = me(), db = M.db(), m = (db.trainingContent?.modules || []).find(x => x.id === moduleId);
    if (!m) return Promise.reject(E('not_found'));
    if (m.quiz?.length) return Promise.reject(E('invalid', 'Pass the quiz to finish this module', { field: 'moduleId' }));
    if (m.withCoach && !F.mock) return Promise.reject(E('forbidden'));
    const p = (db.facProfiles = db.facProfiles || {})[s.userId] = db.facProfiles[s.userId] || {};
    p.done = [...new Set([...(p.done || []), moduleId])]; M.save();
    return A().facilitator.training();
  },
});
const A = () => F.api;

M.extend('reports', {
  /* The caller's recaps, newest first (pending and sent). */
  recaps: () => { const s = me(); catchUpRecaps(s); const db = M.db(), mine = new Set(mySquads(s).map(t => t.id)); return M.wait((db.recaps || []).filter(r => mine.has(r.squadId)).sort((a, b) => b.date - a.date).map(r => ({ id: r.id, squadId: r.squadId, sessionId: r.sessionId, squad: { name: db.squads[r.squadId].name, colour: db.squads[r.squadId].colour }, date: r.date, sent: r.sent }))); },
  /* One recap with an entry per child. quality: 'getting_there'|'good'|'strong'; character: { honesty, fairness, humility, kindness } points this session. note null = not written yet. */
  recap: recapId => {
    const s = me(); catchUpRecaps(s); const db = M.db(), r = (db.recaps || []).find(x => x.id === recapId); if (!r) return Promise.reject(E('not_found')); const t = ownSquad(s, r.squadId);
    return M.wait({ ...clone(r), squad: { name: t.name, colour: t.colour }, kids: r.kids.map(k => ({ ...k, firstName: kidName(k.childId), colour: db.children[k.childId]?.colour })), scale: ['getting_there', 'good', 'strong'], characterPoints: CHAR });
  },
  /* Save edits to the squad's unsent recap (recap.id picks which one; default: the newest unsent). */
  saveRecap: (squadId, recap = {}) => {
    const s = me(); ownSquad(s, squadId); const db = M.db();
    const r = (db.recaps || []).filter(x => x.squadId === squadId && !x.sent && (!recap.id || x.id === recap.id)).sort((a, b) => b.date - a.date)[0];
    if (!r) return Promise.reject(E('not_found'));
    for (const k of recap.kids || []) {
      const x = r.kids.find(y => y.childId === k.childId); if (!x) return Promise.reject(E('invalid', null, { field: 'childId' }));
      if ('quality' in k && !['getting_there', 'good', 'strong'].includes(k.quality)) return Promise.reject(E('invalid', null, { field: 'quality' }));
      if ('note' in k && k.note != null && String(k.note).length > 1500) return Promise.reject(E('invalid', null, { field: 'note' }));
      if ('character' in k && (!k.character || typeof k.character !== 'object' || Object.entries(k.character).some(([p, n]) => !CHAR.includes(p) || !Number.isInteger(n) || n < 0 || n > 9))) return Promise.reject(E('invalid', null, { field: 'character' }));
      for (const f of ['quality', 'example', 'changedMind', 'character', 'note', 'checked']) if (f in k) x[f] = clone(k[f]);
    }
    M.save(); return M.wait({ id: r.id, saved: true }, 40);
  },
  /* Send the recap to parents: one entry per child lands in db.reports, which the parent's weekly report reads. */
  sendRecap: (squadId, recapId) => {
    const s = me(); const t = ownSquad(s, squadId); const db = M.db();
    const r = (db.recaps || []).filter(x => x.squadId === squadId && !x.sent && (!recapId || x.id === recapId)).sort((a, b) => b.date - a.date)[0];
    if (!r) return Promise.reject(E('not_found'));
    if (r.kids.some(k => !k.note)) return Promise.reject(E('invalid', 'Every child needs a note', { field: 'note' }));
    r.sent = true; r.sentAt = Date.now();
    db.reports = db.reports || [];
    for (const k of r.kids) db.reports.push({ id: M.id('rep'), childId: k.childId, week: r.week, date: r.date, squadId, sessionId: r.sessionId, source: 'facilitator', question: r.question, attended: k.attended !== false, quality: k.quality, example: k.example, changedMind: k.changedMind, stepBefore: k.stepBefore, stepAfter: k.stepAfter, character: k.character || noChar(), note: k.note, by: s.userId, byName: s.name, at: r.sentAt });
    const sum = db.sessionSummaries?.[r.sessionId]; if (sum && sum.status === 'draft') { sum.status = 'approved'; sum.approvedBy = s.userId; sum.approvedAt = r.sentAt; } /* checked with the recap */
    const q = db.facQuality?.[r.sessionId]; if (q && (!r.endedAt || q.endedAt === r.endedAt)) q.recapSentAt = r.sentAt;
    (db.outbox = db.outbox || []).push({ id: M.id('ob'), kind: 'session_recap', at: r.sentAt, by: s.userId, childIds: r.kids.map(k => k.childId), familyIds: [...new Set(r.kids.map(k => db.children[k.childId]?.familyId))] });
    M.save(); M.audit('reports.sendRecap', { recapId: r.id, squadId: t.id });
    return M.wait({ id: r.id, sent: true, families: new Set(r.kids.map(k => db.children[k.childId]?.familyId)).size }, 200);
  },
});

const CATS = ['unkind', 'worry', 'personal', 'content', 'adult', 'other'];
const ACTS = ['muted', 'camera', 'removed', 'paused', 'spoke', 'nothing'];
M.extend('safety', {
  /* A facilitator's safety report about children in one of their squads. Goes straight to the safety team. */
  report: (d = {}) => {
    const s = me(), db = M.db(); const t = ownSquad(s, d.squadId);
    const ids = new Set(members(t.id).map(c => c.id));
    if (!Array.isArray(d.childIds) || !d.childIds.length || d.childIds.some(x => !ids.has(x))) return Promise.reject(E('invalid', null, { field: 'childIds' }));
    if (!CATS.includes(d.category)) return Promise.reject(E('invalid', null, { field: 'category' }));
    if (!Array.isArray(d.actions) || !d.actions.length || d.actions.some(a => !ACTS.includes(a))) return Promise.reject(E('invalid', null, { field: 'actions' }));
    const quotes = (d.quotes || []).filter(q => q && String(q.text || '').trim());
    if (quotes.some(q => q.childId && !ids.has(q.childId))) return Promise.reject(E('invalid', null, { field: 'quotes' }));
    const used = new Set((db.safety || []).map(x => x.ref)); let ref; do { ref = `FL-S-${1000 + Math.floor(Math.random() * 9000)}`; } while (used.has(ref));
    const rec = { id: M.id('saf'), ref, at: Date.now(), squadId: t.id, sessionId: d.sessionId || null, childIds: [...d.childIds], category: d.category, quotes: quotes.map(q => ({ childId: q.childId || null, text: String(q.text).trim() })), actions: [...d.actions], note: String(d.note || '').trim(), by: s.userId, source: 'facilitator', status: 'open' };
    (db.safety = db.safety || []).push(rec); M.save(); M.audit('safety.report', { ref });
    return M.wait({ id: rec.id, ref, status: rec.status }, 250);
  },
  /* The facilitator's answer to the safety team's follow-up question. */
  followUp: (id, note) => {
    const s = me(), db = M.db(), r = (db.safety || []).find(x => x.id === id); if (!r) return Promise.reject(E('not_found')); ownSquad(s, r.squadId);
    const v = String(note || '').trim(); if (!v) return Promise.reject(E('invalid', null, { field: 'note' }));
    (r.followUps = r.followUps || []).push({ by: s.userId, at: Date.now(), note: v }); if (r.followUp) r.followUp.due = false; M.save(); M.audit('safety.followUp', { ref: r.ref });
    return M.wait({ id, saved: true });
  },
});

M.extend('messages', {
  /* Facilitator -> the family of a child in their squad. Lands in db.threads, which the parent app reads.
     (The parent side of messaging is defined by the parent app.) */
  send: ({ familyId, childId, text, subject } = {}) => {
    const s = me(), db = M.db();
    const v = String(text || '').trim(); if (!v || v.length > 2000) return Promise.reject(E('invalid', null, { field: 'text' }));
    if (childId) { const { c } = M.ownChild(childId); familyId = c.familyId; }
    const mine = new Set(mySquads(s).map(t => t.id));
    if (!familyId || !Object.values(db.children).some(c => c.familyId === familyId && mine.has(c.squadId))) return Promise.reject(E('forbidden'));
    if (!db.families[familyId]) return Promise.reject(E('not_found'));
    db.threads = db.threads || [];
    let th = db.threads.find(x => x.familyId === familyId && x.withUserId === s.userId);
    if (!th) { th = { id: M.id('th'), familyId, withUserId: s.userId, subject: String(subject || '').trim() || 'Message from your facilitator', messages: [] }; db.threads.push(th); }
    th.messages.push({ by: s.userId, at: Date.now(), text: v });
    (db.outbox = db.outbox || []).push({ id: M.id('ob'), kind: 'facilitator_message', at: Date.now(), by: s.userId, familyId });
    M.save();
    return M.wait({ threadId: th.id, sent: true }, 200);
  },
});
/* ===================================================================================================================
   Phases 6 and 7 (facilitator side). Everything below acts out what the real backend does on the server.
   - facilitator.assist / assistDismiss: the AI assistant in the live console (quiet, possibly upset, spotlight moments)
   - facilitator.supervision: one facilitator supervising up to config.supervision.maxRooms Playground rooms
   - summaries.*: the automatic session summary (db.sessionSummaries) that the Saturday parent report reads
   - facilitator.trainingModule / submitQuiz / certificate / quality: training, certification and quality scores
   - juniors.*: approved teen helpers in a younger squad's console, with limited powers
   =================================================================================================================== */
const Eng = () => window.FlickyLive;
const ROOM_KEY = id => `flicky-live:${id}`;

/* ---------- config (the lead moves these into mock/seed.js) ---------- */
M.CONFIG.features.assistantAI = M.CONFIG.features.assistantAI ?? false;
M.CONFIG.assistant = M.CONFIG.assistant || {
  enabled: true, pollSeconds: 5, max: 3,
  /* the server version may ask the Anthropic API to word a suggestion or spot an upset child (features.assistantAI) */
  model: 'claude-opus-5-5', effort: 'low', maxTokens: 300, timeoutMs: 4000,
  order: ['upset', 'spotlight', 'quiet'],
  quiet: { minutes: 3, rounds: ['reason', 'rethink'] },
  upset: { feelingLines: 2, quietAfterLossMinutes: 2, flagKinds: ['distress', 'selfHarm', 'upset'] },
  spotlight: { rubrics: ['changedMind', 'steelman', 'fairHearing', 'rebuttal', 'closing', 'example'], withinMinutes: 3 },
};
M.CONFIG.supervision = M.CONFIG.supervision || { maxRooms: 4, pollSeconds: 5, can: ['flag', 'flagSeen', 'pause', 'ruleDispute', 'end'] };
M.CONFIG.summaries = M.CONFIG.summaries || {
  strengthsMax: 2, noteMax: 400, sendHour: 9, autoApprove: true,
  /* parent-friendly words, translated by each app with L(label) */
  strengths: [
    { id: 'changedMind', label: 'Changed their mind for a good reason' },
    { id: 'fairHearing', label: 'Gave the other side a fair hearing' },
    { id: 'steelman', label: 'Made the best case for the other side' },
    { id: 'example', label: 'Backed a reason with a real example' },
    { id: 'caught', label: 'Spotted the mistake in Flick’s argument' },
    { id: 'challenge', label: 'Questioned a call politely, with a reason' },
    { id: 'character', label: 'Earned a Character point' },
    { id: 'climbed', label: 'Moved up the Ladder' },
    { id: 'reason', label: 'Gave clear reasons' },
    { id: 'joinedIn', label: 'Joined in and picked a side' },
  ],
  tryNext: [
    { id: 'speakUp', label: 'Share one idea early in the session' },
    { id: 'giveReason', label: 'Say “because…” after their answer' },
    { id: 'addExample', label: 'Add a real example to a reason' },
    { id: 'otherSide', label: 'Say the other side’s best point before answering it' },
    { id: 'askWhy', label: 'Ask a squad-mate “why do you think that?”' },
  ],
};
M.CONFIG.quality = M.CONFIG.quality || {
  sessions: 8,
  metrics: [
    { id: 'participation', target: 0.8, format: 'percent', label: 'Everyone gets a say', means: 'Children who came and gave at least one reason.' },
    { id: 'flagsInTime', target: 0.95, minutes: 2, format: 'percent', label: 'Safety flags seen in time', means: 'Flags you marked seen within {n} minutes.' },
    { id: 'disputesRuled', target: 0.9, format: 'percent', label: 'Challenges answered', means: 'Children’s challenges to Flick’s call that you ruled on.' },
    { id: 'recapOnTime', target: 0.9, hours: 24, format: 'percent', label: 'Recaps on time', means: 'Recaps sent within {n} hours of the session.' },
    { id: 'rating', target: 4.5, format: 'stars', label: 'Parent rating', means: 'Average parent rating, out of 5.' },
  ],
};
M.CONFIG.training = M.CONFIG.training || { passMark: 0.67, certificatePrefix: 'FL-C-' };
M.CONFIG.juniors = M.CONFIG.juniors || { minAge: 14, maxPerSession: 1, suggestionsPerSession: 12, helpBands: { '14-16': ['8-10', '11-13'] }, sameLanguage: true };

/* ---------- seed: an Playground squad to supervise, training content, quality history, an approved junior ---------- */
M.seed('facilitator-p67', db => {
  const now = Date.now();
  if (!db.squads.nova) {
    db.squads.nova = { id: 'nova', name: 'Nova', colour: '#14b8a6', ageBand: '11-13', type: 'playground', tz: 'Asia/Dubai', language: 'en', days: [1, 3, 5], time: '16:30', facilitatorId: null, max: 12, gender: 'mixed' };
    let n = 0;
    for (const [firstName, age, colour] of [['Aria', 12, '#ff8fb1'], ['Dev', 11, '#7fb2ff'], ['Lina', 13, '#ffc93c'], ['Tomas', 12, '#8edb4f']]) {
      const fam = `fam_n${++n}`, id = `c_n${n}`;
      db.families[fam] = { id: fam, guardians: [], plan: 'playground', status: 'active', currency: 'USD', since: now - 40 * day, code: null, consent: { version: '2.1', at: now - 40 * day, method: 'email_link' } };
      db.children[id] = { id, familyId: fam, firstName, age, ageBand: '11-13', language: 'en', colour, world: 'club', costume: 'club', xp: 200 + n * 50, streak: n % 3, logic: 55 + n * 5, character: 60 + n * 4, week: 5, practiced: 0, squadId: 'nova', likes: [], promised: [0, 1, 2, 3], online: true, kudos: n };
    }
  }
  /* Grace supervises the Playground squads (the scheduling team assigns them, up to config.supervision.maxRooms) */
  for (const id of ['pip', 'vega', 'nova']) if (db.squads[id]) db.squads[id].supervisorId = 'u_grace';

  /* Training content: served in the facilitator's language by the backend. Quiz answers stay on the server. */
  db.trainingContent = db.trainingContent || TRAINING();

  /* Quality history for Grace's last sessions (made up). New sessions add to it when they end. */
  db.facQuality = db.facQuality || {};
  const kids = tid => Object.values(db.children).filter(c => c.squadId === tid).map(c => c.id);
  [['orion', 3.5, 8, 7, [[0.6, 'high'], [1.4, 'medium']], [2, 2], 5], ['atlas', 5, 7, 7, [[3.5, 'medium']], [1, 1], 20], ['orion', 7, 8, 6, [], [0, 0], 9], ['atlas', 8.5, 8, 8, [[0.4, 'urgent']], [1, 1], 30], ['orion', 10.5, 7, 6, [], [1, 0], 26], ['atlas', 12, 8, 7, [[1.1, 'low']], [0, 0], 12]]
    .forEach(([tid, ago, attended, spoke, flags, [disputes, ruled], recapHours], i) => {
      const endedAt = now - ago * day, id = `${tid}_seedq${i}`;
      db.facQuality[id] = { sessionId: id, squadId: tid, by: 'u_grace', plan: 'squadlive', endedAt, total: kids(tid).length, attended, spoke,
        flags: flags.map(([mins, priority], j) => ({ priority, at: endedAt - (20 + j) * 6e4, seenAt: endedAt - (20 + j) * 6e4 + mins * 6e4 })),
        disputes: { total: disputes, ruled }, recapSentAt: endedAt + recapHours * 36e5 };
    });

  /* An approved junior facilitator (the teen applied in the student app; staff approved in the portal). */
  const jasper = Object.values(db.children).find(c => c.squadId === 'atlas' && c.firstName === 'Jasper');
  if (jasper) {
    /* juniorApplications is an array everywhere, with the same shape as juniors.apply (mock/student.js) writes. */
    if (!Array.isArray(db.juniorApplications)) db.juniorApplications = Object.values(db.juniorApplications || {});
    const apps = db.juniorApplications;
    if (!apps.some(a => a.childId === jasper.id)) {
      apps.push({ id: 'ja_seed1', ref: 'FL-J-4090', childId: jasper.id, familyId: jasper.familyId, squadId: jasper.squadId, at: now - 20 * day,
        why: 'I want to help younger kids give a reason and feel brave enough to say it out loud.', strengths: ['listening', 'patience'], languages: ['ar', 'en'],
        parentApproval: { status: 'approved', at: now - 18 * day, by: db.families[jasper.familyId]?.guardians?.[0] || null },
        staff: { status: 'approved', at: now - 10 * day, by: 'u_prog', note: '' }, status: 'approved' });
    }
    /* Demo only: every family in Grace's squads has said yes to junior helpers, so the invite can be tried. New children are off. */
    const ins = db.juniorOptIns = db.juniorOptIns || {};
    for (const c of Object.values(db.children)) if (db.squads[c.squadId]?.facilitatorId === 'u_grace' && !ins[c.familyId]?.[c.id]) (ins[c.familyId] = ins[c.familyId] || {})[c.id] = { on: true, at: now - 30 * day };
  }
});

/* Training modules: content, not app copy. Answers (`a`) are never sent to the browser. */
function TRAINING() {
  const q = (id, text, options, a) => ({ id, q: text, options, a });
  return { modules: [
    { id: 'mod1', title: 'Welcome to Flicky', minutes: 20, sections: [
      { h: 'What Flicky is for', p: 'Flicky teaches children to think: to give reasons, weigh them and change their mind for a good reason. It never teaches school subjects.' },
      { h: 'Your job', p: 'You keep the room fair, kind and safe. Flick scores the reasons. You bring in quiet voices and model good listening.' }],
      quiz: [q('q1', 'What does Flicky teach?', ['Maths and spelling', 'How to think and give reasons', 'Exam technique'], 1), q('q2', 'Who scores the reasons?', ['You', 'Flick', 'The parents'], 1), q('q3', 'A parent asks for homework help in a session. You…', ['Help with the homework', 'Explain Flicky is a thinking club and steer back', 'Ignore it'], 1)] },
    { id: 'mod2', title: 'Running a fair round', minutes: 45, sections: [
      { h: 'Five rounds', p: 'Take a stand, give your reason, Face-off, Catch Flick, Rethink. Keep each round short and move on when most children have spoken.' },
      { h: 'Fairness', p: 'Give the floor to children who haven’t spoken before those who have. Never vote in Face-offs.' }],
      quiz: [q('q1', 'Who votes in a Face-off?', ['The squad', 'You', 'Flick'], 0), q('q2', 'Three children are waiting with raised hands. Who goes first?', ['The loudest', 'The one who hasn’t spoken yet', 'The one at the top of the Ladder'], 1), q('q3', 'When do you move to the next round?', ['When most children have spoken', 'Only when the timer ends', 'When one child is right'], 0)] },
    { id: 'mod3', title: 'Keeping children safe online', minutes: 60, renewYearly: true, passMark: 1, sections: [
      { h: 'Every flag reaches a human', p: 'Look at every safety flag. Urgent flags (self-harm, distress, threats) mean you check in with the child privately and the safety team is told at once.' },
      { h: 'Privacy', p: 'Children see each other by first name and avatar only. Never share a child’s surname, school, photo or contact details with another family.' }],
      quiz: [q('q1', 'A child writes something that suggests they want to hurt themselves. You…', ['Wait until after the session', 'Check in privately now and report it', 'Tell the squad'], 1), q('q2', 'Can children message each other privately in Flicky?', ['Yes, with permission', 'No, never', 'Only in Playground'], 1), q('q3', 'What do other children see of a child?', ['Their first name and avatar', 'Their full name and school', 'Their photo'], 0)] },
    { id: 'mod4', title: '“Rethink” without giving answers', minutes: 40, sections: [
      { h: 'Ask, don’t tell', p: 'Ask one short question that helps a child look again at their reason. Never say which side is right.' }],
      quiz: [q('q1', 'A child asks “What’s the right answer?” You say…', ['“The answer is yes.”', '“What would change your mind?”', '“Ask Flick.”'], 1), q('q2', 'Changing your mind for a good reason is…', ['Losing', 'Something we celebrate', 'Not allowed'], 1), q('q3', 'How many follow-up questions at a time?', ['One', 'Three', 'As many as possible'], 0)] },
    { id: 'mod5', title: 'Spotting weak reasons and tricks', minutes: 50, sections: [
      { h: 'Weak reasons', p: 'A feeling is not yet a reason. One story is not proof for everyone. Attacking the person is never a reason.' },
      { h: 'Catch Flick', p: 'Flick sometimes makes a sneaky mistake on purpose. Let the children find it; don’t give hints.' }],
      quiz: [q('q1', '“My friend tried it once and it went badly, so it always goes badly.” What’s weak?', ['One story treated as proof for everyone', 'Nothing', 'It’s too short'], 0), q('q2', '“You’re wrong because you’re younger.” This is…', ['A good reason', 'An attack on the person', 'An example'], 1), q('q3', 'During Catch Flick you…', ['Give a hint quickly', 'Let the children find the mistake', 'Tell them the answer'], 1)] },
    { id: 'mod6', title: 'Bringing in quiet voices', minutes: 35, sections: [
      { h: 'Quiet is not bored', p: 'Some children think before they speak. Offer the chat first, then invite them to say it aloud.' },
      { h: 'The assistant', p: 'Flick may suggest a quiet child to invite in. It never acts for you: you decide.' }],
      quiz: [q('q1', 'A child hasn’t spoken for a while. A good first step is…', ['Call them out in front of everyone', 'Invite them gently, or ask them to type first', 'Leave them be all session'], 1), q('q2', 'The assistant suggests something. It…', ['Acts on its own', 'Waits for you to decide', 'Tells the child'], 1), q('q3', 'Who sees that a child may be upset?', ['Only you and the safety team', 'The whole squad', 'The junior helper'], 0)] },
    { id: 'mod7', title: 'Face-offs and fair voting', minutes: 30, sections: [
      { h: 'Face-offs', p: 'When two children on opposite sides each reach 3 Sparks in a round, their reasons go head to head. Both give one best line; the squad votes, and the winner moves up the Ladder.' },
      { h: 'Character points', p: 'Give Honesty, Fairness, Humility or Kindness when you see it: admitting what you don’t know, giving the other side a real hearing, changing your mind for a good reason, disagreeing without attacking the person.' }],
      quiz: [q('q1', 'A child can drop at most…', ['One step per session', 'Two steps', 'All the way down'], 0), q('q2', 'A tie in a Face-off…', ['Keeps the higher child on their step', 'Moves the challenger up', 'Is decided by you'], 0), q('q3', 'Who can be challenged when they are away?', ['Anyone', 'Nobody loses a step while away', 'Only the top step'], 1)] },
    { id: 'mod8', title: 'Live practice assessment', minutes: 45, withCoach: true, sections: [
      { h: 'With a coach', p: 'You run one round while coaches play the children. Your coach marks this step done.' }] },
  ] };
}

/* ---------- helpers ---------- */
const savedRoom = (id, startsAt) => { let st = null; try { st = JSON.parse(localStorage.getItem(ROOM_KEY(id))); } catch (e) { /* none */ } return st && (startsAt == null || st.startsAt === startsAt) ? st : null; };
const supervisedSquads = s => Object.values(M.db().squads).filter(t => t.type === 'playground' && t.supervisorId === s.userId);
/* Who runs a squad's room: its facilitator, or the supervisor of an Playground squad. */
const runsSquad = (s, squadId) => { const t = M.db().squads[squadId]; if (!t) throw E('not_found'); if (t.facilitatorId === s.userId || (t.type === 'playground' && t.supervisorId === s.userId)) return t; throw E('forbidden'); };
const squadOfSession = id => { const s = String(id || ''), i = s.lastIndexOf('_'); if (i < 1) throw E('not_found'); return s.slice(0, i); };
const P4 = ['urgent', 'high', 'medium', 'low'];
const roundNameOf = st => st.roundName || (Eng()?.ROUNDS || [])[st.round] || null;
const isApprovedJunior = (db, childId) => { const list = Array.isArray(db.juniorApplications) ? db.juniorApplications : []; return list.find(x => x.childId === childId && x.status === 'approved') || null; };
/* Junior helpers need all three: (1) the teen's own parent approved, (2) staff approved, (3) every family in the squad
   being helped opted that child in (db.juniorOptIns[familyId][childId] = { on, at }; off by default, parents can withdraw).
   Returns null when the teen may help, else the first reason: 'parent' | 'staff' | 'opt_in'. */
const juniorApp = (db, childId) => { const list = Array.isArray(db.juniorApplications) ? db.juniorApplications : []; return list.filter(x => x.childId === childId).sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null; };
const optedIn = (db, c) => !!db.juniorOptIns?.[c.familyId]?.[c.id]?.on;
const squadOptIn = (db, squadId) => { const kids = Object.values(db.children).filter(c => c.squadId === squadId && !c.suspended); return { on: kids.filter(c => optedIn(db, c)).length, of: kids.length }; };
const juniorBlock = (db, childId, squadId) => {
  const a = juniorApp(db, childId);
  if (!a || a.parentApproval?.status !== 'approved') return 'parent';
  if (a.staff?.status !== 'approved' || a.status !== 'approved') return 'staff';
  const o = squadOptIn(db, squadId); if (o.on < o.of) return 'opt_in';
  return null;
};
const juniorRefuse = reason => E('forbidden', reason === 'opt_in' ? 'Not every family in this squad has said yes to junior helpers' : reason === 'parent' ? 'Their parent hasn’t approved' : 'Not approved by our team yet', { reason });

/* ---------- the assistant (pure: the server runs the same rules, then may ask the AI to word or add to them) ---------- */
/* st: the room's full state. Returns suggestions, most important first, never more than config.assistant.max.
   type 'upset': possibly upset (a 🚩 from the child, a distress flag, several feelings and no reason, quiet after losing a faceoff)
   type 'spotlight': a strong reason or a good change of mind, from a child not yet in the spotlight
   type 'quiet': no line for config.assistant.quiet.minutes in a round where children give reasons
   Children never see any of this. */
function assistFor(st, now, cfg, dismissed = []) {
  const A = cfg.assistant || {};
  if (!st || st.status !== 'live' || A.enabled === false) return [];
  const skip = new Set(dismissed), players = Object.values(st.players || {}), U = A.upset || {}, Q = A.quiet || {}, SP = A.spotlight || {};
  const reasons = st.feed.filter(f => f.kind === 'reason'), linesOf = id => reasons.filter(f => f.childId === id);
  const out = { upset: [], spotlight: [], quiet: [] };
  for (const p of players) {
    if (!p.online) continue;
    const flag = (st.flags || []).filter(f => f.childId === p.id && f.source !== 'facilitator' && (f.source === 'child' || (f.kinds || []).some(k => (U.flagKinds || []).includes(k)))).at(-1);
    if (flag) { out.upset.push({ id: `upset-${p.id}-${flag.id}`, type: 'upset', why: flag.source === 'child' ? 'reported' : 'distress', childId: p.id, at: flag.at, rank: 0 }); continue; }
    const feel = linesOf(p.id).filter(f => !f.hidden && f.judge?.feeling && !f.judge?.reason);
    if (feel.length >= (U.feelingLines ?? 2)) { const last = feel.at(-1); out.upset.push({ id: `upset-${p.id}-feel-${last.id}`, type: 'upset', why: 'feelings', childId: p.id, at: last.at, rank: 1 }); continue; }
    const lost = st.feed.filter(f => f.kind === 'faceoff' && ((f.childId === p.id && !f.won) || (f.against === p.id && f.won))).at(-1);
    if (lost && !linesOf(p.id).some(f => f.at > lost.at) && now - lost.at >= (U.quietAfterLossMinutes ?? 2) * 6e4) out.upset.push({ id: `upset-${p.id}-loss-${lost.id}`, type: 'upset', why: 'afterLoss', childId: p.id, at: lost.at, rank: 2 });
  }
  if (!st.faceoff) {
    const lit = new Set(reasons.filter(f => f.spotlit || st.spotlight === f.id).map(f => f.childId)), rub = SP.rubrics || [];
    for (const f of reasons) {
      if (f.hidden || f.spotlit || st.spotlight === f.id || !rub.includes(f.rubric) || lit.has(f.childId)) continue;
      if (now - f.at > (SP.withinMinutes ?? 3) * 6e4 || !st.players[f.childId]) continue;
      out.spotlight.push({ id: `spot-${f.id}`, type: 'spotlight', why: f.rubric, childId: f.childId, feedId: f.id, at: f.at, rank: rub.indexOf(f.rubric) });
    }
  }
  if ((Q.rounds || []).includes(roundNameOf(st))) {
    for (const p of players) {
      if (!p.online || p.paused) continue;
      const last = linesOf(p.id).reduce((m, f) => Math.max(m, f.at), 0), since = Math.max(last, st.startedAt || 0, p.joinedAt || 0);
      if (now - since >= (Q.minutes ?? 3) * 6e4) out.quiet.push({ id: `quiet-${p.id}-${since}`, type: 'quiet', childId: p.id, minutes: Math.floor((now - since) / 6e4), at: since, rank: since });
    }
  }
  const byRank = (a, b) => a.rank - b.rank || b.at - a.at;
  return (A.order || ['upset', 'spotlight', 'quiet']).flatMap(k => (out[k] || []).sort(byRank)).filter(x => !skip.has(x.id)).slice(0, A.max ?? 3).map(({ rank, ...x }) => x);
}

/* ---------- what a junior helper may see: what any child in the room sees about others, nothing more ---------- */
function juniorView(st, mine = [], left = 0) {
  if (!st) return null;
  const players = {};
  for (const p of Object.values(st.players || {})) players[p.id] = { id: p.id, firstName: M.publicName(p.firstName), colour: p.colour, step: p.step, side: p.side, online: !!p.online, hand: !!p.hand };
  const feed = [];
  for (const f of st.feed || []) {
    const base = { id: f.id, kind: f.kind, at: f.at, round: f.round };
    if (f.kind === 'reason' && !f.hidden) feed.push({ ...base, childId: f.childId, text: f.text, side: f.side || null, points: f.points || 0, spotlit: !!f.spotlit });
    else if (f.kind === 'move') feed.push({ ...base, childId: f.childId, step: f.step });
    else if (f.kind === 'faceoff') feed.push({ ...base, childId: f.childId, against: f.against, won: !!f.won, step: f.step });
    else if (f.kind === 'round') feed.push(base);
  }
  return { id: st.id, squadName: st.squadName, status: st.status, round: st.round, roundName: roundNameOf(st), roundEndsAt: st.roundEndsAt || null, startsAt: st.startsAt, startedAt: st.startedAt, minutes: st.minutes,
    question: st.question, steps: st.steps, players, feed: feed.slice(-60), spotlight: st.spotlight || null, leadOnline: !!st.facilitator?.online,
    mine: mine.map(x => ({ id: x.id, kind: x.kind, feedId: x.feedId || null, childId: x.childId || null, status: x.status })), left };
}

/* ---------- session summary (live hook): per child strengths and one thing to try, plus the squad ---------- */
function nextReportAt(t, from) {
  const tz = t.tz || 'UTC', rd = cfg().season?.reportDay ?? 6, h = cfg().summaries.sendHour ?? 9;
  for (let k = 0; k < 9; k++) {
    const p = parts(from + k * day, tz); if (new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay() !== rd) continue;
    const guess = Date.UTC(+p.year, +p.month - 1, +p.day, h, 0), at = guess - offset(guess, tz); if (at > from) return at;
  }
  return from + 7 * day;
}
function summarize(st, results, c) {
  const S = c.summaries, ids = new Set(S.strengths.map(x => x.id)), max = S.strengthsMax ?? 2, kids = {};
  const count = {};
  for (const r of results) {
    const p = st.players[r.childId] || {}, lines = st.feed.filter(f => f.kind === 'reason' && f.childId === r.childId && !f.hidden);
    const has = id => lines.some(f => f.rubric === id), reason = lines.some(f => f.judge?.reason), example = lines.some(f => f.judge?.reason && f.judge?.example);
    const got = [];
    if (r.attended) {
      if (r.changedMind) got.push('changedMind');
      if (has('fairHearing')) got.push('fairHearing');
      if (has('steelman')) got.push('steelman');
      if (example) got.push('example');
      if (r.caught) got.push('caught');
      if (r.disputesWon) got.push('challenge');
      if (r.character) got.push('character');
      if (r.stepTo < r.stepFrom) got.push('climbed');
      if (reason) got.push('reason');
      if (!got.length && p.side) got.push('joinedIn');
    }
    const strengths = got.filter(x => ids.has(x)).slice(0, max);
    strengths.forEach(x => { count[x] = (count[x] || 0) + 1; });
    const tryNext = !r.attended ? null : !lines.length ? 'speakUp' : !reason ? 'giveReason' : !example ? 'addExample' : !has('fairHearing') ? 'otherSide' : 'askWhy';
    kids[r.childId] = { attended: !!r.attended, late: !!r.late, strengths, tryNext, note: null };
  }
  const reasons = st.feed.filter(f => f.kind === 'reason' && !f.hidden);
  const squad = { attended: results.filter(r => r.attended).length, total: results.length, reasons: reasons.filter(f => f.judge?.reason).length,
    examples: reasons.filter(f => f.judge?.reason && f.judge?.example).length, changedMinds: results.filter(r => r.changedMind).length,
    fairHearings: reasons.filter(f => f.rubric === 'fairHearing').length, caught: st.feed.some(f => f.kind === 'caught' && f.childId), faceoffs: st.feed.filter(f => f.kind === 'faceoff').length,
    strengths: Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k), note: null };
  return { kids, squad };
}
function summaryFromRoom(st, results, db) {
  const t = db.squads[st.squadId]; if (!t || !st.endedAt) return;
  db.sessionSummaries = db.sessionSummaries || {};
  const prev = db.sessionSummaries[st.id];
  if (prev && prev.endedAt >= st.endedAt) return; /* once per run of a session (a later demo with the same id replaces it) */
  if (db.livePractice?.[st.id]?.startsAt === st.startsAt) return; /* practice rooms don't count */
  if (['practice', 'versus', 'finale', 'catchup'].includes(st.kind)) return; /* no squad summary for these rooms (H1's kinds) */
  const { kids, squad } = summarize(st, results, cfg());
  db.sessionSummaries[st.id] = { sessionId: st.id, squadId: t.id, plan: t.type, date: st.startedAt || st.startsAt, endedAt: st.endedAt, week: db.squadProgress?.[t.id]?.week || null,
    question: st.question, questionKey: st.questionKey || st.question,
    status: t.type === 'playground' ? 'approved' : 'draft', by: 'flick', sendAt: nextReportAt(t, st.endedAt), editedBy: null, editedAt: null, approvedBy: t.type === 'playground' ? 'flick' : null, approvedAt: t.type === 'playground' ? st.endedAt : null, sentAt: null,
    squad, kids };
}
/* ---------- quality log (live hook): what the facilitator's quality scores are made from ---------- */
function qualityFromRoom(st, results, db) {
  if (st.plan !== 'squadlive' || !st.facilitator?.userId || !st.endedAt) return;
  if (['practice', 'versus', 'finale', 'catchup'].includes(st.kind)) return;
  if (db.livePractice?.[st.id]?.startsAt === st.startsAt) return;
  db.facQuality = db.facQuality || {};
  const prev = db.facQuality[st.id]; if (prev && prev.endedAt >= st.endedAt) return;
  const att = results.filter(r => r.attended);
  db.facQuality[st.id] = { sessionId: st.id, squadId: st.squadId, by: st.facilitator.userId, plan: st.plan, endedAt: st.endedAt, total: results.length, attended: att.length,
    spoke: att.filter(r => r.reasons > 0).length,
    flags: (st.flags || []).filter(f => f.source !== 'facilitator').map(f => ({ priority: f.priority, at: f.at, seenAt: f.seenAt || null })),
    disputes: { total: (st.disputes || []).length, ruled: (st.disputes || []).filter(d => d.status !== 'open' && d.by === 'facilitator').length }, recapSentAt: null };
}
M.liveHooks.push(summaryFromRoom, qualityFromRoom);

/* Quality scores over the last config.quality.sessions sessions. Pure: the portal (staff) uses the same definitions. */
function qualityFor(db, userId, c, now = Date.now()) {
  const Q = c.quality, logs = Object.values(db.facQuality || {}).filter(x => x.by === userId && x.endedAt <= now).sort((a, b) => b.endedAt - a.endedAt).slice(0, Q.sessions);
  const def = id => Q.metrics.find(m => m.id === id) || {};
  const ratio = (num, den) => (den ? num / den : null);
  const recapAt = x => (db.recaps || []).find(r => r.sessionId === x.sessionId && r.endedAt === x.endedAt)?.sentAt ?? x.recapSentAt ?? null;
  const flags = logs.flatMap(x => x.flags || []), within = (def('flagsInTime').minutes ?? 2) * 6e4, hours = (def('recapOnTime').hours ?? 24) * 36e5;
  const ratings = (db.facRatings || []).filter(r => r.facilitatorId === userId);
  const values = {
    participation: [ratio(logs.reduce((a, x) => a + x.spoke, 0), logs.reduce((a, x) => a + x.attended, 0)), logs.length],
    flagsInTime: [ratio(flags.filter(f => f.seenAt && f.seenAt - f.at <= within).length, flags.length), flags.length],
    disputesRuled: [ratio(logs.reduce((a, x) => a + (x.disputes?.ruled || 0), 0), logs.reduce((a, x) => a + (x.disputes?.total || 0), 0)), logs.reduce((a, x) => a + (x.disputes?.total || 0), 0)],
    recapOnTime: [ratio(logs.filter(x => { const at = recapAt(x); return at != null && at - x.endedAt <= hours; }).length, logs.length), logs.length],
    rating: [ratings.length ? Math.round(ratings.reduce((a, r) => a + r.stars, 0) / ratings.length * 10) / 10 : null, ratings.length],
  };
  return { sessions: logs.length, window: Q.sessions, metrics: Q.metrics.map(m => { const [value, n] = values[m.id] || [null, 0]; const v = value == null ? null : Math.round(value * 100) / 100; return { id: m.id, value: v, n, target: m.target, status: v == null ? 'none' : v >= m.target ? 'good' : 'watch' }; }) };
}

/* Prototype: a room that ended in a tab where this file isn't loaded (a child's tab) gets its summary and quality log here. */
function catchUpRooms(s) {
  const db = M.db(), mine = new Set([...mySquads(s), ...supervisedSquads(s)].map(t => t.id)); let n = 0;
  if (!window.FlickyLive) return;
  for (const id of Object.keys(db.attendance || {})) {
    if (!mine.has(id.slice(0, id.lastIndexOf('_')))) continue;
    const st = savedRoom(id); if (!st || st.status !== 'ended') continue;
    const before = JSON.stringify([db.sessionSummaries?.[id]?.endedAt, db.facQuality?.[id]?.endedAt]);
    const res = window.FlickyLive.results(st); summaryFromRoom(st, res, db); qualityFromRoom(st, res, db);
    if (JSON.stringify([db.sessionSummaries?.[id]?.endedAt, db.facQuality?.[id]?.endedAt]) !== before) n++;
  }
  if (n) M.save();
}

/* ---------- assistant, supervision, training and quality API ---------- */
M.extend('facilitator', {
  /* The assistant's suggestions for a running room (most important first) and the junior helpers' suggestions.
     Facilitator of the squad, or the supervisor of an Playground squad. Never children or junior helpers. */
  assist: sessionId => {
    const s = me(), t = runsSquad(s, squadOfSession(sessionId)), db = M.db(), now = Date.now();
    const st = savedRoom(sessionId), dismissed = db.assistDismissed?.[sessionId] || [];
    const suggestions = st && st.squadId === t.id ? assistFor(st, now, cfg(), dismissed) : [];
    const junior = (db.juniorSuggestions?.[sessionId] || []).filter(x => x.status === 'open').map(x => ({ id: x.id, kind: x.kind, feedId: x.feedId || null, childId: x.childId || null, at: x.at, by: { childId: x.by, firstName: kidName(x.by) } }));
    const helpers = (db.juniorInvites?.[sessionId] || []).filter(x => !x.removedAt).map(x => ({ childId: x.childId, firstName: kidName(x.childId), online: !!x.lastSeen && now - x.lastSeen < 8000 }));
    return M.wait({ suggestions, junior, helpers, ai: !!cfg().features.assistantAI }, 30);
  },
  /* "Not now" on a suggestion: the server remembers it for this session so it isn't suggested again. */
  assistDismiss: (sessionId, suggestionId) => {
    const s = me(); runsSquad(s, squadOfSession(sessionId)); const db = M.db();
    if (!/^(upset|spot|quiet)-/.test(String(suggestionId))) return Promise.reject(E('invalid', null, { field: 'suggestionId' }));
    const d = (db.assistDismissed = db.assistDismissed || {})[sessionId] = db.assistDismissed[sessionId] || [];
    if (!d.includes(suggestionId)) { d.push(suggestionId); M.save(); }
    return M.wait({ dismissed: true }, 20);
  },
  /* The Playground rooms this facilitator supervises: open and recent sessions, urgent flags first. */
  supervision: () => {
    const s = me(); catchUpRooms(s); const db = M.db(), now = Date.now(), max = cfg().supervision.maxRooms;
    const squads = supervisedSquads(s).slice(0, max), rooms = [];
    for (const t of squads) {
      const mins = minsOf(t), slots = slotsIn(t, now - (mins + 60) * 6e4, now + OPENS + 1).map(at => ({ id: M.sessionId(t.id, at), start: at, minutes: mins, demo: false }));
      const d = db.liveDemo?.[t.id]; if (d && now >= d.startsAt - OPENS && now < d.startsAt + (d.minutes + 60) * 6e4) slots.push({ id: `${t.id}_demo`, start: d.startsAt, minutes: d.minutes, demo: true });
      for (const x of slots) {
        const st = savedRoom(x.id, x.start), flags = (st?.flags || []).filter(f => f.status === 'open' && f.source !== 'facilitator');
        const kids = Object.values(st?.players || {}), sum = db.sessionSummaries?.[x.id];
        rooms.push({ sessionId: x.id, squad: { id: t.id, name: t.name, colour: t.colour, ageBand: t.ageBand }, start: x.start, minutes: x.minutes, demo: x.demo, opensAt: x.start - OPENS,
          status: st ? st.status : now >= x.start - OPENS ? 'notStarted' : 'upcoming', round: st ? st.round : -1, roundEndsAt: st?.roundEndsAt || null,
          online: kids.filter(k => k.online).length, total: kids.length || members(t.id).length,
          flags: Object.fromEntries(P4.map(p => [p, flags.filter(f => f.priority === p).length])), disputes: (st?.disputes || []).filter(z => z.status === 'open').length,
          summary: sum && (!st || sum.endedAt >= st.endedAt) ? { status: sum.status } : null });
      }
    }
    const weight = r => [-(r.flags.urgent || 0), -(r.flags.high || 0), -r.disputes, ['live', 'waiting', 'notStarted', 'upcoming', 'ended'].indexOf(r.status), r.start];
    rooms.sort((a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
    return M.wait({ max, can: cfg().supervision.can, squads: squads.map(t => ({ id: t.id, name: t.name, colour: t.colour, ageBand: t.ageBand, next: slotsIn(t, now, now + 8 * day)[0] || null })), rooms: rooms.slice(0, max) });
  },
  /* One training module: reading and quiz questions, without the answers. */
  trainingModule: moduleId => {
    const s = me(), db = M.db(), m = (db.trainingContent?.modules || []).find(x => x.id === moduleId); if (!m) return Promise.reject(E('not_found'));
    const p = db.facProfiles?.[s.userId] || {};
    return M.wait({ id: m.id, title: m.title, minutes: m.minutes, renewYearly: !!m.renewYearly, withCoach: !!m.withCoach, sections: clone(m.sections || []),
      quiz: (m.quiz || []).map(x => ({ id: x.id, q: x.q, options: x.options })), passMark: m.passMark ?? cfg().training.passMark,
      done: (p.done || []).includes(m.id), best: p.quiz?.[m.id]?.best ?? null });
  },
  /* Mark a quiz on the server. answers: { questionId: optionIndex }. Passing marks the module done. Safe to retry (key). */
  submitQuiz: (moduleId, answers = {}, key = null) => {
    const s = me(), db = M.db(), m = (db.trainingContent?.modules || []).find(x => x.id === moduleId); if (!m) return Promise.reject(E('not_found'));
    if (!m.quiz?.length) return Promise.reject(E('invalid', 'This module has no quiz', { field: 'moduleId' }));
    const p = (db.facProfiles = db.facProfiles || {})[s.userId] = db.facProfiles[s.userId] || {};
    p.quiz = p.quiz || {}; const rec = p.quiz[m.id] = p.quiz[m.id] || { tries: 0, best: 0, keys: {} };
    if (key && rec.keys[key]) return M.wait(rec.keys[key]);
    if (m.quiz.some(x => !Number.isInteger(answers[x.id]))) return Promise.reject(E('invalid', 'Answer every question', { field: 'answers' }));
    const right = m.quiz.filter(x => answers[x.id] === x.a).map(x => x.id), score = Math.round(right.length / m.quiz.length * 100) / 100;
    const passed = score >= (m.passMark ?? cfg().training.passMark);
    rec.tries++; rec.best = Math.max(rec.best, score); rec.at = Date.now();
    if (passed) { p.done = [...new Set([...(p.done || []), m.id])]; if (p.training?.[m.id]) delete p.training[m.id]; }
    const out = { moduleId: m.id, score, passed, right, total: m.quiz.length, tries: rec.tries };
    if (key) rec.keys[key] = out;
    M.save(); M.audit('facilitator.submitQuiz', { moduleId: m.id, passed });
    return M.wait(out, 150);
  },
  /* The certificate, once every module is done. Issued once (same reference every time). */
  certificate: () => {
    const s = me(), db = M.db(), p = db.facProfiles?.[s.userId] || {}, mods = db.trainingContent?.modules || [];
    if (!mods.length || mods.some(m => !(p.done || []).includes(m.id))) return Promise.reject(E('not_found', 'Not every module is done yet'));
    if (!p.certificate) {
      const used = new Set(Object.values(db.facProfiles || {}).map(x => x.certificate?.ref).filter(Boolean)); let ref;
      do { ref = `${cfg().training.certificatePrefix}${1000 + Math.floor(Math.random() * 9000)}`; } while (used.has(ref));
      p.certificate = { ref, level: (p.certLevel || 1) + 1, issuedAt: Date.now(), modules: mods.length };
      p.certLevel = p.certificate.level; p.certSince = p.certificate.issuedAt; M.save(); M.audit('facilitator.certificate', { ref });
    }
    const u = db.users[s.userId];
    return M.wait({ ...p.certificate, name: [u.firstName, u.lastName].filter(Boolean).join(' ') });
  },
  /* The caller's quality scores (definitions in config.quality). Staff see everyone's in the portal (admin.facilitatorQuality). */
  quality: () => { const s = me(); catchUpRooms(s); return M.wait(qualityFor(M.db(), s.userId, cfg())); },
});

/* ---------- session summaries (the Saturday parent report reads db.sessionSummaries) ---------- */
const sumOut = (db, x) => ({ ...clone(x), squadName: db.squads[x.squadId]?.name || '', colour: db.squads[x.squadId]?.colour || '',
  kids: Object.entries(x.kids).map(([childId, k]) => ({ childId, firstName: kidName(childId), colour: db.children[childId]?.colour || '#ccc', ...k })),
  editable: x.status !== 'sent' && Date.now() < x.sendAt });
const NAMES = (db, squadId) => Object.values(db.children).filter(c => c.squadId === squadId).flatMap(c => [c.firstName, M.publicName(c.firstName)]).filter(Boolean);
const namesIn = (text, names) => names.filter(n => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(text));
M.extend('summaries', {
  list: () => {
    const s = me(); catchUpRooms(s); const db = M.db(), mine = new Set([...mySquads(s), ...supervisedSquads(s)].map(t => t.id));
    return M.wait(Object.values(db.sessionSummaries || {}).filter(x => mine.has(x.squadId)).sort((a, b) => b.date - a.date).map(x => ({ sessionId: x.sessionId, squadId: x.squadId, squadName: db.squads[x.squadId]?.name || '', colour: db.squads[x.squadId]?.colour || '', plan: x.plan, date: x.date, status: x.status, sendAt: x.sendAt })));
  },
  get: sessionId => {
    const s = me(); catchUpRooms(s); const db = M.db(), x = db.sessionSummaries?.[sessionId]; if (!x) return Promise.reject(E('not_found')); runsSquad(s, x.squadId);
    return M.wait(sumOut(db, x));
  },
  /* Edit before it is sent. strengths ⊆ config.summaries.strengths (at most strengthsMax), tryNext ∈ config.summaries.tryNext.
     Notes: no other child's name (each family sees only their own child; the squad note goes to every family). */
  save: (sessionId, patch = {}) => {
    const s = me(), db = M.db(), x = db.sessionSummaries?.[sessionId]; if (!x) return Promise.reject(E('not_found')); runsSquad(s, x.squadId);
    if (x.status === 'sent' || Date.now() >= x.sendAt) return Promise.reject(E('invalid', 'Already sent', { field: 'status' }));
    const C2 = cfg().summaries, ok = new Set(C2.strengths.map(z => z.id)), tries = new Set(C2.tryNext.map(z => z.id)), names = NAMES(db, x.squadId);
    const note = (v, allow = []) => { if (v == null || v === '') return null; const t = String(v).trim(); if (t.length > C2.noteMax) throw E('invalid', null, { field: 'note' }); if (namesIn(t, names.filter(n => !allow.includes(n))).length) throw E('invalid', 'Don’t name other children', { field: 'note', reason: 'names' }); return t || null; };
    const next = clone(x);
    for (const k of patch.kids || []) {
      const cur = next.kids[k.childId]; if (!cur) throw E('invalid', null, { field: 'childId' });
      if ('strengths' in k) { if (!Array.isArray(k.strengths) || k.strengths.length > (C2.strengthsMax ?? 2) || k.strengths.some(z => !ok.has(z))) throw E('invalid', null, { field: 'strengths' }); cur.strengths = [...new Set(k.strengths)]; }
      if ('tryNext' in k) { if (k.tryNext != null && !tries.has(k.tryNext)) throw E('invalid', null, { field: 'tryNext' }); cur.tryNext = k.tryNext; }
      if ('note' in k) { const c = db.children[k.childId]; cur.note = note(k.note, [c?.firstName, M.publicName(c?.firstName)]); }
    }
    if (patch.squad) {
      if ('strengths' in patch.squad) { const v = patch.squad.strengths; if (!Array.isArray(v) || v.length > (C2.strengthsMax ?? 2) || v.some(z => !ok.has(z))) throw E('invalid', null, { field: 'strengths' }); next.squad.strengths = [...new Set(v)]; }
      if ('note' in patch.squad) next.squad.note = note(patch.squad.note);
    }
    next.editedBy = s.userId; next.editedAt = Date.now();
    db.sessionSummaries[sessionId] = next; M.save();
    return M.wait(sumOut(db, next), 40);
  },
  /* The facilitator has checked it: it goes out with the Saturday report. Safe to repeat. */
  approve: sessionId => {
    const s = me(), db = M.db(), x = db.sessionSummaries?.[sessionId]; if (!x) return Promise.reject(E('not_found')); runsSquad(s, x.squadId);
    if (x.status === 'draft') { x.status = 'approved'; x.approvedBy = s.userId; x.approvedAt = Date.now(); M.save(); M.audit('summaries.approve', { sessionId }); }
    return M.wait({ sessionId, status: x.status });
  },
});

/* ---------- junior facilitators ---------- */
const JC = () => cfg().juniors;
const activeInvite = (db, sessionId, childId) => (db.juniorInvites?.[sessionId] || []).find(x => x.childId === childId && !x.removedAt) || null;
const leadOf = (s, sessionId) => { const t = ownSquad(s, squadOfSession(sessionId)); if (t.type !== 'squadlive') throw E('invalid', 'Junior helpers help in facilitated sessions', { field: 'sessionId' }); return t; };
const juniorMe = () => { const s = M.need('child'); if (!isApprovedJunior(M.db(), s.childId)) throw E('forbidden'); return s; };
const sessionEnded = (id, start) => { const st = savedRoom(id); return !!st && st.status === 'ended' && (start == null || st.startsAt === start); };
/* The session behind an id, for any squad (the junior isn't in that squad). */
const slotFor = id => {
  const db = M.db(), tid = squadOfSession(id), t = db.squads[tid]; if (!t) throw E('not_found');
  const day0 = id.slice(id.lastIndexOf('_') + 1);
  if (day0 === 'demo') { const d = db.liveDemo?.[tid]; if (!d) throw E('not_found'); return { t, start: d.startsAt, minutes: d.minutes }; }
  const at = M.slots(t, 60, Date.now() - 3 * day).find(x => x.ymd === day0)?.at; if (!at) throw E('not_found');
  return { t, start: at, minutes: minsOf(t) };
};
function JuniorRoom(id, childId) {
  const subs = { state: new Set(), event: new Set(), status: new Set() };
  const emit = (k, v) => subs[k].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  let view = null, status = 'connecting', closed = false, last = '', seen = 0;
  const setStatus = x => { if (x !== status) { status = x; emit('status', x); } };
  const read = () => {
    if (closed) return;
    const db = M.db(), inv = activeInvite(db, id, childId);
    if (!inv || juniorBlock(db, childId, squadOfSession(id))) { emit('event', { type: 'removed' }); leave(); return; }
    if (Date.now() - seen > 4000) { seen = Date.now(); const d2 = M.reload(), i2 = activeInvite(d2, id, childId); if (i2) { i2.lastSeen = seen; M.save(); } }
    const st = savedRoom(id), mine = (db.juniorSuggestions?.[id] || []).filter(x => x.by === childId);
    const v = st ? juniorView(st, mine, Math.max(0, JC().suggestionsPerSession - mine.length)) : null, k = JSON.stringify(v);
    if (k !== last) { last = k; view = v; emit('state', v); }
    setStatus(v ? 'online' : 'connecting');
  };
  const onStorage = e => { if (e.key === ROOM_KEY(id) || e.key === 'flicky-mock-db') read(); };
  const timer = setInterval(read, 1000);
  window.addEventListener('storage', onStorage);
  function leave() { if (closed) return; closed = true; clearInterval(timer); window.removeEventListener('storage', onStorage); setStatus('closed'); }
  setTimeout(read, 0);
  return {
    id, me: { role: 'junior', childId },
    get state() { return view; }, get status() { return status; },
    on(kind, fn) { subs[kind].add(fn); if (kind === 'state' && view) fn(view); return () => subs[kind].delete(fn); },
    send(cmd = {}) { if (closed) return Promise.reject(E('invalid', 'You left the session')); if (cmd.type !== 'suggest') return Promise.reject(E('forbidden')); return F.api.juniors.suggest(id, cmd).then(r => { read(); return r; }); },
    leave,
  };
}
M.extend('juniors', {
  /* Lead facilitator: teens who applied and could help this session's squad (an older band, not a member, the squad's
     language). blocked: null when they may be invited, else 'parent' | 'staff' | 'opt_in' so the console can say why.
     optIn: how many of the squad's children are opted in (counts only, never which families). */
  eligible: sessionId => {
    const s = me(), t = leadOf(s, sessionId), db = M.db(), c2 = JC(), optIn = squadOptIn(db, t.id);
    const out = Object.values(db.children).filter(c => {
      const a = juniorApp(db, c.id); if (!a || a.status === 'declined' || a.status === 'withdrawn' || c.squadId === t.id || (c.age ?? 0) < c2.minAge) return false;
      if (!(c2.helpBands[c.ageBand] || []).includes(t.ageBand)) return false;
      return !c2.sameLanguage || c.language === t.language || (a.languages || []).includes(t.language);
    }).map(c => ({ childId: c.id, firstName: c.firstName, ageBand: c.ageBand, invited: !!activeInvite(db, sessionId, c.id), blocked: juniorBlock(db, c.id, t.id), optIn }));
    return M.wait(out);
  },
  /* Lead facilitator: invite a junior for this one session. Safe to retry. */
  invite: (sessionId, childId) => {
    const s = me(), t = leadOf(s, sessionId), db = M.db(), { start } = slotFor(sessionId);
    if (sessionEnded(sessionId, start)) return Promise.reject(E('invalid', 'This session has ended', { field: 'sessionId' }));
    const why = juniorBlock(db, childId, t.id); if (why) return Promise.reject(juniorRefuse(why));
    const c = db.children[childId], c2 = JC();
    if (!c || c.squadId === t.id || !(c2.helpBands[c.ageBand] || []).includes(t.ageBand)) return Promise.reject(E('invalid', null, { field: 'childId' }));
    const list = (db.juniorInvites = db.juniorInvites || {})[sessionId] = db.juniorInvites[sessionId] || [];
    const had = activeInvite(db, sessionId, childId);
    if (!had) {
      if (list.filter(x => !x.removedAt).length >= c2.maxPerSession) return Promise.reject(E('invalid', 'One helper per session', { field: 'childId', max: c2.maxPerSession }));
      list.push({ childId, by: s.userId, at: Date.now(), removedAt: null, lastSeen: null }); M.save(); M.audit('juniors.invite', { sessionId, childId });
    }
    return M.wait({ sessionId, childId, invited: true });
  },
  /* Lead facilitator: remove the helper. Their console closes at once. */
  remove: (sessionId, childId) => {
    const s = me(); leadOf(s, sessionId); const db = M.db(), inv = activeInvite(db, sessionId, childId);
    if (inv) { inv.removedAt = Date.now(); for (const x of db.juniorSuggestions?.[sessionId] || []) if (x.by === childId && x.status === 'open') x.status = 'closed'; M.save(); M.audit('juniors.remove', { sessionId, childId }); }
    return M.wait({ sessionId, childId, invited: false });
  },
  /* The junior: sessions they are invited to help in (not ended). */
  sessions: () => {
    const s = juniorMe(), db = M.db(), now = Date.now(), out = [];
    for (const [id, list] of Object.entries(db.juniorInvites || {})) {
      if (!list.some(x => x.childId === s.childId && !x.removedAt)) continue;
      let slot; try { slot = slotFor(id); } catch (e) { continue; }
      const st = savedRoom(id, slot.start), ended = st?.status === 'ended' || now > slot.start + (slot.minutes + 10) * 6e4;
      if (ended) continue;
      const lead = db.users[slot.t.facilitatorId];
      out.push({ sessionId: id, squad: { name: slot.t.name, colour: slot.t.colour, ageBand: slot.t.ageBand }, start: slot.start, minutes: slot.minutes, opensAt: slot.start - OPENS, lead: lead ? { firstName: lead.firstName } : null, status: now >= slot.start - OPENS ? 'open' : 'upcoming' });
    }
    return M.wait(out.sort((a, b) => a.start - b.start));
  },
  /* The junior's view of the room. The real backend serves this through live.join with role 'junior' (docs/api/facilitator.md). */
  join: sessionId => {
    const s = juniorMe(), db = M.db(), { start, minutes } = slotFor(String(sessionId || ''));
    if (!activeInvite(db, sessionId, s.childId)) throw E('forbidden');
    { const why = juniorBlock(db, s.childId, squadOfSession(String(sessionId))); if (why) throw juniorRefuse(why); }   /* checked again at join: a family may have withdrawn */
    if (Date.now() < start - OPENS) throw E('invalid', 'The room isn’t open yet', { opensAt: start - OPENS });
    if (sessionEnded(sessionId, start) || Date.now() > start + (minutes + 10) * 6e4) throw E('invalid', 'This session has ended');
    return Promise.resolve(JuniorRoom(String(sessionId), s.childId));
  },
  /* The junior suggests a spotlight (feedId) or a Character point (childId; the lead picks which point). The lead decides. Safe to retry (key). */
  suggest: (sessionId, { kind, feedId = null, childId = null, key = null } = {}) => {
    const s = juniorMe(), db = M.db();
    if (!activeInvite(db, sessionId, s.childId)) return Promise.reject(E('forbidden'));
    const st = savedRoom(sessionId); if (!st || st.status !== 'live') return Promise.reject(E('invalid', 'The session is not running'));
    if (!['spotlight', 'character'].includes(kind)) return Promise.reject(E('invalid', null, { field: 'kind' }));
    const list = (db.juniorSuggestions = db.juniorSuggestions || {})[sessionId] = db.juniorSuggestions[sessionId] || [];
    if (key) { const k = list.find(x => x.key === key && x.by === s.childId); if (k) return M.wait({ id: k.id, status: k.status }); }
    if (kind === 'spotlight') { const f = st.feed.find(x => x.id === feedId && x.kind === 'reason' && !x.hidden); if (!f) return Promise.reject(E('invalid', null, { field: 'feedId' })); childId = f.childId; }
    else { if (!st.players[childId]) return Promise.reject(E('invalid', null, { field: 'childId' })); feedId = null; }
    const same = list.find(x => x.by === s.childId && x.status === 'open' && x.kind === kind && (kind === 'character' ? x.childId === childId : x.feedId === feedId));
    if (same) return M.wait({ id: same.id, status: same.status });
    if (list.filter(x => x.by === s.childId).length >= JC().suggestionsPerSession) return Promise.reject(E('invalid', 'No suggestions left this session', { field: 'kind' }));
    const rec = { id: M.id('js'), kind, feedId, childId, by: s.childId, at: Date.now(), status: 'open', key: key || null };
    list.push(rec); M.save();
    return M.wait({ id: rec.id, status: rec.status });
  },
  /* Lead facilitator: accept (then the console sends the spotlight or the Character point itself) or decline a junior's suggestion. */
  resolve: (sessionId, suggestionId, accept) => {
    const s = me(); leadOf(s, sessionId); const db = M.db(), x = (db.juniorSuggestions?.[sessionId] || []).find(y => y.id === suggestionId);
    if (!x) return Promise.reject(E('not_found'));
    if (x.status === 'open') { x.status = accept ? 'accepted' : 'declined'; x.resolvedAt = Date.now(); x.resolvedBy = s.userId; M.save(); }
    return M.wait({ id: x.id, status: x.status });
  },
});

/* Pure rules, for unit tests and for the backend team to port. Not API. */
M.fac = { assistFor, juniorView, summarize, summaryFromRoom, qualityFromRoom, qualityFor, nextReportAt };
})();
