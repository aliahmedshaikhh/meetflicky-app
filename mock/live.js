/* Mock backend for live sessions (Phases 2, 6 and 7): Flicky.api.live, Flicky.api.media and Flicky.api.seasons.
   Load after mock/adapter.js and mock/live-engine.js, before any app mock that uses M.flick.

   How the prototype stands in for a server: every browser tab that opens the same session joins one BroadcastChannel.
   One tab at a time is the "host" (chosen with the Web Locks API; if it closes, another tab takes over). Only the
   host runs the rules in mock/live-engine.js, keeps the session in localStorage 'flicky-live:<sessionId>', and sends
   each tab only what that person may see. So a facilitator tab and three child tabs on one computer behave like a
   real room. The real backend replaces all of this with a server function plus a realtime channel per session
   (Supabase Realtime), and LiveKit for voice and video. See API-CONTRACT.md, section "Live sessions".

   Phase 6 and 7 (docs/api/ladder.md, "Rounds, seasons and replays"): session plans (bonus moments, the debate format),
   squad vs squad and finale sessions, seasons and standings, catch-up rooms, replays (highlights), Fallacy cards and
   values packs. All of it is decided here, on the "server"; the pages only read and send commands.

   Prototype only (not API): absent squad-mates are played by bots, and a demo session can be made to start now:
   Flicky.mock.demoSession(squadId, { inMinutes, minutes }), Flicky.mock.demoSpecial(kind, squadIds, { inMinutes, minutes })
   and Flicky.mock.liveBots(false). */
(() => {
'use strict';
const F = window.Flicky;
const M = F.mock;
const Eng = window.FlickyLive;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const L = (s, v) => F.L(s, v);
const KEY = id => `flicky-live:${id}`;
const TAB = Math.random().toString(36).slice(2, 10);
const BEAT_MS = 2000;

/* ---------- config this file adds (the real backend keeps it in config) ----------
   live.handSpotlightSeconds: how long a child Flick called on holds the spotlight (raise hand, rooms Flick runs).
   live.starters: sentence starters shown above the answer box; `text` goes into the box, `…` marks where to type.
   spotFake.minSeconds: Spot the fake never gets less time than this, even near the end of a round. */
M.CONFIG.live = M.CONFIG.live || {};
M.CONFIG.live.handSpotlightSeconds = M.CONFIG.live.handSpotlightSeconds ?? 30;
/* live.typingSeconds: how long "•••" stays on a child's Ladder card after their last keystroke nudge. */
M.CONFIG.live.typingSeconds = M.CONFIG.live.typingSeconds ?? 6;
M.CONFIG.live.starters = M.CONFIG.live.starters || [
  { id: 'think', text: 'I think …, because …' },
  { id: 'agree', text: 'I agree with …, because …' },
  { id: 'differ', text: 'I see it differently: …' },
  { id: 'evidence', text: 'What’s your evidence?' },
];
if (M.CONFIG.spotFake) M.CONFIG.spotFake.minSeconds = M.CONFIG.spotFake.minSeconds ?? 20;

/* ---------- Flick (Phase 3): the mock of the server's referee function ----------
   M.flick.judge({ text, lang, alt?, question, side, round, childAge, changedFrom? }) -> the verdict JSON described in
   docs/api/flick.md. The real server asks the Anthropic API first (when config.features.flickAI is on) and falls back to
   the same rule-based judge the engine carries (mock/live-engine.js, FlickyLive.flick). The room calls it on the host,
   with the language from the squad and the child's profile; a browser never sends a verdict. */
M.flick = {
  judge: input => { const v = Eng.flick.judge(input, cfg()); return cfg().features?.flickAI ? { ...v, source: 'ai-mock' } : v; },
  safety: text => Eng.flick.safety(text, cfg()),
};

/* ---------- sessions: ids, setup, permissions ---------- */
const ymdIn = (ms, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

/* ---------- the schedule, shared by every app ---------- */
const DAY = 864e5;
const zonedAt = (y, mo, d, h, mi, tz) => {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(guess).map(x => [x.type, x.value]));
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return guess - (asLocal - guess);
};
const holidayOn = ymd => (M.CONFIG.holidays || []).find(h => ymd >= h.from && ymd <= h.to) || null;
/* School hours (config.matching.schoolHours: { days, bands: { '<band>': { from, to } } }): does a session at wall time
   hh:mm on weekday wd, lasting mins, overlap them for this age band? Checked in the squad's zone; placement also checks
   the child's own zone (M.inSchoolHours with the family's tz). */
const hmOf = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
M.schoolHoursClash = (band, wd, startMin, mins) => {
  const SH = M.CONFIG.matching?.schoolHours, b = SH?.bands?.[band]; if (!b) return false;
  return (SH.days || [1, 2, 3, 4, 5]).includes(wd) && startMin < hmOf(b.to) && startMin + mins > hmOf(b.from);
};
/* Is the session starting at `at` inside school hours for `band`, in zone `tz`? */
M.inSchoolHours = (at, tz, band, mins = 45) => {
  try { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at)).map(x => [x.type, x.value]));
    return M.schoolHoursClash(band, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), (+p.hour % 24) * 60 + +p.minute, mins); } catch (e) { return false; }
};
/* A squad's session slots from its days and time: [{ at, ymd, holiday, schoolHours }]. A slot inside school hours for
   the squad's age band is still listed (a squad's real sessions never vanish) but marked schoolHours: true, so the
   portal can warn; matching and moves refuse such a squad for a child. */
M.slots = (squad, n = 3, from = Date.now(), { holidays = false } = {}) => {
  if (!squad?.days?.length) return [];
  const [h, mi] = String(squad.time || '16:00').split(':').map(Number), out = [];
  const mins = M.CONFIG.plans[squad.type]?.minutes || 45;
  for (let k = 0; k < 90 && out.length < n; k++) {
    const ymd = ymdIn(from + k * DAY, squad.tz), [y, mo, d] = ymd.split('-').map(Number);
    const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
    if (!squad.days.includes(wd)) continue;
    const hol = holidayOn(ymd); if (hol && !holidays) continue;
    const at = zonedAt(y, mo, d, h, mi, squad.tz);
    if (at + mins * 6e4 > from && !out.some(x => x.at === at)) out.push({ at, ymd, holiday: hol ? hol.label : null, ...(M.schoolHoursClash(squad.ageBand, wd, h * 60 + mi, mins) ? { schoolHours: true } : {}) });
  }
  return out;
};
/* The squad's next session times (ms), skipping holidays. */
M.schedule = (squad, n = 3, from = Date.now()) => M.slots(squad, n, from).map(x => x.at);

M.extend('sessions', {
  /* A child's next sessions, for the child or their parent. The first upcoming one carries the question.
     Each has the session id to pass to live.join(). In the prototype a demo session (Flicky.mock.demoSession) comes first. */
  upcoming: (childId, n = 6) => {
    const s = M.need('child', 'parent'), db = M.db(), cid = childId || s.childId;
    const c = db.children[cid]; if (!c) throw E('not_found'); M.ownChild(cid);
    const t = c.squadId && db.squads[c.squadId]; if (!t) return M.wait([]);
    const plan = M.CONFIG.plans[t.type] || {}, per = plan.perWeek || 2, week = c.week || 1;
    const fac = t.facilitatorId && db.users[t.facilitatorId];
    const base = { childId: cid, squadId: t.id, tz: t.tz, mode: t.type === 'squadlive' ? 'voice' : 'text', facilitator: fac ? { firstName: fac.firstName } : null };
    const out = M.slots(t, n, Date.now(), { holidays: true }).map((x, i) => {
      const sk = (db.skips || []).find(k => k.childId === cid && k.date === x.ymd);
      return { ...base, id: `${t.id}_${x.ymd}`, date: x.ymd, at: x.at, minutes: plan.minutes, holiday: x.holiday, skipped: sk ? { reason: sk.reason } : null,
        week: Math.min(M.CONFIG.season?.weeks || 12, week + Math.floor(i / per)), first: week === 1 && i === 0, question: null, demo: false };
    });
    const d = db.liveDemo?.[t.id];
    if (d && Date.now() < d.startsAt + (d.minutes + 10) * 6e4) out.unshift({ ...base, id: `${t.id}_demo`, date: ymdIn(d.startsAt, t.tz), at: d.startsAt, minutes: d.minutes, holiday: null, skipped: null, week, first: week === 1, question: null, demo: true });
    /* squad vs squad sessions and finales the squad is in (Phase 6) */
    for (const sp of Object.values(db.specialSessions || {})) if (sp.squadIds.includes(t.id) && Date.now() < sp.startsAt + (sp.minutes + 10) * 6e4)
      out.push({ ...base, id: sp.id, kind: sp.kind, date: ymdIn(sp.startsAt, t.tz), at: sp.startsAt, minutes: sp.minutes, holiday: null, skipped: null, week, first: false, question: L(sp.questionKey || questionOf(db, t.id).key), demo: false,
        squads: sp.squadIds.map(id => ({ id, name: db.squads[id]?.name || '' })), seasonId: sp.seasonId || null });
    out.sort((a, b) => a.at - b.at);
    const next = out.find(x => !x.holiday && !x.skipped && !x.kind); if (next) next.question = questionOf(db, t.id).text;
    return M.wait(out.slice(0, n).map(x => ({ kind: 'regular', ...x })));
  },
});

/* The room is the "server": it reads the full config, answer keys included (Catch Flick's flaw, Spot the fake), never
   the stripped copy a page got from config.get() (F.config). */
let cfgMemo = null, cfgKey = null;
const cfg = () => { const k = JSON.stringify(M.db().configPatch || {}); if (!cfgMemo || k !== cfgKey) { cfgMemo = M.fullConfig(); cfgKey = k; } return cfgMemo; };
/* The question a squad debates: db.squadQuestion[squadId] = { key, text } (set by the question vote), else the shared
   db.currentQuestion. `key` is the question bank's English text (stable, feeds Catch Flick and Spot the fake banks). */
/* Before a squad votes, the default comes from config.live.defaultQuestions[ageBand]: teens never get the children's one. */
function questionOf(db, squadId) {
  const band = db.squads?.[squadId]?.ageBand, defs = cfg().live?.defaultQuestions || {};
  const cur = db.currentQuestion && typeof db.currentQuestion === 'object' ? db.currentQuestion[band] : null;
  const tq = db.squadQuestion?.[squadId], key = tq?.key || tq?.text || cur || defs[band] || (typeof db.currentQuestion === 'string' ? db.currentQuestion : null) || defs['8-10'] || 'Should homework be banned?';
  const tr = L(key);
  return { key, text: tr !== key ? tr : (tq?.text || key) };
}
M.questionOf = questionOf;
/* A session id is `<squadId>_<YYYY-MM-DD>` (the day in the squad's time zone), or `<squadId>_demo` in the prototype. */
M.sessionId = (squadId, startsAt) => `${squadId}_${ymdIn(startsAt, M.db().squads[squadId]?.tz)}`;
function slotOf(id) {
  const db0 = M.db();
  /* a catch-up room (one child, a missed session) and squad vs squad or finale sessions have their own records */
  const cu = db0.catchupRooms?.[id];
  if (cu) { const t = db0.squads[cu.squadId]; if (!t) throw E('not_found'); return { squad: t, squads: [t], startsAt: cu.startsAt, minutes: cu.minutes, demo: false, catchup: cu }; }
  const sp = db0.specialSessions?.[id];
  if (sp) { const ts = sp.squadIds.map(x => db0.squads[x]).filter(Boolean); if (ts.length < 2) throw E('not_found'); return { squad: ts[0], squads: ts, startsAt: sp.startsAt, minutes: sp.minutes, demo: false, special: sp }; }
  const i = id.lastIndexOf('_'); if (i < 1) throw E('not_found');
  const squadId = id.slice(0, i), day = id.slice(i + 1), db = M.db(), t = db.squads[squadId];
  if (!t) throw E('not_found');
  const plan = cfg().plans[t.type] || {};
  if (day === 'demo') { const d = db.liveDemo?.[squadId]; if (!d) throw E('not_found'); return { squad: t, squads: [t], startsAt: d.startsAt, minutes: d.minutes, demo: true }; }
  const at = M.slots(t, 120, Date.now() - 60 * 864e5, { holidays: true }).find(x => x.ymd === day)?.at; /* up to 60 days back, for attendance */
  if (!at) throw E('not_found');
  return { squad: t, squads: [t], startsAt: at, minutes: plan.minutes || 45, demo: false };
}
/* Who may open a room: its squads' children and facilitators, and observing staff. A catch-up room is its one child's. */
function actorFor(slot) {
  const s = M.need('child', 'facilitator', 'admin:owner', 'admin:safeguarding', 'admin:programme');
  const squads = slot.squads || [slot.squad];
  if (s.role === 'child') {
    if (slot.catchup ? slot.catchup.childId !== s.childId : !squads.some(t => t.id === M.db().children[s.childId]?.squadId)) throw E('forbidden');
    return { role: 'child', childId: s.childId };
  }
  /* Phase 6: the facilitator who supervises an Playground squad (squad.supervisorId) joins as staff, observer-style. */
  if (s.role === 'facilitator' && !slot.catchup && !squads.some(t => t.facilitatorId === s.userId) && squads.some(t => t.type === 'playground' && t.supervisorId === s.userId)) return { role: 'admin', userId: s.userId, staffRole: 'supervisor' };
  if (s.role === 'facilitator') { if (slot.catchup || !squads.some(t => t.facilitatorId === s.userId)) throw E('forbidden'); return { role: 'facilitator', userId: s.userId }; }
  return { role: 'admin', userId: s.userId, staffRole: s.staffRole };
}
/* A parent watching (Phase 6, watch only): features.parentObserver is on, their own child is in the squad, and every family
   in the squad opted in (mock/parent.js M.observeRules, or the same db.observeOptIns fields). Status and the number of
   watchers are checked by the room. Voice (listen only) needs every family's voice opt-in and a voice room. */
const observeOn = db => !!(db.configPatch?.features?.parentObserver ?? cfg().features?.parentObserver);
function observeRulesOf(db, squadId) {
  if (typeof M.observeRules === 'function') return M.observeRules(db, squadId);
  const fams = [...new Set(Object.values(db.children).filter(c => c.squadId === squadId && !c.suspended).map(c => c.familyId))], o = db.observeOptIns?.[squadId] || {}, t = db.squads[squadId];
  const watch = fams.filter(f => o[f]?.watch).length, voice = fams.filter(f => o[f]?.watch && o[f]?.voice).length;
  return { families: fams.length, watchOptedIn: watch, voiceOptedIn: voice, allowed: fams.length > 0 && watch === fams.length, voice: !!t && t.type === 'squadlive' && fams.length > 0 && voice === fams.length };
}
function observerFor(slot) {
  const s = M.need('parent'), db = M.db();
  if (!observeOn(db)) throw E('unavailable', 'Watching sessions isn’t switched on yet');
  if (slot.catchup || slot.special) throw E('forbidden');
  const kids = Object.values(db.children).filter(c => c.familyId === s.familyId && c.squadId === slot.squad.id && !c.suspended);
  if (!kids.length) throw E('forbidden');
  const rules = observeRulesOf(db, slot.squad.id);
  if (!rules.allowed) throw E('forbidden', 'Every family in the squad has to agree first', { reason: 'opt_in' });
  return { actor: { role: 'observer', userId: s.userId, familyId: s.familyId, childIds: kids.map(c => c.id) }, voice: !!rules.voice };
}
/* A child's step on their squad's Ladder now (db.ladder[squadId][childId], 1 = top), or null if they are new to it. */
function stepOf(db, squad, c) {
  const v = db.ladder?.[squad.id]?.[c.id];
  return Number.isInteger(+v) && +v >= 1 ? +v : null;
}
/* A session's plan (Phase 6/7): the bonus moments and the format. db.sessionPlans[sessionId], else db.squadPlans[squadId],
   else config.live.bonus. The debate format is only for the age bands in config.debate.ageBands. */
function planOf(db, sessionId, squad) {
  const C = cfg(), p = { ...(db.squadPlans?.[squad.id] || {}), ...(db.sessionPlans?.[sessionId] || {}) };
  const debateOk = (C.debate?.ageBands || []).includes(squad.ageBand);
  return { bonus: Array.isArray(p.bonus) ? p.bonus : (C.live?.bonus || Eng.BONUS), format: p.format === 'debate' && debateOk ? 'debate' : 'rounds' };
}
const packOf = t => (cfg().valuesPacks?.[t.valuesPack] ? t.valuesPack : cfg().live?.defaultValuesPack || 'fairPlay');
/* ladder: false for squad vs squad rooms (several squads together: nobody's own Ladder step carries in). */
const member = (db, t, c, ladder, extra) => ({ id: c.id, firstName: c.firstName, colour: c.colour, icon: c.icon || null, world: c.world || null, step: ladder ? stepOf(db, t, c) : null, charge: ladder ? db.facProgress?.[c.id]?.charge || 0 : 0, age: c.age ?? null, lang: c.language || t.language || 'en', ...extra });
function setupFor(id, slot) {
  const db = M.reload(), t = slot.squad, fac = t.facilitatorId && db.users[t.facilitatorId];
  /* squad vs squad and finales: every squad's children in one room, each with their squad as their team. Ladders don't carry. */
  if (slot.special) {
    const sp = slot.special, kids = slot.squads.flatMap(x => Object.values(db.children).filter(c => c.squadId === x.id).map(c => member(db, x, c, false, { team: x.id })));
    const facs = slot.squads.map(x => x.facilitatorId).filter(Boolean), lead = facs.length ? db.users[facs[0]] : null;
    const q = sp.questionKey ? { key: sp.questionKey, text: L(sp.questionKey) } : questionOf(db, t.id);
    return { id, kind: sp.kind, seasonId: sp.seasonId || null, squad: { id: t.id, name: sp.name || slot.squads.map(x => x.name).join(' · '), type: lead ? 'squadlive' : 'playground', max: kids.length, language: t.language || 'en' },
      startsAt: slot.startsAt, minutes: slot.minutes, question: q.text, questionKey: q.key, members: kids,
      facilitator: lead ? { userId: lead.id, firstName: lead.firstName } : null, coFacilitators: facs.slice(1),
      teams: slot.squads.map(x => ({ id: x.id, name: x.name, colour: x.colour || null, facilitatorId: x.facilitatorId || null })),
      bonus: planOf(db, id, t).bonus, valuesPack: packOf(t) };
  }
  const cu = slot.catchup, plan = planOf(db, cu ? cu.sessionId : id, t);
  const q = cu ? { key: cu.questionKey, text: L(cu.questionKey) } : questionOf(db, t.id);
  return {
    id, kind: cu ? 'catchup' : db.livePractice?.[id]?.startsAt === slot.startsAt ? 'practice' : 'regular',
    /* a catch-up room is run by Flick, like Playground, whatever the squad's plan */
    squad: { id: t.id, name: t.name, type: cu ? 'playground' : t.type, max: t.max || 10, language: t.language || 'en' }, startsAt: slot.startsAt, minutes: slot.minutes,
    question: q.text, questionKey: q.key, format: plan.format, bonus: plan.bonus, valuesPack: packOf(t),
    /* Flick reads each child's language from their profile (and the squad's), and their age, never from a browser */
    members: Object.values(db.children).filter(c => c.squadId === t.id).map(c => member(db, t, c, true)),
    facilitator: !cu && fac ? { userId: fac.id, firstName: fac.firstName } : null,
  };
}

/* ---------- what a finished session leaves behind ---------- */
M.liveHooks = M.liveHooks || [];   /* app mocks add (state, results) => {} to write recaps and the like */
/* Hooks run for a squad's own sessions (regular, and practice). Squad vs squad and finale rooms hold children of several
   squads, so only hooks marked `special = true` run for them (no facilitator recap mixes two squads). A catch-up room runs
   none: it changes nothing but the child's XP and cards. */
const specialHook = fn => { fn.special = true; return fn; };
/* The first hook, in this shared file so it runs in whichever tab hosts the room. */
M.liveHooks.push(specialHook((st, res, db) => {
  /* each child's best line, whether they gave an example, and their Face-offs */
  for (const r of res) {
    const out = db.sessionResults?.[r.childId];
    if (!out || out.sessionId !== st.id) continue;
    const mine = st.feed.filter(f => f.kind === 'reason' && f.childId === r.childId);
    const best = mine.reduce((x, y) => ((y.points || 0) > (x?.points || 0) ? y : x), null);
    out.line = best ? best.text : '';
    out.example = mine.some(f => f.judge?.example);
    out.faceoffs = st.feed.filter(f => f.kind === 'faceoff' && (f.childId === r.childId || f.against === r.childId))
      .map(f => ({ vsId: f.childId === r.childId ? f.against : f.childId, challenger: f.childId === r.childId, won: f.childId === r.childId ? !!f.won : !f.won }));
  }
  /* a practice room (live.practice) doesn't count: put the Ladder back, drop its attendance and scores. A later demo with the
     same id is matched by start time. The practice snapshot is { ladder, ladderAt, facProgress } (mock/ladder.js). */
  const prac = db.livePractice?.[st.id]?.startsAt === st.startsAt ? db.livePractice[st.id] : null;
  if (prac) {
    for (const r of res) { const out = db.sessionResults?.[r.childId]; if (out?.sessionId === st.id) out.practice = true; }
    db.ladder = db.ladder || {}; db.ladder[st.squadId] = prac.ladder || {};
    for (const [id, v] of Object.entries(prac.facProgress || {})) if (db.facProgress) db.facProgress[id] = v;
    if (db.attendance) delete db.attendance[st.id];
    for (const id of Object.keys(db.sessionScores || {})) db.sessionScores[id] = db.sessionScores[id].filter(x => x.sessionId !== st.id);
    if (db.ladderAt) { if (prac.ladderAt == null) delete db.ladderAt[st.squadId]; else db.ladderAt[st.squadId] = prac.ladderAt; }
    delete db.livePractice[st.id];
  }
}));

/* ---------- Phase 6: what else a session leaves behind (server-side in the real backend) ---------- */
/* Fallacy cards: db.fallacyCards[childId] = [{ id, at, sessionId }]. Safe to run twice for the same session. */
function addCards(db, childId, cards, sessionId, at) {
  if (!cards?.length) return;
  db.fallacyCards = db.fallacyCards || {};
  const list = db.fallacyCards[childId] = db.fallacyCards[childId] || [];
  if (list.some(x => x.sessionId === sessionId)) return; /* this session's cards are in already */
  for (const id of cards) list.push({ id, at, sessionId });
}
M.liveHooks.push(specialHook((st, res, db) => {
  if (st.kind === 'practice') return;
  const C = cfg();
  /* what this session was about, for replays and catch-ups */
  (db.sessionMeta = db.sessionMeta || {})[st.id] = { kind: st.kind, question: st.question, questionKey: st.questionKey, at: st.startedAt || st.startsAt, endedAt: st.endedAt,
    squadIds: st.teams ? st.teams.map(t => t.id) : [st.squadId], format: st.format, result: st.result || null, noShow: st.noShow || null };
  /* Replays: the best reasons, first names only (childId stays on the server, to mark a child's own line) */
  const hl = Eng.highlights(st, C.highlights || {});
  (db.highlights = db.highlights || {})[st.id] = hl.map(h => ({ ...h, childId: st.feed.find(f => f.id === h.feedId)?.childId || null }));
  for (const r of res) addCards(db, r.childId, r.cards, st.id, st.endedAt);
  addToSeason(st, res, db);
  /* Formal debates: each child's own speeches for their portfolio, db.debateTurns[childId] = [{ sessionId, at, kind, question, text }]
     (kind: opening | rebuttal | closing). Hidden or trimmed lines are left out. Once per session. */
  if (st.format === 'debate') {
    db.debateTurns = db.debateTurns || {};
    const flagged = new Set((st.flags || []).map(x => x.feedId).filter(Boolean)); /* a line Flick or a grown-up flagged stays out */
    for (const f of st.feed) {
      if (f.kind !== 'reason' || !f.turn || !f.childId || f.hidden || f.redacted || f.safety || flagged.has(f.id) || st.players[f.childId]?.bot) continue;
      const list = db.debateTurns[f.childId] = db.debateTurns[f.childId] || [];
      if (list.some(x => x.sessionId === st.id && x.at === f.at && x.text === f.text)) continue;
      list.push({ sessionId: st.id, at: f.at, kind: f.turn, question: st.question, text: f.text });
    }
  }
}));

/* ---------- seasons (Phase 6) ---------- */
const ymdNow = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const seasonOn = ymd => (cfg().seasons || []).find(x => ymd >= x.from && ymd <= x.to) || null;
const placeOf = t => ({ city: t.city || cfg().places?.[t.tz]?.city || null, country: t.country || cfg().places?.[t.tz]?.country || null });
/* A session adds, for each squad in it, the squad's average Sparks per child who came (config.seasonScoring). A squad that wins a
   squad vs squad session adds versusWin; the finale's winner adds finaleWin. Each session counts once. */
function addToSeason(st, res, db) {
  const season = st.seasonId ? (cfg().seasons || []).find(x => x.id === st.seasonId) : seasonOn(ymdNow(st.startedAt || st.startsAt));
  if (!season) return;
  const sc = cfg().seasonScoring || {};
  /* stored shape (read by the student app and portal): { squads: [{ id, points, sessions }], cities: [{ id, points, squads }],
     countries: [{ id, points, squads }], counted: [sessionId], updatedAt } */
  const S = (db.seasonStandings = db.seasonStandings || {})[season.id] = db.seasonStandings[season.id] || { squads: [], cities: [], countries: [], counted: [], updatedAt: null };
  /* Saved standings may lack a list, or keep one as { id: points } (the portal's seed); the readers accept both. */
  for (const k of ['squads', 'cities', 'countries']) if (!Array.isArray(S[k])) S[k] = Object.entries(S[k] || {}).map(([id, v]) => (typeof v === 'number' ? { id, points: v, ...(k === 'squads' ? { sessions: 0 } : { squads: [] }) } : { id, ...v }));
  S.counted = S.counted || [];
  if (S.counted.includes(st.id)) return;
  const squadIds = st.teams ? st.teams.map(t => t.id) : [st.squadId];
  for (const tid of squadIds) {
    const came = res.filter(r => r.attended && (!st.teams || r.team === tid));
    let pts = came.length ? Math.round(came.reduce((a, r) => a + r.earned, 0) / came.length) : 0;
    if (st.teams && st.result?.winner === tid) pts += st.kind === 'finale' ? sc.finaleWin || 0 : sc.versusWin || 0;
    let T = S.squads.find(x => x.id === tid); if (!T) S.squads.push(T = { id: tid, points: 0, sessions: 0 });
    T.points += pts; T.sessions++;
  }
  S.counted.push(st.id); S.updatedAt = Date.now();
  /* cities and countries: the average of their squads' points */
  const by = k => { const g = {}; for (const T of S.squads) { const t = db.squads[T.id]; const key = t && placeOf(t)[k]; if (!key) continue; (g[key] = g[key] || []).push(T.points); } return Object.entries(g).map(([key, l]) => ({ id: key, points: Math.round(l.reduce((a, b) => a + b, 0) / l.length), squads: l.length })).sort((a, b) => b.points - a.points); };
  S.squads.sort((a, b) => b.points - a.points);
  S.cities = by('city'); S.countries = by('country');
}

/* A catch-up room ends: the Ladder, attendance and the squad's results stay as they were; Sparks become XP (config.catchup.xpPerPoint). */
function finishCatchup(st, res, db) {
  const cu = db.catchupRooms?.[st.id]; if (!cu || cu.doneAt) return;
  const r = res.find(x => x.childId === cu.childId) || { earned: 0, reasons: 0, cards: [], characterPoints: {} };
  const xp = r.earned * (cfg().catchup?.xpPerPoint ?? 0), c = db.children[cu.childId];
  if (c) c.xp = (c.xp || 0) + xp;
  cu.doneAt = st.endedAt; cu.result = { earned: r.earned, xp, reasons: r.reasons, characterPoints: r.characterPoints || {}, cards: r.cards || [] };
  /* what the student app reads ("Caught up ✓"): db.catchups[childId][missedSessionId] = { at, xp, earned } */
  db.catchups = db.catchups || {}; (db.catchups[cu.childId] = db.catchups[cu.childId] || {})[cu.sessionId] = { at: st.endedAt, xp, earned: r.earned };
  addCards(db, cu.childId, r.cards, st.id, st.endedAt);
}
function finish(st) {
  const db = M.reload(), res = Eng.results(st);
  if (st.kind === 'catchup') { finishCatchup(st, res, db); M.save(); return; }
  const special = st.kind === 'versus' || st.kind === 'finale';
  db.ladder = db.ladder || {}; db.ladder[st.squadId] = db.ladder[st.squadId] || {};
  db.attendance = db.attendance || {}; db.attendance[st.id] = {};
  db.sessionResults = db.sessionResults || {};
  /* Logic and Character scores per child per session, for the Saturday parent report:
     db.sessionScores[childId] = [{ sessionId, at, kind, logic, character, characterPoints, side }] (once per session). */
  db.sessionScores = db.sessionScores || {};
  for (const r of res) {
    if (!special) { /* squad vs squad rooms hold several squads, so nobody's own Ladder step changes */
      db.ladder[st.squadId][r.childId] = r.stepTo;
      if (db.facProgress?.[r.childId]) { db.facProgress[r.childId].step = r.stepTo; db.facProgress[r.childId].charge = r.charge; }
    }
    db.attendance[st.id][r.childId] = { attended: r.attended, minutes: r.minutes, late: r.late };
    if (!r.attended) continue;
    const list = db.sessionScores[r.childId] = (db.sessionScores[r.childId] || []).filter(x => x.sessionId !== st.id);
    const side = st.players[r.childId]?.side || null; /* the child's stand at the end (session cards) */
    /* Phase B5: what the weekly report needs. The child's own best line only, and never one Flick hid, trimmed or flagged. */
    const flagged = new Set((st.flags || []).map(x => x.feedId).filter(Boolean));
    const said = (st.feed || []).filter(f => f.kind === 'reason' && f.childId === r.childId);
    const best = said.filter(f => !f.hidden && !f.redacted && !f.safety && !flagged.has(f.id) && f.text).sort((a, b) => (!!b.spotlit - !!a.spotlit) || ((b.points || 0) - (a.points || 0)))[0];
    list.push({ sessionId: st.id, at: st.endedAt, kind: st.kind, logic: r.logic, character: r.character, characterPoints: r.characterPoints, side,
      question: st.question || null, best: best ? best.text : null, bestPoints: best ? best.points || 0 : 0, reasons: r.reasons || 0, examples: said.filter(f => f.judge?.example).length,
      changedMind: !!r.changedMind, steelmen: r.steelmen || 0, caught: r.caught || 0, stepFrom: r.stepFrom, stepTo: r.stepTo, squadId: st.squadId });
    db.sessionResults[r.childId] = { sessionId: st.id, kind: st.kind, format: st.format, live: true, at: st.endedAt, claimed: false, side, earned: r.earned, stepFrom: r.stepFrom, stepTo: r.stepTo, steps: st.steps, ladderCounts: !special,
      logic: r.logic, character: r.character, characterPoints: r.characterPoints,
      moves: r.moves, changedMind: r.changedMind, reasons: r.reasons, caught: r.caught || 0, disputesWon: r.disputesWon || 0, cards: r.cards || [], fakeRight: r.fakeRight || 0, steelmen: r.steelmen || 0,
      team: r.team, teamResult: special ? st.result : null, ladder: special ? [] : Object.values(st.players).sort((a, b) => a.step - b.step).map(p => ({ id: p.id, firstName: M.publicName(p.firstName), step: p.step })) };
  }
  if (!special) { db.ladderAt = db.ladderAt || {}; db.ladderAt[st.squadId] = st.endedAt; }
  for (const h of M.liveHooks) { if (special && !h.special) continue; try { h(st, res, db); } catch (e) { console.error('[Flicky mock] live hook failed', e); } }
  M.save();
}

/* ---------- bots (prototype only) ---------- */
const BOT_LINES = [
  'No, because practising helps you remember. For example, my spelling got better.',
  'Yes, because kids need time to rest and play after school.',
  'It depends, because some homework is useful and some is just copying.',
  'No, because you forget things otherwise. For example, my cousin forgot his times tables last summer.',
  'Yes, because it’s boring.',
  'Yes, because it takes time away from sport and family.',
];
const BOT_FAKE = ['It sounds too surprising to be true.', 'Nobody says who found this out.', 'I have read about this in a science book.'];
const BOT_STEEL = ['The other side has a point, because some homework helps you practise.', 'Kids on the other side are right that rest helps, because tired brains forget things.'];
const botsOn = () => M.db().liveBots !== false && !/[?&]bots=0\b/.test(location.search);

/* ---------- flags to the safeguarding queue ----------
   Flick's flags and children's 🚩 reach the facilitator's console at once. Some also go to the safeguarding team's
   queue (db.safety, read by the portal's safetyFlags()): every flag from Playground (no adult in the room), and anything
   at or above config.flick.safety.toSafeguarding.squadlive from Facilitated sessions. Self-harm and distress are always urgent.
   The quote is the child's original words: only safeguarding staff see it. */
const PORTAL_CATEGORY = { selfHarm: 'upset', distress: 'upset', threat: 'violent_words', bullying: 'unkind_words', insult: 'unkind_words', personalInfo: 'personal_details', link: 'link',
  unkind: 'unkind_words', private: 'personal_details', upset: 'upset', other: 'child_report' };
/* Report refs are made on the server: random, not guessable, unique. */
M.safetyRef = (db = M.db()) => { const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let r; do { r = 'FL-S-'; try { const a = new Uint8Array(8); crypto.getRandomValues(a); r += [...a].map(b => abc[b % abc.length]).join(''); } catch (e) { for (let i = 0; i < 8; i++) r += abc[Math.floor(Math.random() * abc.length)]; } } while ((db.safety || []).some(x => x.ref === r)); return r; };
function toSafeguarding(st, events) {
  const flags = events.filter(e => e.type === 'flag' && e.source !== 'facilitator');
  if (!flags.length) return;
  const conf = cfg().flick?.safety?.toSafeguarding || {}, P = Eng.flick.PRIORITY;
  const db = M.reload(); db.safety = db.safety || [];
  for (const e of flags) {
    const f = st.flags.find(x => x.id === e.flagId); if (!f) continue;
    const rule = conf[st.plan] || 'urgent';
    if (rule !== 'all' && P.indexOf(f.priority) < P.indexOf(rule)) continue;
    /* the child's own report is already there: link it. Only a record that same child made, and never lowering its priority. */
    const mine = f.reportRef && f.source === 'child' ? db.safety.find(y => y.ref === f.reportRef && y.by === f.childId && y.source === 'child') : null;
    if (mine) {
      if (!mine.sessionId) mine.sessionId = st.id;
      if (P.indexOf(f.priority) > P.indexOf(mine.priority)) { mine.priority = f.priority; mine.severity = P.indexOf(f.priority) >= P.indexOf('high') ? 'high' : 'med'; }
      if (f.aboutId) mine.aboutIds = [...new Set([...(mine.aboutIds || []), f.aboutId])];
      continue;
    }
    const line = f.feedId ? st.feed.find(x => x.id === f.feedId) : null;
    const quote = line ? (line.original || line.text) : (f.excerpt || '');
    db.safety.unshift({ id: M.id('sf'), ref: M.safetyRef(db), at: f.at, squadId: st.squadId, sessionId: st.id, flickFlagId: f.id,
      childIds: [f.childId, f.aboutId].filter(Boolean), category: PORTAL_CATEGORY[f.kinds[0]] || 'other', kinds: f.kinds, priority: f.priority,
      severity: P.indexOf(f.priority) >= P.indexOf('high') ? 'high' : 'med',
      quotes: quote ? [{ childId: f.childId, text: quote }] : [], actions: [], note: '', by: f.source, source: f.source === 'child' ? 'child' : 'flick', status: 'open' });
  }
  M.save();
}

M.toSafeguarding = toSafeguarding; /* for tests */

/* ---------- the host ---------- */
function Host(id, slot, send) {
  let st = null; const tabs = new Map(); const plan = new Map(); let timer = null;
  const load = () => {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch (e) { return null; } })();
    st = saved && saved.v === Eng.VERSION && saved.startsAt === slot.startsAt ? saved : Eng.create(setupFor(id, slot), cfg());
    if (st.status === 'ended') return;
    /* a new host takes over: everyone's minutes so far are kept, nobody becomes late, and tabs say hello again */
    st = Eng.apply(st, { type: 'handover' }, { role: 'system' }, Date.now(), cfg()).state;
  };
  const save = () => { try { localStorage.setItem(KEY(id), JSON.stringify(st)); } catch (e) { /* storage full: the room still runs */ } };
  /* each tab hears only what its person may: children never get flags or other children's verdicts */
  const broadcast = events => {
    for (const [tab, info] of tabs) send({ k: 'state', to: tab, view: Eng.view(st, info.actor), events: events.map(e => Eng.eventFor(e, info.actor, st)).filter(Boolean) });
  };
  const ctx = { judge: input => M.flick.judge(input) }; /* the server's Flick */
  const run = (cmd, actor, now = Date.now()) => {
    const was = st.status;
    const out = Eng.apply(st, cmd, actor, now, cfg(), ctx);
    st = out.state; save();
    toSafeguarding(st, out.events);
    if (was !== 'ended' && st.status === 'ended') finish(st);
    if (out.events.length || cmd.type === 'join') broadcast(out.events);
    return out.events;
  };
  const onlineActors = () => new Set([...tabs.values()].map(t => JSON.stringify(t.actor)));
  const step = () => {
    const now = Date.now();
    /* tabs that stopped sending heartbeats have gone */
    for (const [tab, info] of tabs) if (now - info.beat > Eng.DEFAULTS.absentAfterSeconds * 1000) {
      tabs.delete(tab);
      if (!onlineActors().has(JSON.stringify(info.actor)) && st.status !== 'ended') { try { run({ type: 'leave' }, info.actor, now); } catch (e) { /* already gone */ } }
    }
    const out = Eng.tick(st, now, cfg());
    if (out.state !== st) { const was = st.status; st = out.state; save(); toSafeguarding(st, out.events); if (was !== 'ended' && st.status === 'ended') finish(st); broadcast(out.events); }
    if (st.status === 'ended') return;
    demoFacilitator(now);
    /* On the real server (M.serverMode) bots only fill demo sessions; a catch-up room is always played with Flick's practice buddies. */
    if ((botsOn() && (!M.serverMode || slot.demo)) || st.kind === 'catchup') bots(now);
  };
  /* Prototype: a demo session for a facilitated squad runs itself when no facilitator has joined. */
  const demoFacilitator = now => {
    if (!slot.demo || st.plan !== 'squadlive' || st.facilitator?.online) return;
    const sys = { role: 'system' }; /* the prototype's stand-in facilitator acts as the server would */
    const share = cfg().live?.playgroundShares || Eng.DEFAULTS.playgroundShares, total = st.minutes * 6e4;
    const C = cfg(), since = s => st.status === 'live' && now >= st.roundStartedAt + s * 1000;
    try {
      if (st.status === 'waiting' && now >= st.startsAt) run({ type: 'start' }, sys, now);
      else if (st.format !== 'debate' && st.round === (C.flick?.catchFlick?.round ?? 3) && !st.catches && !st.faceoff && since(C.flick?.catchFlick?.playgroundDelaySeconds ?? 15)) run({ type: 'startCatch' }, sys, now);
      else if (st.bonus?.includes('fake') && st.round === (C.spotFake?.round ?? 0) && !st.fakes && since(C.spotFake?.playgroundDelaySeconds ?? 20)) run({ type: 'startFake' }, sys, now);
      else if (st.bonus?.includes('steelman') && st.round === (C.steelman?.round ?? 4) && !st.steels && !st.faceoff && since(C.steelman?.playgroundDelaySeconds ?? 5)) run({ type: 'startSteelman' }, sys, now);
      else if (st.status === 'live' && !st.faceoff && !st.catch?.open && !st.fake?.open && !st.steel?.open && !(st.format === 'debate' && st.round > 0) && now >= st.roundStartedAt + total * share[st.round]) run({ type: 'nextRound' }, sys, now);
      /* the demo has no facilitator to rule on challenges: Flick's second review does */
      for (const d of st.disputes || []) if (d.status === 'open' && now >= d.at + (cfg().flick?.disputes?.reviewSeconds ?? 6) * 1000) run({ type: 'reviewDispute', disputeId: d.id }, sys, now);
    } catch (e) { /* not yet */ }
  };
  /* will this bot's next move be a line of text? (the same order of choices as below) */
  const writes = (p, calledMe) => {
    const d = st.faceoff;
    if (d) return d.phase === 'lines' && (p.id === d.challenger || p.id === d.defender) && !d.sent[p.id === d.challenger ? 'challenger' : 'defender'];
    if (st.fake?.open) return !st.fake.answers[p.id];
    if (st.round === 0) return false;
    return calledMe || (st.turn ? p.side === st.turn.side && !st.turn.spoke[p.id] : st.format !== 'debate' && st.round === 1);
  };
  const bots = now => {
    if (st.status !== 'live') return;
    const real = new Set([...tabs.values()].filter(t => t.actor.role === 'child').map(t => t.actor.childId));
    let i = 0;
    for (const p of Object.values(st.players)) {
      i++;
      if (real.has(p.id) || (p.online && !p.bot)) continue;
      if (!p.bot) { run({ type: 'bot', childId: p.id, on: true }, { role: 'system' }, now); continue; }
      const calledMe = st.hands?.called?.childId === p.id;
      const key = `${p.id}:${st.round}:${st.faceoff?.id || ''}:${st.faceoff?.phase || ''}:${st.fake?.open ? st.fake.id : ''}:${st.steel?.open ? st.steel.id : ''}:${st.turn ? st.turn.i : ''}:${calledMe ? st.hands.called.at : ''}`;
      if (!plan.has(key)) plan.set(key, now + 1500 + ((i * 1700) % 7000));
      const a = { role: 'child', childId: p.id };
      /* a bot that is about to write something shows ••• for a moment first, like a child typing */
      if (now < plan.get(key)) { if (plan.get(key) - now <= 2500 && !p.typing && writes(p, calledMe)) { try { run({ type: 'typing', on: true }, a, now); } catch (e) { /* fine */ } } continue; }
      plan.set(key, Infinity);
      const d = st.faceoff, fighter = d && (p.id === d.challenger ? 'challenger' : p.id === d.defender ? 'defender' : null);
      try {
        if (d && d.phase === 'lines' && fighter && !d.sent[fighter]) run({ type: 'faceoffLine', text: L(BOT_LINES[i % BOT_LINES.length]) }, a, now); /* a bot answers a faceoff */
        else if (d && d.phase === 'vote' && !fighter) {
          const pick = (d.lines.challenger?.points || 0) >= (d.lines.defender?.points || 0) ? 'challenger' : 'defender';
          run({ type: 'vote', pick }, a, now);
        } else if (st.fake?.open && !st.fake.answers[p.id]) run({ type: 'fake', answer: i % 2 ? 'real' : 'fake', text: L(BOT_FAKE[i % BOT_FAKE.length]) }, a, now);
        else if (st.round === 0 && !p.side) run({ type: 'side', side: Eng.SIDES[i % (st.format === 'debate' ? 2 : 3)] }, a, now);
        else if (calledMe) run({ type: 'say', text: L(BOT_LINES[(i + 2) % BOT_LINES.length]) }, a, now); /* Flick called on this bot */
        else if (st.turn && p.side === st.turn.side && !st.turn.spoke[p.id]) run({ type: 'say', text: L(BOT_LINES[i % BOT_LINES.length]) }, a, now);
        else if (st.format !== 'debate' && st.round === 1) run({ type: 'say', text: L(BOT_LINES[i % BOT_LINES.length]) }, a, now);
        else if (st.steel?.open && !st.steel.done[p.id] && i % 2 === 0) run({ type: 'steelman', text: L(BOT_STEEL[i % BOT_STEEL.length]) }, a, now);
        else if (st.catch?.open && !st.catch.tries[p.id] && i % 3 === 0) { /* a bot has a go at Catch Flick, usually naming the wrong flaw */
          const flaws = st.catch.options || (cfg().flick?.catchFlick?.flaws || []).map(f => f.id), wrong = flaws.filter(f => f !== st.catch.flaw);
          run({ type: 'catch', flaw: wrong[i % wrong.length] || flaws[0], text: 'I think the reason doesn’t match the answer.' }, a, now); /* never shown: a miss only reaches its writer */
        } else if ((st.plan === 'playground' || st.kind === 'practice') && st.format !== 'debate' && !p.hand && st.round >= 2 && (i + st.round) % 3 === 0) run({ type: 'hand', up: true }, a, now); /* a bot sometimes raises a hand */
      } catch (e) { /* a refused bot move is fine */ }
    }
  };
  return {
    start() { load(); save(); timer = setInterval(step, 1000); },
    /* The real server loads the room and drives the clock itself (server/live.js). */
    init() { load(); save(); },
    /* The real server: which of Flick's calls would this command make? Runs it on a copy and changes nothing, so the
       server can ask the AI first, outside the room. -> [[kind, input]], kind 'judge' | 'review' | 'checkCatch' */
    dryRun(tab, cmd) {
      const t = tabs.get(tab); if (!t || !st || !cmd || typeof cmd !== 'object') return [];
      const asks = [], H = Eng.hooks, keep = { ...H };
      H.review = i => { asks.push(['review', i]); return null; }; H.checkCatch = i => { asks.push(['checkCatch', i]); return null; };
      try { const c = { ...cmd }; delete c.judge; Eng.apply(st, c, t.actor, Date.now(), cfg(), { judge: i => { asks.push(['judge', i]); return null; } }); }
      catch (e) { /* a refused command asks nothing */ }
      finally { Object.assign(H, keep); }
      return asks;
    },
    tick: () => step(),
    stop() { clearInterval(timer); },
    get state() { return st; },
    message(m) {
      if (m.k === 'hello') {
        tabs.set(m.tab, { actor: m.actor, beat: Date.now() });
        if (st.status === 'ended') { send({ k: 'state', to: m.tab, view: Eng.view(st, m.actor), events: [] }); return; }
        try { run({ type: 'join' }, m.actor); } catch (e) {
          /* a watching parent who may not come in (room full, or not waiting/live) gets nothing of the room */
          if (m.actor.role === 'observer') { tabs.delete(m.tab); send({ k: 'denied', to: m.tab, error: { code: e.code || 'invalid', message: e.message, extra: e.extra } }); return; }
          send({ k: 'state', to: m.tab, view: Eng.view(st, m.actor), events: [] });
        }
      } else if (m.k === 'beat') { const t = tabs.get(m.tab); if (t) t.beat = Date.now(); else send({ k: 'who', to: m.tab }); }
      else if (m.k === 'bye') { const t = tabs.get(m.tab); tabs.delete(m.tab); if (t && !onlineActors().has(JSON.stringify(t.actor)) && st.status !== 'ended') { try { run({ type: 'leave' }, t.actor); } catch (e) { /* fine */ } } }
      else if (m.k === 'cmd') {
        const t = tabs.get(m.tab); if (!t) { send({ k: 'ack', to: m.tab, req: m.req, error: { code: 'signed_out' } }); return; }
        const cmd = { ...m.cmd }; delete cmd.judge; /* only Flick decides; the engine never reads it anyway */
        /* what observing staff and supervisors may do is decided by the engine (FlickyLive.staffMay), as on the server */
        try { const events = run(cmd, t.actor); send({ k: 'ack', to: m.tab, req: m.req, events }); }
        catch (e) { send({ k: 'ack', to: m.tab, req: m.req, error: { code: e.code || 'invalid', message: e.message, extra: e.extra } }); }
      }
    },
  };
}

/* ---------- a room, as an app sees it ---------- */
function Room(id, slot, actor) {
  const subs = { state: new Set(), event: new Set(), status: new Set() };
  const emit = (k, v) => subs[k].forEach(fn => { try { fn(v); } catch (e) { console.error(e); } });
  const pending = new Map(); let reqN = 0, host = null, release = null, beat = null, closed = false, offline = false;
  let status = 'connecting', view = null;
  const setStatus = s => { if (s !== status) { status = s; emit('status', s); } };
  const ch = typeof BroadcastChannel === 'function' ? new BroadcastChannel(KEY(id)) : null;
  const deliver = m => { /* a message for this tab, from the host (or from ourselves when we host) */
    if (offline || closed) return;
    if (m.k === 'state') { view = m.view; setStatus('online'); emit('state', view); m.events.forEach(e => emit('event', e)); }
    else if (m.k === 'ack') { const p = pending.get(m.req); if (!p) return; pending.delete(m.req); m.error ? p.reject(E(m.error.code, m.error.message, m.error.extra)) : p.resolve(m.events); }
    else if (m.k === 'who') hello();
    else if (m.k === 'denied') { room.error = E(m.error.code, m.error.message, m.error.extra); setStatus('denied'); leave(); }
  };
  const toHost = m => { if (offline || closed) return; if (host) host.message(m); else if (ch) ch.postMessage(m); };
  const fromHost = m => { if (m.to === TAB) deliver(m); else if (ch) ch.postMessage(m); };
  if (ch) ch.onmessage = e => { const m = e.data; if (host && ['hello', 'beat', 'bye', 'cmd'].includes(m.k)) host.message(m); else if (m.to === TAB) deliver(m); else if (m.k === 'host' && !host) hello(); };
  const hello = () => toHost({ k: 'hello', tab: TAB, actor });
  const becomeHost = () => { host = Host(id, slot, fromHost); host.start(); if (ch) ch.postMessage({ k: 'host', tab: TAB }); hello(); };
  if (navigator.locks && ch) navigator.locks.request(`flicky-live-host:${id}`, () => (closed ? null : new Promise(r => { release = r; becomeHost(); })));
  else becomeHost();
  setTimeout(() => { if (!closed && !host) hello(); }, 60);
  beat = setInterval(() => { if (!offline) toHost({ k: 'beat', tab: TAB }); if (status === 'connecting' && !view) hello(); }, BEAT_MS);
  const onOffline = () => room._offline(true), onOnline = () => room._offline(false);
  window.addEventListener('offline', onOffline); window.addEventListener('online', onOnline);
  const leave = () => { if (closed) return; toHost({ k: 'bye', tab: TAB }); closed = true; clearInterval(beat); if (host) host.stop(); if (release) release(); if (ch) ch.close(); window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline); window.removeEventListener('pagehide', leave); setStatus('closed'); };
  window.addEventListener('pagehide', leave);
  const room = {
    id, me: actor,
    get state() { return view; },
    get status() { return status; },
    on(kind, fn) { subs[kind].add(fn); if (kind === 'state' && view) fn(view); return () => subs[kind].delete(fn); },
    send(cmd) {
      if (closed) return Promise.reject(E('invalid', 'You left the session'));
      if (offline) return Promise.reject(E('unavailable', 'Reconnecting'));
      const req = ++reqN;
      return new Promise((resolve, reject) => { pending.set(req, { resolve, reject }); toHost({ k: 'cmd', tab: TAB, req, cmd }); setTimeout(() => { if (pending.has(req)) { pending.delete(req); reject(E('unavailable', 'No answer from the room')); } }, 6000); });
    },
    leave,
    /* Prototype: pretend the connection dropped (or came back). The real adapter reports this from its socket. */
    _offline(on) {
      if (on === offline || closed) return; offline = on;
      if (on) { setStatus('reconnecting'); pending.forEach(p => p.reject(E('unavailable', 'Reconnecting'))); pending.clear(); }
      else { setStatus('connecting'); hello(); }
    },
  };
  return room;
}

/* Who may come into a room, as whom, and whether it is open: the checks live.join makes. The real server (server/live.js)
   makes the same checks with the caller's session before it lets a connection into a room. -> { slot, actor, obs } */
const liveAccess = (sessionId, { as } = {}) => {
  const slot = slotOf(String(sessionId || ''));
  if (as != null && as !== 'parent-observer') throw E('invalid', null, { field: 'as' });
  let actor, obs = null;
  if (as) { obs = observerFor(slot); actor = obs.actor; } else actor = actorFor(slot);
  const opens = slot.startsAt - (M.CONFIG.live?.opensMinutesBefore ?? Eng.DEFAULTS.opensMinutesBefore) * 6e4;
  if (Date.now() < opens) throw E('invalid', 'The room isn’t open yet', { opensAt: opens });
  if (Date.now() > slot.startsAt + (slot.minutes + 10) * 6e4) {
    let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY(sessionId))); } catch (e) { /* none */ }
    if (!saved) throw E('invalid', 'This session has ended');
  }
  if (obs) { const saved = savedRoom(String(sessionId)); if (saved && saved.startsAt === slot.startsAt && saved.status === 'ended') throw E('invalid', 'This session has ended'); }
  return { slot, actor, obs };
};
/* For the real server: the same checks, and the room host it runs. */
M.liveServer = { access: (id, o) => liveAccess(id, o), host: (id, slot, send) => Host(id, slot, send), media: (id, o) => mediaGrant(id, o) };
/* Phase B4: what one person may do in a session's voice and video call (the server turns it into a LiveKit token).
   Squad Live only (Playground is text only). Recording is never granted. Names are first names only.
   - child: microphone; camera only if config.features.video is on (children's cameras start off either way)
   - the squad's facilitator: microphone; camera if features.video is on
   - staff who may observe the room: microphone (to step in), no camera
   - a parent observer: listen only, and only if every family opted in to voice */
function mediaGrant(sessionId, { as } = {}) {
  const id = String(sessionId || ''), db = M.db(), video = !!cfg().features?.video;
  const { slot, actor, obs } = liveAccess(id, { as });
  if (obs) {
    if (!obs.voice) throw E('unavailable', 'Listening isn’t on for this squad');
    const u = db.users[actor.userId] || {};
    return { room: id, identity: `obs:${actor.userId}`, name: u.firstName || '', role: 'observer', mic: false, cam: false, listenOnly: true };
  }
  if ((slot.squads || [slot.squad]).every(t => t.type !== 'squadlive')) throw E('unavailable', 'Playground sessions are text only');
  if (actor.role === 'child') {
    /* the room's own state: a child the facilitator removed can't rejoin the call; a muted child can listen only */
    const p = savedRoom(id)?.players?.[actor.childId];
    if (p?.removed) throw E('forbidden', 'You were taken out of this session');
    const c = db.children[actor.childId] || {};
    return { room: id, identity: `child:${actor.childId}`, name: c.firstName || '', role: 'child', mic: !p?.muted, cam: video && !p?.muted, listenOnly: false, could: { mic: true, cam: video } };
  }
  const u = db.users[actor.userId] || {};
  if (actor.role === 'facilitator') return { room: id, identity: `fac:${actor.userId}`, name: u.firstName || '', role: 'facilitator', mic: true, cam: video, listenOnly: false };
  return { room: id, identity: `staff:${actor.userId}`, name: u.firstName || '', role: 'staff', mic: true, cam: false, listenOnly: false };
}

M.extend('live', {
  /* Join a session's room: a child, the squad's facilitator, or staff who may observe (owner, safeguarding, programme).
     Opens 15 minutes before the start. Resolves to a Room: { id, me, state, status, on(kind, fn), send(cmd), leave() }. */
  /* Options: { as: 'parent-observer' } for a parent watching (see observerFor). The room's state is then the observer
     view; send() only accepts { type: 'leave' }. Nothing is recorded. */
  join: (sessionId, { as } = {}) => {
    let a; try { a = liveAccess(sessionId, { as }); } catch (e) { return Promise.reject(e); }
    const { slot, actor, obs } = a;
    const room = Room(String(sessionId), slot, actor);
    if (obs) { room.observer = true; room.listenOnly = obs.voice; }
    return Promise.resolve(room); // not M.wait: that copies plain data only
  },
  /* Attendance for one finished session: { childId: { attended, minutes, late } }. Facilitator of the squad, or staff. */
  attendance: sessionId => {
    const slot = slotOf(String(sessionId || '')), s = M.need('facilitator', 'parent', 'admin');
    if (s.role === 'facilitator' && !(slot.squads || [slot.squad]).some(t => t.facilitatorId === s.userId)) throw E('forbidden');
    const all = M.reload().attendance?.[sessionId] || {};
    if (s.role === 'parent') { const mine = new Set(Object.values(M.db().children).filter(c => c.familyId === s.familyId).map(c => c.id)); return M.wait(Object.fromEntries(Object.entries(all).filter(([k]) => mine.has(k)))); }
    return M.wait(all);
  },
});

/* Voice and video (Facilitated squads only). The real adapter wraps LiveKit; recording is always off.
   Children's cameras start off; a child can turn their own camera on only if config.features.video is on. */
M.extend('media', {
  /* { as: 'parent-observer' }: listen only (no mic, no camera), and only if every family opted in to voice. */
  connect: (sessionId, { as } = {}) => {
    const slot = slotOf(String(sessionId || ''));
    if (as === 'parent-observer') {
      const o = observerFor(slot);
      if (!o.voice) return Promise.reject(E('unavailable', 'Listening isn’t on for this squad'));
      return Promise.resolve({ available: false, listenOnly: true, mic: false, cam: false, setMic: () => Promise.reject(E('forbidden')), setCam: () => Promise.reject(E('forbidden')), on: () => () => {}, leave() {} });
    }
    actorFor(slot);
    if (slot.squad.type !== 'squadlive') return Promise.reject(E('unavailable', 'Playground sessions are text only'));
    const subs = new Set(); let mic = false, cam = false;
    const emit = () => subs.forEach(fn => fn({ mic, cam }));
    return Promise.resolve({
      available: !!cfg().features.video,
      get mic() { return mic; }, get cam() { return cam; },
      setMic(on) { mic = !!on; emit(); return Promise.resolve(mic); },
      setCam(on) { if (on && !cfg().features.video) return Promise.reject(E('unavailable')); cam = !!on; emit(); return Promise.resolve(cam); },
      on(fn) { subs.add(fn); return () => subs.delete(fn); },
      leave() { subs.clear(); mic = false; cam = false; },
    });
  },
});

/* ---------- Phase 6 and 7: plans, special sessions, catch-ups, replays, cards (docs/api/ladder.md) ---------- */
const savedRoom = id => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch (e) { return null; } };
const kidsOf = (db, familyId) => Object.values(db.children).filter(c => c.familyId === familyId);
/* May this person read about these squads? Their own squad's children and parents, the squads' facilitators, and staff. */
function seesSquads(squadIds, staffRoles = ['owner', 'safeguarding', 'programme']) {
  const s = M.need(), db = M.db();
  if (s.role === 'admin') { if (s.staffRole !== 'owner' && !staffRoles.includes(s.staffRole)) throw E('forbidden'); return s; }
  if (s.role === 'child' && squadIds.includes(db.children[s.childId]?.squadId)) return s;
  if (s.role === 'parent' && kidsOf(db, s.familyId).some(c => squadIds.includes(c.squadId))) return s;
  if (s.role === 'facilitator' && squadIds.some(id => db.squads[id]?.facilitatorId === s.userId)) return s;
  throw E('forbidden');
}
const cuId = (childId, sessionId) => `cu-${childId}-${sessionId}`;
/* The sessions a child missed that they can still catch up on: attendance says they didn't come, it was their squad's
   own session (not a demo, practice or special), and it was within config.catchup.days. */
function missedBy(db, c) {
  const days = cfg().catchup?.days ?? 14, now = Date.now(), out = [];
  for (const [sid, rec] of Object.entries(db.attendance || {})) {
    if (!rec?.[c.id] || rec[c.id].attended || sid.endsWith('_demo') || db.specialSessions?.[sid] || db.livePractice?.[sid]) continue;
    let slot; try { slot = slotOf(sid); } catch (e) { continue; }
    if (slot.squad.id !== c.squadId || slot.catchup || slot.special) continue;
    const ended = slot.startsAt + slot.minutes * 6e4; if (ended > now || now - slot.startsAt > days * DAY) continue;
    const cu = db.catchupRooms?.[cuId(c.id, sid)], doneAt = db.catchups?.[c.id]?.[sid]?.at;
    out.push({ sessionId: sid, date: ymdIn(slot.startsAt, slot.squad.tz), at: slot.startsAt, expiresAt: slot.startsAt + days * DAY,
      question: L(db.sessionMeta?.[sid]?.questionKey || questionOf(db, c.squadId).key), catchupId: cu ? cu.id : null, done: !!(cu?.doneAt || doneAt), result: cu?.result || null });
  }
  return out.sort((a, b) => b.at - a.at);
}

M.extend('live', {
  /* What a session will run: { sessionId, kind, format: 'rounds'|'debate', bonus: ['fake','steelman'], valuesPack, canDebate }.
     Anyone who may join the room, or a parent of one of its children. */
  plan: sessionId => {
    const slot = slotOf(String(sessionId || '')), db = M.db();
    seesSquads((slot.squads || [slot.squad]).map(t => t.id));
    const t = slot.squad, p = slot.special ? { bonus: planOf(db, sessionId, t).bonus, format: 'rounds' } : planOf(db, slot.catchup ? slot.catchup.sessionId : sessionId, t);
    return M.wait({ sessionId, kind: slot.special ? slot.special.kind : slot.catchup ? 'catchup' : 'regular', ...p, valuesPack: packOf(t), canDebate: !slot.special && (cfg().debate?.ageBands || []).includes(t.ageBand) });
  },
  /* Choose a session's (or a squad's usual) bonus moments and format, before it starts. The squad's facilitator, or
     owner/programme staff. { sessionId } or { squadId }, with bonus: subset of ['fake','steelman'] and/or format. */
  configure: ({ sessionId, squadId, bonus, format } = {}) => {
    const s = M.need('facilitator', 'admin'); if (s.role === 'admin') M.staff('programme');
    const db = M.reload(), t = sessionId ? slotOf(String(sessionId)).squad : db.squads[squadId];
    if (!t) throw E('not_found');
    if (s.role === 'facilitator' && t.facilitatorId !== s.userId) throw E('forbidden');
    if (bonus !== undefined && (!Array.isArray(bonus) || bonus.some(b => !Eng.BONUS.includes(b)))) throw E('invalid', null, { field: 'bonus' });
    if (format !== undefined && !['rounds', 'debate'].includes(format)) throw E('invalid', null, { field: 'format' });
    if (format === 'debate' && !(cfg().debate?.ageBands || []).includes(t.ageBand)) throw E('invalid', 'Debates are for the 14–16 squads', { field: 'format' });
    if (sessionId) { const st = savedRoom(sessionId); if (st && st.status !== 'waiting') throw E('invalid', 'The session has started'); }
    const patch = { ...(bonus !== undefined ? { bonus: [...new Set(bonus)] } : {}), ...(format !== undefined ? { format } : {}) };
    if (sessionId) { db.sessionPlans = db.sessionPlans || {}; db.sessionPlans[sessionId] = { ...(db.sessionPlans[sessionId] || {}), ...patch }; }
    else { db.squadPlans = db.squadPlans || {}; db.squadPlans[t.id] = { ...(db.squadPlans[t.id] || {}), ...patch }; }
    M.save(); M.audit('live.configure', { sessionId: sessionId || null, squadId: t.id, ...patch });
    return M.wait(planOf(M.db(), sessionId || '', t));
  },
  /* Squad vs squad (kind 'versus') or a season finale (kind 'finale'): 2 to config.versus.maxSquads squads of one age band
     and language in one room. Owner or programme staff. Safe to retry with the same `key`. */
  createSpecial: ({ kind, squadIds, startsAt, minutes, seasonId, name, questionKey, key } = {}) => {
    M.staff('programme');
    const db = M.reload(), C = cfg();
    if (!['versus', 'finale'].includes(kind)) throw E('invalid', null, { field: 'kind' });
    const ids = [...new Set(squadIds || [])], ts = ids.map(x => db.squads[x]);
    if (ids.length < 2 || ids.length > (C.versus?.maxSquads ?? 4) || ts.some(x => !x)) throw E('invalid', null, { field: 'squadIds' });
    if (ts.some(x => x.ageBand !== ts[0].ageBand || (x.language || 'en') !== (ts[0].language || 'en'))) throw E('invalid', 'Squads must share an age band and a language', { field: 'squadIds' });
    if (!Number.isFinite(+startsAt) || +startsAt < Date.now() - 6e4) throw E('invalid', null, { field: 'startsAt' });
    const season = kind === 'finale' ? (seasonId ? (C.seasons || []).find(x => x.id === seasonId) : seasonOn(ymdNow(+startsAt))) : null;
    if (kind === 'finale' && !season) throw E('invalid', null, { field: 'seasonId' });
    if (key) { const was = Object.values(db.specialSessions || {}).find(x => x.key === key); if (was) return M.wait(was); }
    const base = `${kind === 'finale' ? 'fin' : 'vs'}-${ids.join('-')}-${ymdIn(+startsAt, ts[0].tz)}`;
    let id = base, n = 1; while (db.specialSessions?.[id]) id = `${base}-${++n}`;
    const rec = { id, kind, squadIds: ids, startsAt: +startsAt, minutes: +minutes || Math.max(...ts.map(x => C.plans[x.type]?.minutes || 45)), seasonId: season?.id || null,
      name: name ? String(name).slice(0, 60) : null, questionKey: questionKey || null, key: key || null, createdAt: Date.now() };
    db.specialSessions = db.specialSessions || {}; db.specialSessions[id] = rec; M.save(); M.audit('live.createSpecial', { id, kind, squadIds: ids });
    return M.wait(rec);
  },
  /* Squad vs squad sessions and finales the caller may see (staff: all, or one squad's with { squadId }). */
  specials: ({ squadId } = {}) => {
    const s = M.need(), db = M.db();
    const mine = s.role === 'admin' ? null : new Set(s.role === 'child' ? [db.children[s.childId]?.squadId] : s.role === 'parent' ? kidsOf(db, s.familyId).map(c => c.squadId) : Object.values(db.squads).filter(t => t.facilitatorId === s.userId).map(t => t.id));
    return M.wait(Object.values(db.specialSessions || {}).filter(x => (!mine || x.squadIds.some(t => mine.has(t))) && (!squadId || x.squadIds.includes(squadId)))
      .sort((a, b) => a.startsAt - b.startsAt).map(x => ({ id: x.id, kind: x.kind, startsAt: x.startsAt, minutes: x.minutes, seasonId: x.seasonId, name: x.name, squads: x.squadIds.map(t => ({ id: t, name: db.squads[t]?.name || '', colour: db.squads[t]?.colour || null })), result: db.sessionMeta?.[x.id]?.result || null })));
  },
  /* Catch-ups (Phase 6): sessions this child missed and may still play alone. The child, or their parent. */
  catchups: childId => {
    const s = M.need('child', 'parent'), cid = childId || s.childId; M.ownChild(cid);
    const db = M.reload(), c = db.children[cid];
    return M.wait(c?.squadId ? missedBy(db, c) : []);
  },
  /* Open (or re-open) a catch-up room for a missed session: the same question, the squad-mates played by bots, run by
     Flick. The Ladder, attendance and the squad's results don't change; Sparks become XP when it ends. Child only.
     Resolves to { sessionId: <room id for live.join>, catchup: true, of, minutes }. */
  catchup: sessionId => {
    const s = M.need('child'), db = M.reload(), c = db.children[s.childId];
    if (!c) throw E('not_found');
    const miss = c.squadId ? missedBy(db, c).find(x => x.sessionId === sessionId) : null;
    if (!miss) throw E('invalid', 'You can only catch up on a session you missed, within a few days', { field: 'sessionId' });
    if (miss.done) throw E('invalid', 'You’ve caught up on this one already', { field: 'sessionId', done: true });
    const id = cuId(c.id, sessionId), minutes = cfg().catchup?.minutes ?? 12;
    db.catchupRooms = db.catchupRooms || {};
    const was = db.catchupRooms[id], st = was && savedRoom(id);
    if (!was || !st || st.status === 'waiting') {
      db.catchupRooms[id] = { ...(was || {}), id, childId: c.id, squadId: c.squadId, sessionId, questionKey: db.sessionMeta?.[sessionId]?.questionKey || questionOf(db, c.squadId).key, startsAt: Date.now(), minutes, doneAt: null, result: null };
      try { localStorage.removeItem(KEY(id)); } catch (e) { /* fine */ }
      M.save();
    }
    return M.wait({ sessionId: id, catchup: true, of: sessionId, minutes });
  },
  /* Replays (Phase 6): a finished session's best reasons, by first name only. Its squads' children and parents, their
     facilitators, and owner/safeguarding/programme staff. A child's own lines are marked `mine`. Hidden or trimmed lines
     are never in it. */
  highlights: sessionId => {
    const db = M.reload(), meta = db.sessionMeta?.[sessionId], lines = db.highlights?.[sessionId];
    if (!lines) throw E('not_found');
    const s = seesSquads(meta?.squadIds || [String(sessionId).slice(0, String(sessionId).lastIndexOf('_'))]);
    const own = new Set(s.role === 'child' ? [s.childId] : s.role === 'parent' ? kidsOf(db, s.familyId).map(c => c.id) : []);
    return M.wait({ sessionId, kind: meta?.kind || 'regular', question: meta?.questionKey ? L(meta.questionKey) : meta?.question || '', at: meta?.at || null,
      lines: lines.map(({ childId, ...h }) => ({ ...h, mine: own.has(childId), ...(s.role === 'admin' || s.role === 'facilitator' || (s.role === 'parent' && own.has(childId)) ? { childId } : {}) })) });
  },
  /* A child's Fallacy card collection: every card in config.fallacies with how many times it was earned. The child, their
     family, their facilitator or staff. */
  fallacyCards: childId => {
    const s = M.need(), cid = childId || s.childId; M.ownChild(cid);
    const got = M.reload().fallacyCards?.[cid] || [];
    const cards = (cfg().fallacies || []).map(f => { const mine = got.filter(x => x.id === f.id); return { ...f, count: mine.length, firstAt: mine.length ? Math.min(...mine.map(x => x.at)) : null }; });
    return M.wait({ childId: cid, total: cards.length, earned: cards.filter(x => x.count).length, cards });
  },
});

/* ---------- seasons (Phase 6): read functions for the student app and the portal ---------- */
function standingsOf(db, seasonId) {
  const S0 = db.seasonStandings?.[seasonId] || {};
  const asList = x => (Array.isArray(x) ? x : Object.entries(x || {}).map(([id, v]) => (typeof v === 'number' ? { id, points: v } : { id, ...v })));
  const S = { updatedAt: S0.updatedAt || null, squads: Object.fromEntries(asList(S0.squads).map(x => [x.id, x])), cities: asList(S0.cities), countries: asList(S0.countries) };
  const rank = l => { l.sort((a, b) => b.points - a.points); l.forEach((x, i) => { x.rank = i && l[i - 1].points === x.points ? l[i - 1].rank : i + 1; }); return l; };
  const squads = rank(Object.values(db.squads).map(t => ({ id: t.id, name: t.name, colour: t.colour || null, ageBand: t.ageBand, ...placeOf(t), points: S.squads[t.id]?.points || 0, sessions: S.squads[t.id]?.sessions || 0 })));
  const cities = rank(S.cities.map(({ id, ...v }) => ({ city: id, country: Object.values(db.squads).map(placeOf).find(p => p.city === id)?.country || null, points: 0, ...v })));
  const countries = rank(S.countries.map(({ id, ...v }) => ({ country: id, points: 0, ...v })));
  return { seasonId, updatedAt: S.updatedAt || null, squads, cities, countries };
}
const seasonOut = x => { const from = Date.parse(x.from + 'T00:00:00Z'), week = Math.max(1, Math.min(x.weeks, Math.floor((Date.now() - from) / (7 * DAY)) + 1)); return { ...x, week, started: Date.now() >= from, over: ymdNow() > x.to }; };
M.extend('seasons', {
  /* Every season in config, with its current week. Any signed-in person. */
  list: () => { M.need(); return M.wait((cfg().seasons || []).map(seasonOut)); },
  /* The season running now (else the next, else the last), its standings, and the caller's squad in it.
     childId: a parent's child (defaults to the first). Any signed-in person. */
  current: ({ childId } = {}) => {
    const s = M.need(), db = M.db(), all = cfg().seasons || [], today = ymdNow();
    const season = seasonOn(today) || all.filter(x => x.from > today).sort((a, b) => a.from.localeCompare(b.from))[0] || all.slice().sort((a, b) => b.to.localeCompare(a.to))[0];
    if (!season) return M.wait(null);
    let squadId = null;
    if (s.role === 'child') squadId = db.children[s.childId]?.squadId || null;
    else if (s.role === 'parent') { const kids = kidsOf(db, s.familyId); const c = childId ? kids.find(k => k.id === childId) : kids[0]; if (childId && !c) throw E('forbidden'); squadId = c?.squadId || null; }
    const t = squadId && db.squads[squadId], finale = Object.values(db.specialSessions || {}).find(x => x.kind === 'finale' && x.seasonId === season.id) || null;
    return M.wait({ season: seasonOut(season), finaleSession: finale ? { id: finale.id, startsAt: finale.startsAt, squadIds: finale.squadIds, inIt: !!squadId && finale.squadIds.includes(squadId) } : null,
      standings: standingsOf(db, season.id), mine: t ? { squadId: t.id, ...placeOf(t) } : null });
  },
  /* One season's standings: squads, cities and countries, ranked. Any signed-in person (squad names only, never children). */
  standings: seasonId => { M.need(); if (!(cfg().seasons || []).some(x => x.id === seasonId)) throw E('not_found'); return M.wait(standingsOf(M.db(), seasonId)); },
});

/* Gulf launch (Phase 6): the Arabic teen squad uses the Akhlaq values pack. Squads may also carry city/country for standings. */
M.seed('live-p6', db => { if (db.squads.atlas && !db.squads.atlas.valuesPack) db.squads.atlas.valuesPack = 'akhlaq'; });

/* ---------- prototype helpers (not API) ---------- */
M.demoSession = (squadId, { inMinutes = 1, minutes = 8 } = {}) => {
  const db = M.reload(); if (!db.squads[squadId]) throw new Error('No squad ' + squadId);
  db.liveDemo = db.liveDemo || {}; db.liveDemo[squadId] = { startsAt: Date.now() + inMinutes * 6e4, minutes };
  try { localStorage.removeItem(KEY(`${squadId}_demo`)); } catch (e) { /* fine */ }
  M.save(); return `${squadId}_demo`;
};
M.liveBots = on => { const db = M.reload(); db.liveBots = !!on; M.save(); };
/* For unit tests: what the host does when a room is set up and when it ends. */
M._live = { setupFor: id => setupFor(id, slotOf(id)), finish, slotOf };
/* A squad vs squad session or finale starting soon, without the staff check. Returns its id for live.join. */
M.demoSpecial = (kind, squadIds, { inMinutes = 1, minutes = 8, seasonId } = {}) => {
  const db = M.reload(), id = `${kind === 'finale' ? 'fin' : 'vs'}-${squadIds.join('-')}-demo`;
  db.specialSessions = db.specialSessions || {};
  db.specialSessions[id] = { id, kind, squadIds, startsAt: Date.now() + inMinutes * 6e4, minutes, seasonId: kind === 'finale' ? seasonId || seasonOn(ymdNow())?.id || null : null, name: null, questionKey: null, key: null, createdAt: Date.now() };
  try { localStorage.removeItem(KEY(id)); } catch (e) { /* fine */ }
  M.save(); return id;
};
})();
