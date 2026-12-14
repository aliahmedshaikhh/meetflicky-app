/* Mock backend for the admin portal: the admin.* functions (documented in docs/api/portal.md).
   Each function checks the caller's staff role exactly as the real backend must, so data a role may not see never
   reaches the page. The permission matrix below is the single source of truth (the portal shows it on Settings). */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const day = 864e5;
const wait = M.wait;

/* ---------- who may do what ---------- */
const ROLES = ['owner', 'safeguarding', 'support', 'finance', 'programme'];
/* Permission matrix: owner, safeguarding, support, finance, programme. */
const MATRIX = {
  students: [1, 1, 1, 0, 1],     // See students and scores
  transcripts: [1, 1, 0, 0, 0],  // See session transcripts (Phase 2)
  safety: [1, 1, 0, 0, 0],       // See and act on safety flags, consent and data requests
  billing: [1, 0, 0, 1, 0],      // Billing, plans and refunds
  programme: [1, 0, 0, 0, 1],    // Edit questions and squads (placing children, assigning facilitators)
  message: [1, 1, 1, 0, 1],      // Message families
  observe: [1, 1, 0, 0, 1],      // Observe a live session (read-only; may only flag, mark a flag seen, or end it). Matches live.join in mock/live.js
  settings: [1, 0, 0, 0, 0],     // Change settings and roles, see the audit log
  juniors: [1, 1, 0, 0, 1],      // Approve or decline junior facilitator applications (Phase 7)
};
/* Pages each role may open (owner: all). */
const PAGES = {
  overview: ROLES, sessions: ['safeguarding', 'support', 'programme'], safety: ['safeguarding'],
  students: ['safeguarding', 'support', 'programme'], guardians: ['safeguarding', 'support', 'finance'], facilitators: ['safeguarding', 'programme'], schools: ['safeguarding', 'support', 'programme'],
  squads: ['safeguarding', 'support', 'programme'], placement: ['safeguarding', 'support', 'programme'], questions: ['safeguarding', 'programme'], flick: ['safeguarding', 'programme'],
  billing: ['finance'], referrals: ['finance'], analytics: ['finance', 'programme'],
  messages: ['safeguarding', 'support', 'programme'], settings: [], events: ['safeguarding', 'support', 'programme'],
};
const rolesFor = perm => ROLES.filter((r, i) => MATRIX[perm][i]);
const may = (perm, s = M.session()) => !!s && s.role === 'admin' && rolesFor(perm).includes(s.staffRole);
const canPage = (p, s = M.session()) => !!s && s.role === 'admin' && (s.staffRole === 'owner' || PAGES[p].includes(s.staffRole));
const need = perm => M.staff(...rolesFor(perm));
const page = p => M.staff(...PAGES[p]);

/* ---------- small helpers ---------- */
const db = () => M.db();
const cfg = () => M.CONFIG;
const user = id => db().users[id];
const fullName = u => u ? `${u.firstName} ${u.lastName || ''}`.trim() : '';
const guardianOf = f => user(f?.guardians?.[0]);
const famTz = f => guardianOf(f)?.tz || 'UTC';
const families = () => Object.values(db().families).filter(f => f.guardians?.length);
const kidsOf = fid => Object.values(db().children).filter(c => c.familyId === fid);
const squadLite = t => t ? { id: t.id, name: t.name, colour: t.colour } : null;
const prog = cid => db().progress?.[cid] || null;
const price = plan => cfg().plans[plan]?.price?.[cfg().currency] ?? 0;
const squadKids = tid => Object.values(db().children).filter(c => c.squadId === tid);
/* A child's Character score (Honesty, Fairness, Humility, Kindness). */
const charOf = x => x?.character ?? null;
const avg = (list, k) => { const v = list.map(x => x[k]).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
const bandIdx = id => cfg().ageBands.findIndex(b => b.id === id);
/* Values packs from config (an object keyed by id, or a list). */
const packList = () => (Array.isArray(cfg().valuesPacks) ? cfg().valuesPacks : Object.values(cfg().valuesPacks || {})).map(p => ({ id: p.id, name: p.name }));
const PALETTE = ['#ff8fa3', '#7fcf4a', '#3d8bff', '#f0a500', '#14b8a6', '#ef6b4a', '#a78bfa', '#e8a33d', '#4f9dde', '#d16ba5'];
const colourOf = id => PALETTE[[...String(id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % PALETTE.length];
const bad = (field, msg, extra) => { throw E('invalid', msg, { field, ...extra }); };
const found = (x, what = 'record') => { if (!x) throw E('not_found', `No such ${what}`); return x; };
const INACTIVE_DAYS = 14, NEW_DAYS = 7, CHECK_WARN_DAYS = 30;
/* How long staff have to answer a data request (config.privacy.answerDays, from mock/account.js; 30 if it isn't loaded). */
const answerDays = () => cfg().privacy?.answerDays ?? 30;

/* Minutes a time zone is ahead of UTC at a given moment. */
const tzOffset = (tz, at = Date.now()) => {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(at));
    const g = t => +p.find(x => x.type === t).value;
    return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - Math.floor(at / 6e4) * 6e4) / 6e4;
  } catch (e) { return 0; }
};

/* Config changes saved on the Settings page. The mock keeps them in db.configPatch; the real backend saves config itself. */
const applyPatch = (target, patch) => { for (const [k, v] of Object.entries(patch || {})) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') applyPatch(target[k], v); else target[k] = v; } };
applyPatch(M.CONFIG, M.db().configPatch);

const squadRow = t => {
  const kids = squadKids(t.id), f = user(t.facilitatorId), tq = db().squadQuestions?.[t.id], q = tq && db().questions?.find(x => x.id === tq.current);
  return { id: t.id, name: t.name, colour: t.colour, ageBand: t.ageBand, type: t.type, tz: t.tz, language: t.language, days: t.days, time: t.time, max: capOf(t), count: kids.length,
    facilitator: f ? { id: f.id, name: fullName(f) } : null, question: q ? { id: q.id, text: q.text } : null, nextQuestionId: tq?.next || null, avgLogic: avg(kids, 'logic'), avgCharacter: avg(kids.map(c => ({ character: charOf(c) })), 'character'), ...squadExtras(t) };
};

/* A squad's size limit: the plan's squadMax (10 Squad Live, 12 Playground); a squad's own max can only be lower. */
/* The first session from now, holidays skipped (the shared schedule, M.slots in mock/live.js). */
const nextSlot = (t, from = Date.now()) => (M.slots ? M.slots(t, 1, from)[0]?.at : null) ?? null;
/* Does a squad meet during school hours for an age band, on a school day in the child's own zone? The shared rule
   (M.inSchoolHours in mock/live.js, config.matching.schoolHours); checked in the child's own zone. */
const schoolClash = (t, tz, band = t.ageBand) => !!M.inSchoolHours && !!M.slots && M.slots(t, Math.max(1, t.days?.length || 1) * 2, Date.now()).some(x => M.inSchoolHours(x.at, tz || t.tz, band, minutesOf(t)));
const capOf = t => Math.min(t.max || Infinity, cfg().plans[t.type]?.squadMax || t.max || 10);
/* Squad matching for children waiting for a place: the same rules as squads.match (M.squadMatch in mock/onboarding.js),
   which the backend runs for sign-up and placement alike. Top 3 with the reasons a person can check. */
const matchesFor = c => {
  if (!M.squadMatch) return [];
  const fam = db().families[c.familyId], tz = famTz(fam);
  const r = M.squadMatch({ childId: c.id, ageBand: c.ageBand, plan: fam?.plan, tz, language: c.language }, db());
  /* School hours for the child's age band (config.matching.schoolHours) rule a squad out, as moveChildren does. `next` is
     the first real session: holidays skipped (M.slots, the shared schedule). */
  return r.squads.filter(t => !schoolClash(t, tz, c.ageBand)).slice(0, 3).map(t => ({ squad: squadLite(t), local: { time: t.local.time, days: t.local.days, tz: t.local.tz, next: nextSlot(t) ?? t.local.next },
    reasons: [{ k: 'age', band: t.ageBand }, { k: 'plan', plan: t.type }, t.sameLanguage ? { k: 'lang', lang: t.language } : { k: 'langDiff', lang: t.language }, { k: 'local', time: t.local.time }, { k: 'seats', n: t.left }] }));
};
/* ---------- sessions, attendance and live rooms ---------- */
const ROUND_NAMES = () => (cfg().live?.rounds || []).map(r => r.id);
const liveSaved = id => { try { const st = JSON.parse(localStorage.getItem(`flicky-live:${id}`)); return st && st.v === 1 && st.id === id ? st : null; } catch (e) { return null; } };
const ymdIn = (at, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
const minutesOf = t => cfg().plans[t.type]?.minutes || 45;
/* Where a session stands now: planned | open (room open, not started) | live | ended | holiday. */
const liveOf = (id, at, minutes, holiday) => {
  if (holiday) return { status: 'holiday' };
  const st = liveSaved(id), now = Date.now(), over = now > at + (minutes + 10) * 6e4;
  if (st && st.status === 'live' && !over) return { status: 'live', round: st.round, roundName: st.roundName || ROUND_NAMES()[st.round] || null, online: Object.values(st.players || {}).filter(p => p.online && !p.bot).length, facilitatorOnline: !!st.facilitator?.online };
  if (st?.status === 'ended' || db().attendance?.[id]) return { status: 'ended' };
  if (now >= at - 15 * 6e4 && !over) return { status: 'open', online: st ? Object.values(st.players || {}).filter(p => p.online && !p.bot).length : 0 };
  if (over) return { status: 'ended' };
  return { status: 'planned' };
};
/* Attendance for one session, first names (staff only): [{ childId, firstName, colour, attended, minutes, late }]. */
const attendanceRows = id => Object.entries(db().attendance?.[id] || {}).map(([cid, r]) => { const c = db().children[cid]; return c ? { childId: cid, firstName: c.firstName, colour: c.colour, attended: !!r.attended, minutes: r.minutes || 0, late: !!r.late } : null; }).filter(Boolean);
const sessionAt = (t, ymd) => (M.slots ? M.slots(t, 60, Date.parse(`${ymd}T00:00:00Z`) - 2 * day, { holidays: true }) : []).find(x => x.ymd === ymd)?.at || null;
const sessionRow = (t, x) => {
  const id = x.demo ? `${t.id}_demo` : `${t.id}_${x.ymd}`, mins = x.minutes || minutesOf(t), f = user(t.facilitatorId), rows = attendanceRows(id);
  return { id, squad: { ...squadLite(t), tz: t.tz, type: t.type }, date: x.ymd, at: x.at, minutes: mins, holiday: x.holiday || null, schoolHours: !!x.schoolHours, demo: !!x.demo, facilitator: f ? f.firstName : null,
    sample: (db().sampleAttendance || []).includes(id), attendance: rows.length ? { came: rows.filter(r => r.attended).length, of: rows.length, late: rows.filter(r => r.late).length } : null, ...liveOf(id, x.at, mins, x.holiday) };
};
const demoSlot = t => { const d = db().liveDemo?.[t.id]; return d && Date.now() < d.startsAt + (d.minutes + 10) * 6e4 ? { ymd: ymdIn(d.startsAt, t.tz), at: d.startsAt, minutes: d.minutes, holiday: null, demo: true } : null; };

const flagView = f => {
  const t = db().squads[f.squadId];
  const about = new Set(f.aboutIds || []);
  return { id: f.id, ref: f.ref, at: f.at, category: f.category, severity: f.severity || 'med', priority: priorityOf(f), kinds: f.kinds || [], sessionId: f.sessionId || null, status: f.status, source: f.source, note: f.note, actions: f.actions || [], outcome: f.outcome || null,
    handledBy: f.handledBy ? fullName(user(f.handledBy)) : null, squad: squadLite(t),
    about: [...about].map(id => db().children[id]).filter(Boolean).map(c => ({ id: c.id, firstName: c.firstName })),
    children: (f.childIds || []).filter(id => !about.has(id)).map(id => db().children[id]).filter(Boolean).map(c => ({ id: c.id, firstName: c.firstName, age: c.age, colour: c.colour, guardianName: fullName(guardianOf(db().families[c.familyId])) })),
    quotes: (f.quotes || []).map(q => ({ childName: db().children[q.childId]?.firstName || '', text: q.text })) };
};
/* Flags carry a priority (low, medium, high, urgent) from Flick or a child's report; older records only a severity. */
const PRIORITY = ['low', 'medium', 'high', 'urgent'];
const priorityOf = f => PRIORITY.includes(f.priority) ? f.priority : f.severity === 'high' ? 'high' : f.severity === 'low' ? 'low' : 'medium';
/* The safeguarding queue: open first, then the most urgent, then the newest. */
const flagOrder = (a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || PRIORITY.indexOf(priorityOf(b)) - PRIORITY.indexOf(priorityOf(a)) || b.at - a.at;

const checkOf = p => { const left = (p.checkValidTo - Date.now()) / day; return { validTo: p.checkValidTo, status: left < 0 ? 'expired' : left < CHECK_WARN_DAYS ? 'expiring' : 'ok' }; };
const facRow = u => {
  const p = db().facProfiles?.[u.id] || {}, out = { id: u.id, name: fullName(u), email: u.email, country: p.country, since: p.since, avail: p.avail, rating: p.rating || 0, reviews: p.reviews || 0,
    sessionsThisMonth: p.sessionsThisMonth || 0, late: p.late || 0, missed: p.missed || 0, check: p.checkValidTo ? checkOf(p) : null, quotes: p.quotes || [],
    squads: Object.values(db().squads).filter(t => t.facilitatorId === u.id).map(squadLite) };
  if (may('billing')) out.owed = { amount: out.sessionsThisMonth * (cfg().payouts.perSession[cfg().currency] || 0), currency: cfg().currency };
  return out;
};
const STAGES = ['applied', 'interview', 'trial', 'check', 'certified'];

const studentRow = c => {
  const fam = db().families[c.familyId], p = prog(c.id), h = p?.history || [];
  return { id: c.id, firstName: c.firstName, age: c.age, colour: c.colour, familyId: c.familyId, guardianName: fullName(guardianOf(fam)), squad: squadLite(db().squads[c.squadId]),
    logic: c.logic, character: charOf(c), evidence: h.at(-1)?.evidence ?? null, lastAt: p?.lastAt || null, since: fam?.since || null,
    gain: h.length >= 3 && Date.now() - p.lastAt < INACTIVE_DAYS * day ? (h.at(-1).logic - h.at(-3).logic) + (charOf(h.at(-1)) - charOf(h.at(-3))) : 0 };
};

const consentOf = f => !f.consent ? 'missing' : f.consent.version !== cfg().policy.version ? 'renew' : 'given';
const audienceList = () => {
  const fams = families(), inactiveFams = new Set(Object.values(db().children).filter(c => prog(c.id) && Date.now() - prog(c.id).lastAt > INACTIVE_DAYS * day).map(c => c.familyId));
  return [{ id: 'all', kind: 'all', n: fams.length },
    ...Object.values(db().squads).map(t => ({ id: `squad:${t.id}`, kind: 'squad', squadId: t.id, name: t.name, n: new Set(squadKids(t.id).map(c => c.familyId)).size })),
    { id: 'inactive', kind: 'inactive', n: inactiveFams.size },
    { id: 'facilitators', kind: 'facilitators', n: Object.values(db().users).filter(u => u.role === 'facilitator').length }];
};
const audienceView = a => a?.kind === 'squad' ? { kind: 'squad', name: db().squads[a.squadId]?.name || '' } : { kind: a?.kind || 'all' };

M.extend('admin', {
  /* What the signed-in staff member may see and do, plus the whole matrix for the Settings page. */
  permissions: () => {
    const s = M.need('admin');
    return wait({ roles: ROLES, matrix: Object.keys(MATRIX).map(key => ({ key, roles: rolesFor(key) })), pages: Object.fromEntries(Object.entries(PAGES).map(([p, r]) => [p, [...new Set(['owner', ...r])]])),
      me: { staffRole: s.staffRole, perms: Object.keys(MATRIX).filter(k => may(k, s)), pages: Object.keys(PAGES).filter(p => canPage(p, s)) }, idleMinutes: db().adminSettings?.idleMinutes || 30 }, 0);
  },

  overview: () => {
    const s = M.need('admin'), now = Date.now(), fams = families(), kids = Object.values(db().children);
    const weeks = k => Array.from({ length: 8 }, (_, i) => k(now - (7 - i) * 7 * day));
    const out = {
      counts: { guardians: fams.length, students: kids.length, squads: Object.keys(db().squads).length, reportsWeek: (db().reports || []).filter(r => now - r.date < 7 * day).length },
      newThisWeek: { guardians: fams.filter(f => now - f.since < NEW_DAYS * day).length, students: kids.filter(c => now - (db().families[c.familyId]?.since || 0) < NEW_DAYS * day).length },
      trend: { guardians: weeks(t => fams.filter(f => f.since <= t).length), students: weeks(t => kids.filter(c => (db().families[c.familyId]?.since || 0) <= t).length) },
      attention: {},
    };
    if (canPage('squads', s)) {
      out.squads = Object.values(db().squads).map(squadRow); out.attention.openSeats = out.squads.filter(t => t.count < t.max).length;
      /* Sessions from a day ago to two days ahead, from the shared schedule (holidays marked), for Today and Tomorrow. */
      out.sessions = Object.values(db().squads).flatMap(t => (M.slots ? M.slots(t, 8, now - day, { holidays: true }) : []).filter(x => x.at <= now + 2 * day).map(x => ({ squadId: t.id, at: x.at, holiday: x.holiday || null, schoolHours: !!x.schoolHours }))).sort((a, b) => a.at - b.at);
    }
    if (may('students', s)) {
      const rows = kids.map(studentRow);
      out.movers = rows.filter(r => r.squad && r.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 5);
      out.latest = rows.filter(r => r.lastAt).sort((a, b) => b.lastAt - a.lastAt).slice(0, 5);
      out.attention.noSquad = rows.filter(r => !r.squad).length;
      out.attention.inactive = rows.filter(r => r.lastAt && now - r.lastAt > INACTIVE_DAYS * day).length;
    }
    if (may('safety', s)) {
      out.attention.highFlags = (db().safety || []).filter(f => f.status === 'open' && ['high', 'urgent'].includes(priorityOf(f))).map(f => ({ id: f.id, category: f.category, priority: priorityOf(f) }));
      out.attention.consentReviews = Object.values(db().signups || {}).filter(x => x.status === 'review').length;
    }
    if (may('billing', s)) out.attention.refunds = (db().refunds || []).filter(r => r.status === 'review').length;
    if (may('juniors', s)) out.attention.juniors = jaList().filter(a => a.status === 'pending_staff').length;
    if (canPage('facilitators', s)) out.attention.checks = Object.values(db().users).filter(u => u.role === 'facilitator' && db().facProfiles?.[u.id]?.checkValidTo).map(facRow).filter(f => f.check.status !== 'ok').map(f => ({ id: f.id, name: f.name, validTo: f.check.validTo }));
    return wait(out);
  },

  /* ---------- people ---------- */
  students: () => { need('students'); return wait(Object.values(db().children).map(studentRow)); },
  student: id => {
    const s = need('students'), c = found(db().children[id], 'student'), fam = db().families[c.familyId], g = guardianOf(fam), p = prog(c.id), t = db().squads[c.squadId];
    const ranked = Object.values(db().children).filter(k => prog(k.id)).sort((a, b) => (b.logic + charOf(b)) - (a.logic + charOf(a)));
    const out = { ...studentRow(c), language: c.language, world: c.world, tz: famTz(fam), plan: fam?.plan, guardian: { familyId: fam?.id, name: fullName(g), email: g?.email },
      squad: t ? { ...squadLite(t), days: t.days, time: t.time, tz: t.tz, facilitator: fullName(user(t.facilitatorId)) || null, question: squadRow(t).question } : null, next: t ? nextSlot(t) : null,
      history: (p?.history || []).map(h => ({ at: h.at, logic: h.logic, character: charOf(h), evidence: h.evidence ?? null })), attended: p?.attended ?? null, booked: p?.booked ?? null, badges: p?.badges ?? 0, rank: p ? ranked.findIndex(k => k.id === c.id) + 1 : null,
      note: p?.note ? { by: fullName(user(p.note.by)) || null, at: p.note.at, text: p.note.text } : null,
      siblings: kidsOf(c.familyId).filter(k => k.id !== c.id).map(k => ({ id: k.id, firstName: k.firstName })),
      reports: (db().reports || []).filter(r => r.childId === c.id).sort((a, b) => b.date - a.date).slice(0, 3).map(r => ({ week: r.week, date: r.date, opened: !!r.opened })) };
    if (may('safety', s)) out.flags = (db().safety || []).filter(f => f.childIds.includes(c.id)).map(f => ({ id: f.id, category: f.category, severity: f.severity || 'med', at: f.at, status: f.status }));
    return wait(out);
  },
  guardians: () => {
    const s = page('guardians'), seeKids = may('students', s);
    return wait(families().map(f => { const g = guardianOf(f), kids = kidsOf(f.id); return { id: f.id, name: fullName(g), email: g.email, colour: colourOf(f.id), plan: f.plan, status: f.status, since: f.since, childCount: kids.length, ...(seeKids ? { children: kids.map(k => ({ id: k.id, firstName: k.firstName })) } : {}) }; }));
  },
  guardian: familyId => {
    const s = page('guardians'), f = found(db().families[familyId], 'family'), g = guardianOf(f), kids = kidsOf(f.id);
    const out = { id: f.id, name: fullName(g), email: g?.email, language: g?.language, tz: famTz(f), colour: colourOf(f.id), since: f.since, plan: f.plan, status: f.status, pausedUntil: f.pausedUntil || null, nextPay: f.nextPay || null, trialEnds: f.trialEnds || null,
      childCount: kids.length, consent: { status: consentOf(f), version: f.consent?.version || null, at: f.consent?.at || null }, referral: f.referral || null };
    if (may('students', s)) out.children = kids.map(k => ({ id: k.id, firstName: k.firstName, age: k.age, colour: k.colour, squad: squadLite(db().squads[k.squadId]) }));
    if (canPage('messages', s)) out.tickets = (db().threads || []).filter(x => x.familyId === f.id && x.status).map(x => ({ id: x.id, subject: x.subject, status: x.status }));
    return wait(out);
  },
  setPlan: (familyId, plan) => { need('billing'); const f = found(db().families[familyId], 'family'); if (!cfg().plans[plan]) bad('plan'); f.plan = plan; M.save(); M.audit('family.plan', `Changed ${fullName(guardianOf(f))}’s plan to ${cfg().plans[plan].name}`); return wait({ plan }); },
  pausePlan: (familyId, days) => { need('billing'); const f = found(db().families[familyId], 'family'); if (!cfg().pauseOptions.includes(+days)) bad('days'); Object.assign(f, { status: 'paused', pausedUntil: Date.now() + days * day }); M.save(); M.audit('family.pause', `Paused ${fullName(guardianOf(f))}’s plan for ${days} days`); return wait({ status: f.status, pausedUntil: f.pausedUntil }); },
  resumePlan: familyId => { need('billing'); const f = found(db().families[familyId], 'family'); Object.assign(f, { status: 'active', pausedUntil: null }); M.save(); M.audit('family.resume', `Resumed ${fullName(guardianOf(f))}’s plan`); return wait({ status: f.status }); },

  /* ---------- squads and placement ---------- */
  squads: () => { page('squads'); return wait(Object.values(db().squads).map(squadRow)); },
  /* A squad, its members, its schedule (next sessions, holidays included) and attendance for past sessions. */
  squad: id => {
    page('squads'); M.reload(); const t = found(db().squads[id], 'squad');
    const waiting = Object.values(db().children).filter(c => !c.squadId && matchesFor(c)[0]?.squad.id === id).length;
    const upcoming = [demoSlot(t), ...(M.slots ? M.slots(t, 6, Date.now(), { holidays: true }) : [])].filter(Boolean).map(x => sessionRow(t, x));
    const past = Object.keys(db().attendance || {}).filter(k => k.startsWith(`${id}_`)).map(k => {
      const ymd = k.slice(id.length + 1), at = ymd === 'demo' ? db().liveDemo?.[id]?.startsAt || db().ladderAt?.[id] : sessionAt(t, ymd);
      return at ? { ...sessionRow(t, { ymd: ymd === 'demo' ? ymdIn(at, t.tz) : ymd, at, demo: ymd === 'demo', minutes: ymd === 'demo' ? db().liveDemo?.[id]?.minutes : null }), status: 'ended', rows: attendanceRows(k) } : null;
    }).filter(x => x && x.at < Date.now()).sort((a, b) => b.at - a.at).slice(0, 8);
    return wait({ ...squadRow(t), members: squadKids(id).map(c => ({ id: c.id, firstName: c.firstName, colour: c.colour, logic: c.logic, character: charOf(c) })), waitlistMatches: waiting, upcoming, past });
  },
  /* Every session from today for `days` days (default 7), every squad, with its live status. Sessions page. */
  sessions: ({ days = 7 } = {}) => {
    page('sessions'); M.reload(); const now = Date.now(), until = now + days * day;
    const out = [];
    for (const t of Object.values(db().squads)) {
      const d = demoSlot(t); if (d) out.push(sessionRow(t, d));
      for (const x of (M.slots ? M.slots(t, 2 * days, now - 3 * 36e5, { holidays: true }) : [])) if (x.at <= until) out.push(sessionRow(t, x));
    }
    return wait(out.sort((a, b) => a.at - b.at));
  },
  /* Attendance for one session (staff): first names, attended / late / minutes. */
  attendance: sessionId => { page('sessions'); return wait(attendanceRows(String(sessionId || ''))); },
  /* Move children into a squad. The squads.match rules apply: same age band and plan, and the plan's seat limit. */
  moveChildren: (childIds, squadId) => {
    need('programme'); const t = found(db().squads[squadId], 'squad');
    const list = (childIds || []).map(id => found(db().children[id], 'student')).filter(c => c.squadId !== squadId), free = capOf(t) - squadKids(squadId).length;
    const wrongAge = list.filter(c => c.ageBand !== t.ageBand);
    if (wrongAge.length) bad('squadId', 'Wrong age band', { ageBand: t.ageBand, children: wrongAge.map(c => c.id) });
    const wrongPlan = list.filter(c => db().families[c.familyId]?.plan && db().families[c.familyId].plan !== t.type);
    if (wrongPlan.length) bad('squadId', 'Different plan', { plan: t.type, children: wrongPlan.map(c => c.id) });
    const inSchool = list.filter(c => schoolClash(t, famTz(db().families[c.familyId]), c.ageBand));
    if (inSchool.length) bad('squadId', 'During school hours', { reason: 'schoolHours', ageBand: t.ageBand, children: inSchool.map(c => c.id) });
    if (list.length > free) bad('squadId', 'Not enough seats', { free });
    list.forEach(c => { c.squadId = squadId; }); M.save();
    M.audit('squad.move', `Moved ${list.length} ${list.length === 1 ? 'child' : 'children'} to ${t.name}`);
    return wait({ moved: list.length });
  },
  /* Children waiting for a squad with their best matches, and every squad with its free seats and the waiting children
     who fit it (gap filling). */
  placement: () => {
    page('placement'); const now = Date.now();
    const waitlist = Object.values(db().children).filter(c => !c.squadId).map(c => { const f = db().families[c.familyId]; return { id: c.id, firstName: c.firstName, age: c.age, ageBand: c.ageBand, colour: c.colour, plan: f?.plan, tz: famTz(f), language: c.language, world: c.world, since: f?.since || now, source: f?.status === 'trial' ? 'trial' : 'signup', matches: matchesFor(c) }; });
    const squads = Object.values(db().squads).map(t => { const r = squadRow(t), free = Math.max(0, r.max - r.count); return { ...r, free, fits: free ? waitlist.filter(k => k.matches.some(m => m.squad.id === t.id)).sort((a, b) => a.since - b.since).slice(0, free).map(k => k.id) : [] }; });
    return wait({ waitlist, squads });
  },

  /* ---------- referral codes ---------- */
  referrals: () => {
    need('billing'); const cur = cfg().currency, list = db().referrals || [];
    const sum = pct => list.reduce((a, r) => a + Object.entries(r.signups || {}).reduce((b, [plan, n]) => b + n * price(plan) * r[pct] / 100, 0), 0);
    return wait({ currency: cur, kinds: Object.keys(partnerCfg().kinds), codes: list.map(r => { const { joins, ...rest } = r; return { ...rest, kind: kindOf(r), months: r.months ?? partnerCfg().kinds[kindOf(r)]?.months ?? null, link: partnerLink(r.code), uses: Object.values(r.signups || {}).reduce((a, n) => a + n, 0) }; }), totals: { uses: list.reduce((a, r) => a + Object.values(r.signups || {}).reduce((x, n) => x + n, 0), 0), discount: Math.round(sum('discountPct') * 100) / 100, commission: Math.round(sum('commissionPct') * 100) / 100 } });
  },
  createReferral: d => {
    need('billing'); const code = String(d?.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) bad('code'); if ((db().referrals || []).some(r => r.code === code)) bad('code', 'exists', { exists: true });
    if (!String(d.partner || '').trim()) bad('partner'); if (!/^\S+@\S+\.\S+$/.test(d.email || '')) bad('email');
    /* Partners refer families only: schools, tutoring centres, parent communities. Their commission rule comes from config.partners. */
    const PC = partnerCfg(), kind = d.kind == null || d.kind === '' ? 'other' : String(d.kind); if (!PC.kinds[kind]) bad('kind');
    const disc = +d.discountPct, comm = d.commissionPct == null || d.commissionPct === '' ? PC.kinds[kind].commissionPct : +d.commissionPct;
    if (!(disc >= 0 && disc <= PC.maxDiscountPct)) bad('discountPct'); if (!(comm >= 0 && comm <= PC.maxCommissionPct)) bad('commissionPct');
    const r = { code, kind, partner: String(d.partner).trim().slice(0, 60), email: d.email.trim(), discountPct: disc, commissionPct: comm, months: PC.kinds[kind].months, signups: {}, joins: [], active: true, createdAt: Date.now() };
    (db().referrals = db().referrals || []).unshift(r); M.save(); M.audit('referral.create', `Created referral code ${code}`);
    const { joins, ...out } = r; return wait({ ...out, link: partnerLink(code) });
  },
  toggleReferral: code => { need('billing'); const r = found((db().referrals || []).find(x => x.code === code), 'code'); r.active = !r.active; M.save(); M.audit('referral.toggle', `${r.active ? 'Turned on' : 'Turned off'} referral code ${code}`); return wait({ active: r.active }); },

  /* ---------- safety ---------- */
  safetyFlags: () => { need('safety'); return wait((db().safety || []).slice().sort(flagOrder).map(flagView)); },
  safetyFlag: id => { need('safety'); return wait(flagView(found((db().safety || []).find(f => f.id === id), 'flag'))); },
  actOnFlag: (id, action, note = '') => {
    const s = need('safety'), f = found((db().safety || []).find(x => x.id === id), 'flag');
    if (!['warn', 'guardian', 'mute', 'remove', 'escalate', 'dismiss'].includes(action)) bad('action');
    f.actions = [...(f.actions || []), action]; f.status = action === 'escalate' ? 'escalated' : 'handled'; f.handledBy = s.userId; f.outcome = String(note).slice(0, 400);
    (db().incidents = db().incidents || []).unshift({ id: M.id('inc'), at: Date.now(), by: s.userId, flagRef: f.ref, action, note: f.outcome, childId: f.childIds[0] });
    M.save(); M.audit('safety.handle', `${f.ref}: ${action}`);
    return wait(flagView(f));
  },
  incidents: () => { need('safety'); return wait((db().incidents || []).map(x => ({ id: x.id, at: x.at, by: fullName(user(x.by)), text: x.text || null, action: x.action || null, note: x.note || '', flagRef: x.flagRef || null, childName: db().children[x.childId]?.firstName || null }))); },
  consents: () => {
    need('safety');
    return wait({ currentVersion: cfg().policy.version, list: families().map(f => ({ familyId: f.id, guardianName: fullName(guardianOf(f)), children: kidsOf(f.id).map(k => k.firstName), status: consentOf(f), version: f.consent?.version || null, at: f.consent?.at || null })) });
  },
  remindConsent: familyId => { need('safety'); const f = found(db().families[familyId], 'family'); (db().outbox = db().outbox || []).push({ id: M.id('ob'), kind: 'consent_reminder', at: Date.now(), familyId, n: 1 }); M.save(); M.audit('consent.remind', `Consent reminder sent to ${fullName(guardianOf(f))}`); return wait({ sent: true }); },
  /* Every data request: deletions the family scheduled in the app (status 'scheduled' until executeAt, after the cooling-off
     period), exports, and requests that reached the privacy lead by email and were logged by hand (via 'email', status
     'open' until a person answers, within config.privacy.answerDays). Open and scheduled first, soonest due first. */
  dataRequests: () => {
    need('safety'); const P = cfg().privacy || {}, wait0 = { open: 0, scheduled: 1 };
    const list = (db().dataRequests || []).map(requestRow).sort((a, b) => (wait0[a.status] ?? 2) - (wait0[b.status] ?? 2) || (a.dueAt || 0) - (b.dueAt || 0) || b.at - a.at);
    return wait({ answerDays: answerDays(), coolingOffDays: P.coolingOffDays ?? null, types: REQUEST_TYPES, list });
  },
  /* Marks an open request answered. The real backend runs the export or the deletion job itself; the mock only records it.
     Scheduled deletions run on their own at executeAt (the family can still undo them until then), so staff can't. */
  completeDataRequest: (id, { note = '' } = {}) => {
    need('safety'); const r = found((db().dataRequests || []).find(x => x.id === id), 'request');
    if (r.status === 'done') return wait({ status: r.status, again: true });
    if (r.status !== 'open') bad('status', 'Only open requests', { status: r.status });
    r.status = 'done'; r.doneAt = Date.now(); r.doneBy = M.session().userId; if (note) r.answer = String(note).slice(0, 300);
    M.save(); M.audit('data.request', `Completed a data ${r.type} request`); return wait({ status: r.status });
  },

  /* ---------- facilitators ---------- */
  facilitators: () => {
    page('facilitators');
    return wait({ stages: STAGES, team: Object.values(db().users).filter(u => u.role === 'facilitator').map(facRow), applications: (db().facApplications || []).map(a => ({ id: a.id, name: `${a.firstName} ${a.lastName}`, country: a.country, stage: a.stage, at: a.at, note: a.note })) });
  },
  facilitator: id => {
    page('facilitators'); const u = db().users[id];
    if (u?.role === 'facilitator') return wait({ kind: 'team', ...facRow(u) });
    const a = found((db().facApplications || []).find(x => x.id === id), 'facilitator');
    return wait({ kind: 'application', id: a.id, name: `${a.firstName} ${a.lastName}`, country: a.country, stage: a.stage, at: a.at, note: a.note, stages: STAGES });
  },
  advanceApplication: id => {
    page('facilitators'); const list = db().facApplications || [], a = found(list.find(x => x.id === id), 'application');
    const next = STAGES[STAGES.indexOf(a.stage) + 1]; if (!next) bad('stage');
    if (next === 'certified') {
      const uid = M.id('u'); db().users[uid] = { id: uid, role: 'facilitator', firstName: a.firstName, lastName: a.lastName, email: `${a.firstName.toLowerCase()}@flicky.example`, language: 'en', tz: 'UTC', twoFactor: true };
      (db().facProfiles = db().facProfiles || {})[uid] = { country: a.country, since: Date.now(), avail: '', rating: 0, reviews: 0, sessionsThisMonth: 0, late: 0, missed: 0, checkValidTo: Date.now() + 365 * day, quotes: [] };
      list.splice(list.indexOf(a), 1);
    } else a.stage = next;
    M.save(); M.audit('facilitator.stage', `Moved ${a.firstName} ${a.lastName} to ${next}`);
    return wait({ stage: next });
  },
  declineApplication: id => { page('facilitators'); const list = db().facApplications || [], a = found(list.find(x => x.id === id), 'application'); list.splice(list.indexOf(a), 1); M.save(); M.audit('facilitator.decline', `Declined the application from ${a.firstName} ${a.lastName}`); return wait({ declined: true }); },
  assignSquad: (userId, squadId) => {
    need('programme'); const u = db().users[userId], t = found(db().squads[squadId], 'squad');
    if (u?.role !== 'facilitator') throw E('not_found'); if (t.type !== 'squadlive') bad('squadId');
    t.facilitatorId = userId; M.save(); M.audit('squad.facilitator', `Assigned ${fullName(u)} to ${t.name}`);
    return wait(squadRow(t));
  },
  inviteFacilitator: email => { page('facilitators'); if (!/^\S+@\S+\.\S+$/.test(email || '')) bad('email'); (db().outbox = db().outbox || []).push({ id: M.id('ob'), kind: 'facilitator_invite', at: Date.now(), to: email, n: 1 }); M.save(); M.audit('facilitator.invite', 'Invited a facilitator'); return wait({ sent: true }); },

  /* ---------- schools ---------- */
  schools: () => {
    page('schools');
    return wait(Object.values(db().schools).map(sc => { const cls = (db().schoolClasses || []).filter(c => c.schoolId === sc.id).map(c => classRow(c)); return { id: sc.id, name: sc.name, city: sc.city, status: sc.status || (sc.pilot ? 'pilot' : 'active'), seats: sc.seats || 0, used: cls.reduce((a, c) => a + c.size, 0), classes: cls.length, avgLogic: avg(cls, 'logic'), avgCharacter: avg(cls, 'character'), until: sc.until || null }; }));
  },
  school: id => {
    page('schools'); const sc = found(db().schools[id], 'school'), cls = (db().schoolClasses || []).filter(c => c.schoolId === id).map(classRow);
    return wait({ id: sc.id, name: sc.name, city: sc.city, status: sc.status || 'active', seats: sc.seats || 0, used: cls.reduce((a, c) => a + c.size, 0), until: sc.until || null, contactName: sc.contactName || fullName(user(sc.contactId)), contactEmail: sc.contactEmail || user(sc.contactId)?.email || '', classes: cls });
  },
  addSchool: d => {
    need('programme'); const name = String(d?.name || '').trim(), city = String(d?.city || '').trim();
    if (!name) bad('name'); if (!city) bad('city'); if (!/^\S+@\S+\.\S+$/.test(d.contactEmail || '')) bad('contactEmail');
    const id = M.id('sch'); db().schools[id] = { id, name, city, status: 'setup', seats: 0, contactName: '', contactEmail: d.contactEmail.trim(), until: null };
    M.save(); M.audit('school.add', `Added school ${name}`); return wait({ id });
  },
  extendPilot: (id, days = 30) => { need('programme'); const sc = found(db().schools[id], 'school'); if (sc.status !== 'pilot') bad('status'); sc.until = Math.max(sc.until || Date.now(), Date.now()) + days * day; M.save(); M.audit('school.extend', `Extended the ${sc.name} pilot by ${days} days`); return wait({ until: sc.until }); },
  /* The school role: their own school only. Pupils by first name, with their squad and attendance. Nothing about other schools or families. */
  schoolView: () => {
    const s = M.need('school'), sc = found(db().schools[s.schoolId], 'school');
    const pupils = Object.values(db().children).filter(c => c.schoolId === sc.id);
    return wait({ school: { name: sc.name, city: sc.city, status: sc.status || 'active', until: sc.until || null },
      classes: (db().schoolClasses || []).filter(c => c.schoolId === sc.id).map(c => ({ id: c.id, name: c.name, teacher: c.teacher, day: c.day, time: c.time, size: c.size,
        pupils: pupils.filter(p => p.classId === c.id).map(p => ({ firstName: p.firstName, squad: squadLite(db().squads[p.squadId]), attended: prog(p.id)?.attended ?? null, booked: prog(p.id)?.booked ?? null })) })) });
  },

  /* ---------- content: the rubric, Catch Flick arguments (with their hidden flaw: staff only) and values packs ---------- */
  content: () => {
    page('questions'); const c = cfg(), cf = c.flick?.catchFlick || {}, flaws = cf.flaws || [];
    return wait({
      rubric: (c.flick?.rubric || []).map(r => ({ id: r.id, label: r.label, means: r.means || '', sparks: (r.adds || []).reduce((a, k) => a + (c.scoring?.[k] || 0), 0), withExample: !!r.withExample })),
      flaws: flaws.map(f => ({ id: f.id, label: f.label })),
      arguments: Object.entries(cf.bank || {}).flatMap(([question, list]) => (list || []).map(x => ({ id: x.id, question, flaw: x.flaw || null, text: x.text }))),
      sparks: cf.points ?? null,
      packs: packList(),
    });
  },

  /* ---------- squads: create one (programme). Placing and moving children uses moveChildren. ---------- */
  createSquad: (d = {}) => {
    need('programme'); const name = String(d.name || '').trim(), plan = cfg().plans[d.type];
    if (!name || name.length > 30) bad('name'); if (Object.values(db().squads).some(t => t.name.toLowerCase() === name.toLowerCase())) bad('name', 'exists', { exists: true });
    if (!plan) bad('type'); if (bandIdx(d.ageBand) < 0) bad('ageBand');
    const langs = Object.keys(F.i18n?.LANGS || { en: 1 }); if (!langs.includes(d.language)) bad('language');
    const days = (d.days || []).map(Number).filter(x => x >= 0 && x <= 6); if (days.length !== (plan.perWeek || 2)) bad('days');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || '')) bad('time');
    try { new Intl.DateTimeFormat('en', { timeZone: d.tz }); } catch (e) { bad('tz'); }
    const pack = d.valuesPack || cfg().live?.defaultValuesPack; if (pack && !packList().some(x => x.id === pack)) bad('valuesPack');
    const id = M.id('squad'), t = { id, name, colour: PALETTE[Object.keys(db().squads).length % PALETTE.length], ageBand: d.ageBand, type: d.type, tz: d.tz, language: d.language, days, time: d.time, facilitatorId: null, max: plan.squadMax, gender: 'mixed', valuesPack: pack };
    db().squads[id] = t; M.save(); M.audit('squad.create', `Created the squad ${name}`);
    return wait(squadRow(t));
  },

  /* ---------- reports: attendance, average Logic and Character gains, renewals ---------- */
  reports: () => {
    page('analytics'); const kids = Object.values(db().children), now = Date.now();
    const withP = kids.map(c => ({ c, p: prog(c.id) })).filter(x => x.p);
    const booked = withP.reduce((a, x) => a + (x.p.booked || 0), 0), attended = withP.reduce((a, x) => a + (x.p.attended || 0), 0);
    /* Logic and Character per session: db.sessionScores (written after each live session), else the seeded progress history. */
    const series = x => { const ss = (db().sessionScores?.[x.c.id] || []).filter(r => r.logic != null).sort((a, b) => a.at - b.at); return ss.length >= 2 ? ss : (x.p.history || []); };
    const gainOf = (h, k) => h.length >= 2 ? (k === 'logic' ? h.at(-1).logic - h[0].logic : charOf(h.at(-1)) - charOf(h[0])) : null;
    const mean = a => { const v = a.filter(x => x != null && Number.isFinite(x)); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10 : null; };
    const byBand = cfg().ageBands.map(b => { const g = withP.filter(x => (x.c.ageBand || M.band(x.c.age)) === b.id); return { band: b.id, children: g.length, logic: mean(g.map(x => gainOf(series(x), 'logic'))), character: mean(g.map(x => gainOf(series(x), 'character'))) }; });
    const squads = Object.values(db().squads).map(t => { const g = withP.filter(x => x.c.squadId === t.id), b = g.reduce((a, x) => a + (x.p.booked || 0), 0); return { squad: squadLite(t), booked: b, rate: b ? g.reduce((a, x) => a + (x.p.attended || 0), 0) / b : null }; }).filter(x => x.booked);
    /* A family is due to renew once its first month is over (free trials don't count). */
    const due = families().filter(f => f.status !== 'trial' && f.since && now - f.since > 30 * day), stayed = due.filter(f => f.status === 'active' || f.status === 'paused');
    return wait({
      attendance: { booked, attended, rate: booked ? attended / booked : null, squads },
      gains: { sessions: Math.max(0, ...withP.map(x => series(x).length)), logic: mean(withP.map(x => gainOf(series(x), 'logic'))), character: mean(withP.map(x => gainOf(series(x), 'character'))), byBand },
      renewals: { due: due.length, renewed: stayed.length, cancelled: due.filter(f => f.status === 'cancelled').length, rate: due.length ? stayed.length / due.length : null, trials: families().filter(f => f.status === 'trial').length },
    });
  },

  /* ---------- questions ---------- */
  questions: () => {
    page('questions'); const qs = db().questions || [];
    return wait({ list: qs.filter(q => q.status !== 'archived').map(q => ({ ...q, language: q.language || 'en', pack: q.pack || 'all' })), plan: Object.values(db().squads).map(t => { const tq = db().squadQuestions?.[t.id] || {}; return { squad: squadLite(t), ageBand: t.ageBand, current: qs.find(q => q.id === tq.current) || null, next: tq.next || null }; }) });
  },
  question: id => { page('questions'); return wait(found((db().questions || []).find(q => q.id === id), 'question')); },
  createQuestion: d => {
    need('programme'); const text = String(d?.text || '').trim();
    if (!text) bad('text'); if (text.length > 160) bad('text');
    if (!['dilemma', 'logic', 'flaw', 'order'].includes(d.type)) bad('type'); if (bandIdx(d.ageBand) < 0) bad('ageBand'); if (!(d.world in cfg().costumes)) bad('world'); if (![1, 2, 3].includes(+d.level)) bad('level');
    const langs = Object.keys(F.i18n?.LANGS || { en: 1 }), language = d.language || 'en', pack = d.pack || 'all';
    if (!langs.includes(language)) bad('language'); if (pack !== 'all' && !packList().some(x => x.id === pack)) bad('pack');
    const q = { id: M.id('q'), text, type: d.type, ageBand: d.ageBand, language, pack, world: d.world, level: +d.level, uses: 0, reasons: 0, minds: 0, status: 'draft' };
    (db().questions = db().questions || []).unshift(q); M.save(); M.audit('question.create', `Drafted “${text}”`); return wait(q);
  },
  publishQuestion: id => { need('programme'); const q = found((db().questions || []).find(x => x.id === id), 'question'); q.status = 'live'; M.save(); M.audit('question.publish', `Published “${q.text}”`); return wait(q); },
  archiveQuestion: id => { need('programme'); const q = found((db().questions || []).find(x => x.id === id), 'question'); q.status = 'archived'; M.save(); M.audit('question.archive', `Archived “${q.text}”`); return wait(q); },
  setNextQuestion: (squadId, questionId) => {
    need('programme'); const t = found(db().squads[squadId], 'squad'); if (questionId && !(db().questions || []).some(q => q.id === questionId && q.status === 'live')) bad('questionId');
    const tq = (db().squadQuestions = db().squadQuestions || {}); tq[squadId] = { ...(tq[squadId] || {}), next: questionId || null }; M.save(); M.audit('question.plan', `Set next week’s question for ${t.name}`);
    return wait(tq[squadId]);
  },

  /* ---------- messages ---------- */
  tickets: () => {
    page('messages'); const list = (db().threads || []).filter(x => x.status), now = Date.now(), staff = id => user(id)?.role === 'admin';
    const replies = list.map(x => { const first = x.messages.find(m => !staff(m.by)), reply = first && x.messages.find(m => staff(m.by) && m.at > first.at); return reply ? (reply.at - first.at) / 36e5 : null; }).filter(v => v != null);
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    return wait({ list: list.map(x => ({ id: x.id, subject: x.subject, familyId: x.familyId, guardianName: fullName(guardianOf(db().families[x.familyId])), status: x.status, unread: !!x.staffUnread, lastAt: x.messages.at(-1)?.at || now })).sort((a, b) => b.lastAt - a.lastAt),
      stats: { open: list.filter(x => x.status === 'open').length, firstReplyHours: replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length * 10) / 10 : null, emailsThisMonth: (db().outbox || []).filter(o => o.at >= +month).reduce((a, o) => a + (o.n || 0), 0) } });
  },
  ticket: id => {
    const s = page('messages'), x = found((db().threads || []).find(k => k.id === id && k.status), 'ticket'), fam = db().families[x.familyId];
    if (x.staffUnread) { x.staffUnread = false; M.save(); }
    return wait({ id: x.id, subject: x.subject, status: x.status, familyId: x.familyId, guardianName: fullName(guardianOf(fam)), children: may('students', s) ? kidsOf(x.familyId).map(k => k.firstName) : [],
      messages: x.messages.map(m => ({ by: fullName(user(m.by)), fromFamily: user(m.by)?.role !== 'admin', at: m.at, text: m.text })) });
  },
  replyTicket: (id, text, status = 'waiting') => {
    const s = need('message'), x = found((db().threads || []).find(k => k.id === id && k.status), 'ticket'), t = String(text || '').trim();
    if (!t) bad('text'); if (!['open', 'waiting', 'closed'].includes(status)) bad('status');
    x.messages.push({ by: s.userId, at: Date.now(), text: t.slice(0, 1000) }); x.status = status; M.save(); M.audit('ticket.reply', `Replied to “${x.subject}”`);
    return wait({ status });
  },
  audiences: () => { page('messages'); return wait(audienceList()); },
  templates: () => { page('messages'); return wait(db().msgTemplates || []); },
  sent: () => { page('messages'); return wait((db().outbox || []).filter(o => o.kind === 'broadcast' || o.kind === 'family_message').sort((a, b) => b.at - a.at).map(o => ({ id: o.id, at: o.at, subject: o.subject, audience: o.kind === 'family_message' ? { kind: 'families' } : audienceView(o.audience), n: o.n, by: fullName(user(o.by)) }))); },
  broadcast: ({ audience, subject, body, inApp } = {}) => {
    need('message'); const a = audienceList().find(x => x.id === audience); if (!a) bad('audience');
    if (!String(subject || '').trim()) bad('subject'); if (!String(body || '').trim()) bad('body');
    (db().outbox = db().outbox || []).push({ id: M.id('ob'), kind: 'broadcast', at: Date.now(), by: M.session().userId, audience: { kind: a.kind, squadId: a.squadId }, subject: String(subject).trim().slice(0, 90), body: String(body).trim().slice(0, 1200), inApp: !!inApp, n: a.n });
    M.save(); M.audit('message.broadcast', `Sent “${String(subject).trim()}” to ${a.n}`); return wait({ n: a.n });
  },
  /* Message the families of these children (or these families). */
  messageFamilies: ({ childIds = [], familyIds = [], subject, body } = {}) => {
    need('message'); const fams = new Set([...familyIds.filter(id => db().families[id]), ...childIds.map(id => db().children[id]?.familyId).filter(Boolean)]);
    if (!fams.size) bad('to'); if (!String(subject || '').trim()) bad('subject'); if (!String(body || '').trim()) bad('body');
    (db().outbox = db().outbox || []).push({ id: M.id('ob'), kind: 'family_message', at: Date.now(), by: M.session().userId, familyIds: [...fams], subject: String(subject).trim().slice(0, 90), body: String(body).trim().slice(0, 1200), n: fams.size });
    M.save(); M.audit('message.families', `Sent “${String(subject).trim()}” to ${fams.size} families`); return wait({ n: fams.size });
  },

  /* ---------- billing (subscriptions only; invoices, payouts and refunds arrive with payments in Phase 4) ---------- */
  subscriptions: () => {
    need('billing'); const cur = cfg().currency;
    return wait({ currency: cur, list: families().map(f => { const n = kidsOf(f.id).length; return { familyId: f.id, guardianName: fullName(guardianOf(f)), plan: f.plan, status: f.status, children: n, monthly: ['active', 'trial'].includes(f.status) ? price(f.plan) * n : null, nextPay: f.nextPay || null, trialEnds: f.trialEnds || null, pausedUntil: f.pausedUntil || null }; }) });
  },

  /* CSV export of students. Built on the server so it only ever holds what this role may see (no private fields: the family record holds no religion, ethnicity or health data). */
  exportStudents: ids => {
    need('students'); const set = ids?.length ? new Set(ids) : null;
    const rows = Object.values(db().children).filter(c => !set || set.has(c.id)).map(studentRow).map(r => [r.firstName, r.age, r.guardianName, r.squad?.name || '', r.logic ?? '', r.character ?? '', r.evidence ?? '', r.lastAt ? new Date(r.lastAt).toISOString().slice(0, 10) : '']);
    M.audit('students.export', `Exported ${rows.length} students to CSV`);
    return wait({ columns: ['firstName', 'age', 'guardian', 'squad', 'logic', 'character', 'evidence', 'lastSession'], rows });
  },

  /* ---------- settings, team, security, audit (owner) ---------- */
  settings: () => {
    need('settings'); const c = cfg(), a = db().adminSettings || {};
    return wait({ currency: c.currency, prices: Object.fromEntries(Object.entries(c.plans).map(([k, p]) => [k, p.price[c.currency]])), minutes: Object.fromEntries(Object.entries(c.plans).map(([k, p]) => [k, p.minutes])), trialDays: c.trial.days, perSession: c.payouts.perSession[c.currency], chatDays: c.retention.chatDays, idleMinutes: a.idleMinutes || 30, taxPct: a.taxPct || 0, worlds: { ...Object.fromEntries(Object.keys(c.costumes).map(w => [w, true])), ...(a.worlds || {}) } });
  },
  saveSettings: patch => {
    need('settings'); const c = cfg(), cur = c.currency, cp = (db().configPatch = db().configPatch || {}), a = (db().adminSettings = db().adminSettings || {});
    if (patch.staffTwoFactor === false) throw E('forbidden', 'Staff accounts must keep two-step sign-in.');
    const num = (k, min, max) => { const v = +patch[k]; if (patch[k] == null) return null; if (!(v >= min && v <= max)) bad(k); return v; };
    const out = {};
    for (const [plan, v] of Object.entries(patch.prices || {})) { if (!c.plans[plan] || !(+v >= 1 && +v <= 500)) bad(`price-${plan}`); out.plans = { ...(out.plans || {}), [plan]: { price: { [cur]: +v } } }; }
    const trial = num('trialDays', 0, 30); if (trial != null) out.trial = { days: trial };
    const rate = num('perSession', 0, 500); if (rate != null) out.payouts = { perSession: { [cur]: rate } };
    const chat = num('chatDays', 30, 180); if (chat != null) out.retention = { chatDays: chat };
    const idle = num('idleMinutes', 1, 60); if (idle != null) a.idleMinutes = idle;
    const tax = num('taxPct', 0, 30); if (tax != null) a.taxPct = tax;
    if (patch.worlds) a.worlds = Object.fromEntries(Object.keys(c.costumes).map(w => [w, !!patch.worlds[w]]));
    /* Programme settings (Settings > Programme settings): only keys in EDITABLE, within their limits. */
    for (const [path, v] of Object.entries(patch.config || {})) {
      const lim = EDITABLE[path]; if (!lim || !(+v >= lim[0] && +v <= lim[1]) || !Number.isInteger(+v)) bad(path);
      const keys = path.split('.'), obj = {}; keys.reduce((o, k, i) => (o[k] = i === keys.length - 1 ? +v : {}), obj); applyPatch(out, obj);
    }
    applyPatch(cp, out); applyPatch(c, out); M.save(); M.audit('settings.save', 'Updated settings');
    return wait({ saved: true });
  },
  team: () => { need('settings'); return wait({ roles: ROLES, staff: Object.values(db().users).filter(u => u.role === 'admin').map(u => ({ id: u.id, name: fullName(u), email: u.email, staffRole: u.staffRole, twoFactor: !!u.twoFactor })), invites: db().staffInvites || [] }); },
  setStaffRole: (userId, role) => {
    const s = need('settings'), u = db().users[userId]; if (u?.role !== 'admin') throw E('not_found');
    if (u.staffRole === 'owner' || userId === s.userId) throw E('forbidden', 'The owner’s role can’t be changed here.'); if (!ROLES.includes(role) || role === 'owner') bad('role');
    u.staffRole = role; M.save(); M.audit('staff.role', `Changed ${fullName(u)}’s role to ${role}`); return wait({ staffRole: role });
  },
  inviteStaff: ({ email, role } = {}) => { need('settings'); if (!/^\S+@\S+\.\S+$/.test(email || '')) bad('email'); if (!ROLES.includes(role) || role === 'owner') bad('role'); (db().staffInvites = db().staffInvites || []).push({ email, role, at: Date.now() }); M.save(); M.audit('staff.invite', `Invited ${email} as ${role}`); return wait({ sent: true }); },
  security: () => { need('settings'); return wait({ staffTwoFactor: true, signins: (db().signins || []).map(x => ({ name: x.userId ? fullName(user(x.userId)) : null, device: x.device, city: x.city, at: x.at, ok: x.ok })), staff: Object.values(db().users).filter(u => u.role === 'admin').map(u => ({ id: u.id, name: fullName(u), staffRole: u.staffRole, twoFactor: !!u.twoFactor })) }); },
  signOutOthers: () => { need('settings'); M.audit('security.signout', 'Signed out all other devices'); return wait({ done: true }); },
  audit: () => { need('settings'); return wait((db().audit || []).slice(0, 60).map(a => ({ id: a.id, at: a.at, by: a.by === 'system' ? null : fullName(user(a.by)), role: a.role, action: a.action, detail: a.detail }))); },

  /* ---------- search and notifications ---------- */
  search: q => {
    const s = M.need('admin'), t = String(q || '').trim().toLowerCase(), out = []; if (!t) return wait([]);
    const has = x => String(x || '').toLowerCase().includes(t);
    if (may('students', s)) Object.values(db().children).filter(c => has(c.firstName)).forEach(c => out.push({ kind: 'student', id: c.id, label: c.firstName, age: c.age, squad: db().squads[c.squadId]?.name || null, colour: c.colour }));
    if (canPage('guardians', s)) families().forEach(f => { const g = guardianOf(f); if (has(fullName(g)) || has(g.email)) out.push({ kind: 'guardian', id: f.id, label: fullName(g), email: g.email, colour: colourOf(f.id) }); });
    if (canPage('squads', s)) Object.values(db().squads).filter(x => has(x.name)).forEach(x => out.push({ kind: 'squad', id: x.id, label: x.name, question: squadRow(x).question?.text || '', colour: x.colour }));
    if (canPage('facilitators', s)) Object.values(db().users).filter(u => u.role === 'facilitator' && has(fullName(u))).forEach(u => out.push({ kind: 'facilitator', id: u.id, label: fullName(u), country: db().facProfiles?.[u.id]?.country || '', colour: '#172140' }));
    if (canPage('schools', s)) Object.values(db().schools).filter(x => has(x.name)).forEach(x => out.push({ kind: 'school', id: x.id, label: x.name, city: x.city, colour: '#1f9d5c' }));
    if (canPage('questions', s)) (db().questions || []).filter(x => x.status !== 'archived' && has(x.text)).forEach(x => out.push({ kind: 'question', id: x.id, label: x.text, type: x.type, ageBand: x.ageBand, colour: '#d99a00' }));
    if (canPage('messages', s)) (db().threads || []).filter(x => x.status && has(x.subject)).forEach(x => out.push({ kind: 'ticket', id: x.id, label: x.subject, guardian: fullName(guardianOf(db().families[x.familyId])), colour: '#6b7bb5' }));
    return wait(out.slice(0, 12), 40);
  },
  notifications: () => {
    const s = M.need('admin'), read = new Set(db().notesRead?.[s.userId] || []), out = [];
    if (may('safety', s)) (db().safety || []).filter(f => f.status === 'open' && ['high', 'urgent'].includes(priorityOf(f))).forEach(f => out.push({ id: `n_${f.id}`, kind: 'flag', ref: f.id, at: f.at, category: f.category, who: db().children[f.childIds[0]]?.firstName || '' }));
    if (canPage('facilitators', s)) Object.values(db().users).filter(u => u.role === 'facilitator' && db().facProfiles?.[u.id]?.checkValidTo).map(facRow).filter(f => f.check.status !== 'ok').forEach(f => out.push({ id: `n_chk_${f.id}`, kind: 'check', ref: f.id, at: Date.now() - day, who: f.name, validTo: f.check.validTo }));
    if (canPage('messages', s)) (db().threads || []).filter(x => x.status && x.staffUnread).forEach(x => out.push({ id: `n_${x.id}`, kind: 'ticket', ref: x.id, at: x.messages.at(-1).at, who: fullName(guardianOf(db().families[x.familyId])), subject: x.subject }));
    if (may('safety', s)) (db().dataRequests || []).filter(r => r.status === 'open').forEach(r => out.push({ id: `n_${r.id}`, kind: 'request', ref: r.id, at: r.at, who: fullName(guardianOf(db().families[r.familyId])), type: r.type, dueAt: r.at + answerDays() * day }));
    return wait(out.sort((a, b) => b.at - a.at).map(n => ({ ...n, read: read.has(n.id) })));
  },
  markNotificationsRead: ids => { const s = M.need('admin'), d = db(); d.notesRead = d.notesRead || {}; d.notesRead[s.userId] = [...new Set([...(d.notesRead[s.userId] || []), ...(ids || [])])]; M.save(); return wait({ ok: true }); },
});

/* =====================================================================================================================
   Phases 3–7 for staff. Data written by other apps' mocks is read here with the shared names (plan-p567): db.safety,
   db.refunds, db.signups, db.consents, db.dataRequests, db.questionShortlist / questionVotes, db.friendLinks,
   db.familyReferrals, db.referralCredits, db.reasoningChecks, db.specialSessions, db.highlights, db.shareConsents,
   db.juniorApplications, db.facProfiles, db.facQuality, db.trainingContent, db.gifts. Every function works when the
   other app's mock isn't loaded (it returns empty lists, or 'unavailable' where a rule lives in that mock).
   New config keys are set here only if missing; the lead moves them into mock/seed.js.
   ===================================================================================================================== */
const C0 = M.CONFIG;
C0.flick.fairness = C0.flick.fairness || { maxGap: 0.1, minSamples: 10 };
C0.partners = C0.partners || {
  /* What a partner earns: commissionPct of each family it brings, for `months` months. Partners refer families only. */
  kinds: { school: { commissionPct: 10, months: 12 }, tutoring: { commissionPct: 15, months: 6 }, community: { commissionPct: 10, months: 3 }, other: { commissionPct: 5, months: 3 } },
  maxDiscountPct: 50, maxCommissionPct: 40, minPayout: { USD: 50 }, payoutDay: 1,
};
C0.links = C0.links || {}; C0.links.partner = C0.links.partner || 'meetflicky.com/p';
C0.tournaments = C0.tournaments || { minEntrants: 2, maxEntrants: 16 };
C0.schools = C0.schools || {};
C0.schools.clubKit = C0.schools.clubKit || {
  minutes: 45, groupSize: { min: 6, max: 12 }, weeks: 6,
  sections: [
    { id: 'contents', title: 'What’s in the kit', items: ['A six-week plan with one question a week', 'Promise cards to print for the group', 'A script for each round', 'A letter and consent form for parents', 'Certificates to print'] },
    { id: 'session', title: 'One club session', items: ['5 min: read the promises and the question', '10 min: pick a side and say why', '10 min: vote for the best reasons', '10 min: rethink: who changed their mind?', '5 min: one thing we learned'] },
    { id: 'safety', title: 'Keeping it safe', items: ['Children use first names only', 'A trained adult runs every session', 'Tell the school’s safeguarding lead and Flicky about any worry'] },
  ],
};
C0.social = C0.social || { maxReasons: 3, tag: '#Flicky' };
C0.analytics = C0.analytics || { minGroup: 3 };
/* Flick quality gate: a held-out set smaller than this is flagged as too small to trust (portal Flick quality page). */
C0.flick.minHoldoutSamples = C0.flick.minHoldoutSamples ?? 40;

const partnerCfg = () => cfg().partners;
const kindOf = r => r.kind && partnerCfg().kinds[r.kind] ? r.kind : 'other';
const partnerLink = code => `${cfg().links?.partner || 'meetflicky.com/p'}/${code}`;
/* db.juniorApplications is an array of { id, ref, childId, familyId, squadId, at, why, strengths, status, parentApproval, staff:{status,at,by,note} }. */
const jaList = () => { const a = db().juniorApplications; return Array.isArray(a) ? a : []; };
const hm = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
/* A UTC time for a wall-clock time in a zone. */
const zoned = (y, mo, d, h, mi, tz) => { const base = Date.UTC(y, mo - 1, d, h, mi); let t = base - tzOffset(tz, base) * 6e4; t = base - tzOffset(tz, t) * 6e4; return t; };
const packIds = () => { const v = cfg().valuesPacks; return Array.isArray(v) ? v.map(p => p.id) : Object.keys(v || {}); };
const placeFor = t => ({ city: t.city || cfg().places?.[t.tz]?.city || null, country: t.country || cfg().places?.[t.tz]?.country || null });

/* Extra squad fields for Phases 6–7: values pack, place, single-gender option, prayer times, usual session plan, supervisor. */
function squadExtras(t) {
  const p = db().squadPlans?.[t.id] || {}, sup = user(t.supervisorId), place = placeFor(t);
  const debateOk = (cfg().debate?.ageBands || []).includes(t.ageBand);
  return { valuesPack: M.packOf ? M.packOf(t) : (t.valuesPack || cfg().live?.defaultValuesPack || null), city: t.city || null, country: t.country || null, place,
    gender: t.gender || 'mixed', genderAllowed: M.singleGenderIn ? M.singleGenderIn(t.tz) : false, avoidPrayer: !!t.avoidPrayer,
    prayerKnown: !!cfg().prayerTimes?.zones?.[t.tz], prayerClash: M.prayerClash && t.time ? M.prayerClash(hm(t.time), minutesOf(t), t.tz) : null,
    plan: { bonus: Array.isArray(p.bonus) ? p.bonus : (cfg().live?.bonus || []), format: p.format === 'debate' && debateOk ? 'debate' : 'rounds' }, canDebate: debateOk,
    supervisor: sup ? { id: sup.id, name: fullName(sup) } : null };
}

/* ---------- data requests ---------- */
const REQUEST_TYPES = ['export', 'delete', 'correct', 'other'];
function requestRow(r) {
  const f = db().families[r.familyId], c = r.childId ? db().children[r.childId] : null;
  const dueAt = r.status === 'scheduled' ? r.executeAt || null : r.status === 'open' ? r.at + answerDays() * day : null;
  return { id: r.id, familyId: r.familyId, guardianName: fullName(guardianOf(f)) || '', type: r.type, scope: r.scope || 'family', child: c ? c.firstName : null,
    reason: r.reason || null, via: r.via || 'app', at: r.at, executeAt: r.executeAt || null, dueAt, status: r.status, doneAt: r.doneAt || null, note: r.note || '' };
}
const consentRec = x => ({ id: x.id, version: x.version, at: x.at, method: x.method || null, verification: x.verification ? { ref: x.verification.ref, at: x.verification.at } : null, agreed: x.agreed || [], children: (x.childIds || []).map(id => db().children[id]?.firstName).filter(Boolean), status: x.status, withdrawnAt: x.withdrawnAt || null });

/* ---------- Flick fairness: the evaluation set split by language, age band and side ---------- */
function fairness() {
  const Eng = window.FlickyLive, ev = M.flickEval; if (!Eng?.flick || !ev) throw E('unavailable');
  const c = cfg(), fx = c.flick.fairness || {}, groups = { language: {}, age: {}, side: {} };
  for (const set of [ev.SAMPLES, ev.HOLDOUT]) for (const [lang, list] of Object.entries(set || {})) for (const [text, want, , age, extra] of list) {
    const side = extra?.side || 'yes';
    const v = Eng.flick.judge({ text, lang, question: 'Should homework be banned?', side, round: extra?.changedFrom ? 3 : 1, childAge: age, changedFrom: extra?.changedFrom || null }, c);
    const ok = v.rubric === want;
    for (const [dim, key] of [['language', lang], ['age', M.band(age)], ['side', side]]) { const g = groups[dim][key] = groups[dim][key] || { n: 0, right: 0 }; g.n++; if (ok) g.right++; }
  }
  const r3 = x => Math.round(x * 1000) / 1000, minN = fx.minSamples ?? 10, maxGap = fx.maxGap ?? 0.1;
  const dims = Object.entries(groups).map(([id, g]) => {
    const list = Object.entries(g).map(([key, x]) => ({ key, n: x.n, accuracy: r3(x.right / x.n), enough: x.n >= minN })).sort((a, b) => a.key.localeCompare(b.key));
    const counted = list.filter(x => x.enough).map(x => x.accuracy), gap = counted.length > 1 ? r3(Math.max(...counted) - Math.min(...counted)) : 0;
    return { id, groups: list, gap, passed: gap <= maxGap && counted.every(a => a >= c.flick.minAccuracy), few: list.filter(x => !x.enough).map(x => x.key) };
  });
  return { at: Date.now(), samples: Object.values(groups.language).reduce((a, x) => a + x.n, 0), maxGap, minSamples: minN, minAccuracy: c.flick.minAccuracy, dims, passed: dims.every(d => d.passed) };
}

/* ---------- question vote ---------- */
const nextClose = (t, from = Date.now()) => {
  const q = cfg().questionVote || {}, [h, mi] = String(q.closeTime || '18:00').split(':').map(Number);
  for (let k = 0; k < 9; k++) {
    const [y, mo, d] = ymdIn(from + k * day, t.tz).split('-').map(Number);
    if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() !== (q.closeDay ?? 5)) continue;
    const at = zoned(y, mo, d, h, mi, t.tz); if (at > from + 36e5) return at;
  }
  return from + 7 * day;
};
/* Keys staff may put on a squad's shortlist: the bank for its age band, plus live library questions for that age band. */
const voteKeys = t => [...new Set([...(cfg().questionVote?.bank?.[t.ageBand] || []), ...(db().questions || []).filter(q => q.status === 'live' && q.ageBand === t.ageBand).map(q => q.text)])];

/* ---------- tournaments ---------- */
const entrantName = (kind, id) => kind === 'school' ? db().schools[id]?.name || '' : db().squads[id]?.name || '';
const tourView = x => ({ id: x.id, name: x.name, kind: x.kind, startsAt: x.startsAt, status: x.status, createdAt: x.createdAt, by: fullName(user(x.by)) || null,
  entrants: x.entrants.map(id => ({ id, name: entrantName(x.kind, id) })), winner: x.rounds.at(-1)[0].winner || null,
  rounds: x.rounds.map(r => r.map(m => ({ id: m.id, a: m.a, b: m.b, winner: m.winner || null, bye: !!m.bye, at: m.at || null }))) });
const advance = (x, r, i) => {
  const m = x.rounds[r][i], next = x.rounds[r + 1]; if (!next) return;
  const slot = next[Math.floor(i / 2)]; slot[i % 2 ? 'b' : 'a'] = m.winner || null;
};
const tourStatus = x => x.rounds.at(-1)[0].winner ? 'done' : x.rounds.flat().some(m => m.winner && !m.bye) ? 'running' : 'planned';

/* ---------- social post: anonymised best reasons, only with the family's consent and never with a name ---------- */
const nameRx = n => new RegExp(`(^|[^\\p{L}])${String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu');
const hasName = text => Object.values(db().children).some(c => [c.firstName, M.publicName(c.firstName)].filter(Boolean).some(n => nameRx(n).test(text)));
const consented = (childId, sessionId, feedId) => (db().shareConsents || []).some(x => x.childId === childId && x.source?.sessionId === sessionId && (x.source.feedId == null || x.source.feedId === feedId) && !x.withdrawnAt);
const sessionQuestion = sid => db().sessionMeta?.[sid]?.questionKey || db().sessionMeta?.[sid]?.question || db().sessionSummaries?.[sid]?.question || null;
/* Lines that may go in a post, and how many were left out (never which). */
function socialPool() {
  const out = [], skipped = { consent: 0, name: 0 };
  for (const [sid, lines] of Object.entries(db().highlights || {})) for (const h of lines || []) {
    const c = db().children[h.childId]; if (!c) continue;
    if (!consented(h.childId, sid, h.feedId)) { skipped.consent++; continue; }
    if (hasName(h.text)) { skipped.name++; continue; }
    out.push({ sessionId: sid, feedId: h.feedId, text: h.text, rubric: h.rubric || null, ageBand: c.ageBand || M.band(c.age), question: sessionQuestion(sid), at: db().sessionMeta?.[sid]?.at || db().sessionSummaries?.[sid]?.at || null });
  }
  return { lines: out.sort((a, b) => (b.at || 0) - (a.at || 0)), skipped };
}
const postView = p => ({ id: p.id, question: p.question, text: p.text, lines: p.lines.length, status: p.status, at: p.at, by: fullName(user(p.by)) || null, approvedBy: fullName(user(p.approvedBy)) || null, approvedAt: p.approvedAt || null });
const postText = (question, picked) => [F.L('Question of the week: “{q}”', { q: question }), '', ...picked.map(x => F.L('“{text}” (age {band})', { text: x.text, band: x.ageBand })), '', cfg().social?.tag || ''].join('\n').trim();

/* ---------- facilitators: training and quality (rules in mock/facilitator.js: M.fac.qualityFor) ---------- */
const trainingOf = uid => {
  const p = db().facProfiles?.[uid] || {}, mods = db().trainingContent?.modules || [], done = new Set(p.done || []);
  return { level: p.certLevel || 1, since: p.certSince || null, safetyRenews: p.safetyRenews || null, done: mods.filter(m => done.has(m.id)).length, total: mods.length,
    certificate: p.certificate ? { ref: p.certificate.ref, level: p.certificate.level, issuedAt: p.certificate.issuedAt } : null,
    modules: mods.map(m => ({ id: m.id, title: m.title, minutes: m.minutes, withCoach: !!m.withCoach, renewYearly: !!m.renewYearly, done: done.has(m.id), best: p.quiz?.[m.id]?.best ?? null })) };
};
const qualityOf = uid => M.fac?.qualityFor ? M.fac.qualityFor(db(), uid, cfg()) : null;
const attendedTotal = cid => { const h = db().history?.[cid] || {}; return (h.attendedTotal ?? (h.attended || []).filter(Boolean).length) + Object.values(db().attendance || {}).filter(a => a?.[cid]?.attended).length; };
const jaView = (a, seeKids) => {
  const c = db().children[a.childId], staff = a.staff || null;
  return { id: a.id, ref: a.ref || null, at: a.at, status: a.status, why: a.why || '', strengths: a.strengths || [], languages: a.languages || null,
    parentApproval: a.parentApproval ? { status: a.parentApproval.status, at: a.parentApproval.at } : null,
    staff: staff ? { status: staff.status, at: staff.at, by: fullName(user(staff.by)) || null, note: staff.note || '' } : null,
    child: c ? { id: c.id, ...(seeKids ? { firstName: c.firstName } : {}), age: c.age, ageBand: c.ageBand || M.band(c.age), language: c.language, squad: squadLite(db().squads[c.squadId]), sessions: attendedTotal(c.id) } : null };
};

/* ---------- settings: every config key the new pages use, grouped for the owner; a few can be changed ---------- */
const CONFIG_GROUPS = [
  ['flick', ['flick.minAccuracy', 'flick.minSafetyRecall', 'flick.minHoldoutSamples', 'flick.fairness.maxGap', 'flick.fairness.minSamples', 'flick.safety.toSafeguarding', 'features.flickAI']],
  ['consent', ['policy.version', 'consent.methods', 'consent.reviewHours']],
  ['privacy', ['privacy.answerDays', 'privacy.coolingOffDays', 'privacy.exportLinkDays', 'privacy.safetyYears', 'privacy.financeYears']],
  ['refunds', ['refunds.windowDays', 'refunds.perYear', 'refunds.firstPaymentAuto']],
  ['referrals', ['referral.discountPct', 'referral.freeMonths', 'referral.maxPerYear', 'partners.kinds', 'partners.minPayout']],
  ['gifts', ['gifts.months', 'gifts.validDays', 'gifts.refundDays']],
  ['questions', ['questionVote.options', 'questionVote.closeDay', 'questionVote.closeTime', 'reasoningCheck.checks', 'analytics.minGroup', 'social.maxReasons']],
  ['live', ['live.bonus', 'versus.maxSquads', 'catchup.days', 'debate.ageBands', 'seasons']],
  ['gulf', ['singleGender.options', 'singleGender.regions', 'prayerTimes.windowMinutes', 'prayerTimes.bufferMinutes', 'valuesPacks']],
  ['team', ['supervision.maxRooms', 'training.passMark', 'quality.sessions', 'juniors.bands', 'juniors.minSessions']],
  ['schools', ['tournaments.maxEntrants', 'schools.clubKit.minutes', 'schools.clubKit.weeks']],
];
/* Keys the owner may change here, with their limits. Safety thresholds are not on this list: they change with a review. */
const EDITABLE = { 'consent.reviewHours': [1, 72], 'privacy.answerDays': [1, 30], 'privacy.coolingOffDays': [1, 30], 'refunds.windowDays': [0, 60],
  'referral.discountPct': [0, 50], 'referral.freeMonths': [0, 3], 'referral.maxPerYear': [0, 24], 'questionVote.options': [2, 4], 'analytics.minGroup': [1, 20],
  'catchup.days': [1, 30], 'supervision.maxRooms': [1, 6], 'tournaments.maxEntrants': [4, 32], 'gifts.refundDays': [0, 60] };
const getPath = (o, path) => path.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
const summarise = v => Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] && 'id' in v[0] ? v.map(x => x.id) : v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => x && typeof x === 'object' && !Array.isArray(x) && 'name' in x) ? Object.keys(v) : v;

M.extend('admin', {
  /* ---------- Phase 3: Flick ---------- */
  /* Is Flick as accurate for every language, age band and side? From the evaluation set (mock/flick-eval.js). */
  flickFairness: () => { page('flick'); return wait(fairness()); },

  /* ---------- Phase 4: consent, data requests ---------- */
  /* The signed consent form a family uploaded (the real backend returns a short-lived private link). Viewing is logged. */
  consentForm: signupId => {
    need('safety'); const su = found((db().signups || {})[signupId], 'sign-up'); if (!su.signedForm) throw E('not_found');
    M.audit('consent.viewForm', 'Opened a signed consent form');
    return wait({ id: su.id, fileId: su.signedForm.fileId || null, fileName: su.signedForm.fileName, signature: su.signedForm.signature, at: su.signedForm.at, reviewBy: su.reviewBy || null, url: null, children: (su.data?.children || []).map(k => ({ firstName: k.firstName, age: k.age })) });
  },
  /* A family's consent records, newest first (read-only proof of consent). */
  familyConsents: familyId => {
    need('safety'); const f = found(db().families[familyId], 'family');
    const list = (db().consents || []).filter(x => x.familyId === f.id).sort((a, b) => b.at - a.at).map(consentRec);
    return wait({ familyId: f.id, guardianName: fullName(guardianOf(f)), currentVersion: cfg().policy.version, items: cfg().consent?.items || [], status: consentOf(f), list,
      shared: (db().shareConsents || []).filter(x => x.familyId === f.id).length });
  },
  /* A request that reached the privacy lead outside the app (email, letter), logged by hand. Due in privacy.answerDays. */
  logDataRequest: ({ familyId, type, note = '', receivedAt, key } = {}) => {
    const s = need('safety'), f = found(db().families[familyId], 'family');
    if (!REQUEST_TYPES.includes(type)) bad('type');
    const at = receivedAt == null || receivedAt === '' ? Date.now() : +receivedAt; if (!(at <= Date.now() + 6e4 && at >= Date.now() - answerDays() * day)) bad('receivedAt');
    const list = (db().dataRequests = db().dataRequests || []);
    if (key) { const was = list.find(r => r.key === String(key)); if (was) return wait(requestRow(was)); }
    const r = { id: M.id('dr'), key: key ? String(key).slice(0, 60) : undefined, familyId: f.id, type, scope: 'family', via: 'email', at, status: 'open', note: String(note).slice(0, 300), by: s.userId };
    list.unshift(r); M.save(); M.audit('data.log', `Logged a data ${type} request received by email`);
    return wait(requestRow(r));
  },

  /* ---------- Phase 5: question vote, friendLinks, referrals, reasoning check ---------- */
  /* Every squad's shortlist with vote counts. Counts only: never who voted what. */
  questionVotes: () => {
    page('questions'); const q = cfg().questionVote; if (!q) throw E('unavailable');
    for (const t of Object.values(db().squads)) { const sl = db().questionShortlist?.[t.id]; if (sl && !sl.closed && Date.now() >= sl.closesAt && M.closeVote) M.closeVote(t.id); }
    return wait({ options: q.options, maxOptions: q.maxOptions ?? 4, closeDay: q.closeDay, closeTime: q.closeTime, squads: Object.values(db().squads).map(t => {
      const sl = db().questionShortlist?.[t.id], votes = Object.values(db().questionVotes?.[t.id] || {});
      return { squad: squadLite(t), ageBand: t.ageBand, tz: t.tz, members: squadKids(t.id).length, current: db().squadQuestion?.[t.id]?.key || null, keys: voteKeys(t), nextClose: nextClose(t),
        shortlist: sl ? { week: sl.week, closesAt: sl.closesAt, closed: !!sl.closed, winner: sl.winner || null, total: votes.filter(v => sl.options.includes(v)).length, options: sl.options.map(k => ({ key: k, votes: votes.filter(v => v === k).length })) } : null };
    }) });
  },
  /* Put a new shortlist to a squad's vote. While a vote is open this replaces it and clears its votes; after it closed it
     starts next week's. Keys: the question bank for the squad's age band, or live library questions for it. */
  setShortlist: (squadId, { options, closesAt, key } = {}) => {
    const s = need('programme'), t = found(db().squads[squadId], 'squad'), q = cfg().questionVote; if (!q) throw E('unavailable');
    const ok = new Set(voteKeys(t)), opts = [...new Set(Array.isArray(options) ? options : [])];
    if (opts.length < 2 || opts.length > (q.maxOptions ?? 4) || opts.some(k => !ok.has(k))) bad('options');
    const when = closesAt == null || closesAt === '' ? nextClose(t) : +closesAt;
    if (!(when > Date.now() + 36e5 && when < Date.now() + 14 * day)) bad('closesAt');
    const all = (db().questionShortlist = db().questionShortlist || {}), was = all[t.id];
    if (key && was?.key === String(key)) return wait({ ...was });
    const week = was ? (was.closed ? was.week + 1 : was.week) : 1;
    all[t.id] = { week, options: opts, closesAt: when, closed: false, key: key ? String(key).slice(0, 60) : null, setBy: s.userId, setAt: Date.now() };
    (db().questionVotes = db().questionVotes || {})[t.id] = {};
    M.save(); M.audit('question.shortlist', `Set the question vote for ${t.name} (week ${week})`);
    return wait({ ...all[t.id] });
  },
  /* Friends' invite links (friendLinks): how many families joined, never who. */
  friendLinks: () => {
    const s = need('billing'), seeKids = may('students', s), max = cfg().friendLinks?.maxFamilies ?? null, now = Date.now();
    return wait(Object.values(db().friendLinks || {}).map(q => { const f = db().families[q.familyId], c = db().children[q.childId], joined = (q.joined || []).length, most = q.max ?? max;
      return { id: q.id, code: q.code, family: { id: q.familyId, name: fullName(guardianOf(f)) }, ...(seeKids && c ? { child: c.firstName } : {}), squad: squadLite(db().squads[q.squadId]), joined, max: most,
        createdAt: q.createdAt ?? q.at ?? null, expiresAt: q.expiresAt || null, status: q.revokedAt || q.revoked ? 'revoked' : q.expiresAt && now > q.expiresAt ? 'expired' : most && joined >= most ? 'full' : 'open' };
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
  },
  /* Parent-to-parent referrals and the free months they earned. */
  familyReferrals: () => {
    need('billing'); const refs = db().familyReferrals || [], credits = Object.values(db().referralCredits || {}).flat().filter(Boolean);
    const credit = id => credits.find(x => x.referralId === id) || null, fam = id => ({ id, name: fullName(guardianOf(db().families[id])) || null });
    const live = credits.filter(x => x.status !== 'void');
    return wait({ freeMonths: cfg().referral?.freeMonths ?? 1, maxPerYear: cfg().referral?.maxPerYear ?? null, discountPct: cfg().referral?.discountPct ?? 0,
      totals: { referrals: refs.length, credited: refs.filter(r => r.status === 'credited').length, pending: refs.filter(r => r.status === 'pending').length, void: refs.filter(r => r.status === 'void').length,
        monthsGiven: live.reduce((a, x) => a + (x.months || 0), 0), monthsUsed: live.reduce((a, x) => a + ((x.months || 0) - (x.left ?? x.months ?? 0)), 0) },
      list: refs.slice().sort((a, b) => b.at - a.at).map(r => { const c = credit(r.id); return { id: r.id, at: r.at, via: r.via, code: r.code, status: r.status, reason: r.reason || null, referrer: fam(r.referrerFamilyId), referred: fam(r.referredFamilyId),
        credit: c ? { months: c.months, left: c.left ?? c.months, status: c.status, availableAt: c.availableAt || null, owed: c.owed || null } : null }; }) });
  },
  /* Void a referral (for example a family referring itself with a second email). Its free month is taken back if unused. */
  voidReferral: (id, { note = '' } = {}) => {
    const s = need('billing'), r = found((db().familyReferrals || []).find(x => x.id === id), 'referral');
    if (r.status === 'void') return wait({ status: 'void', creditVoided: false, again: true });
    const c = (db().referralCredits?.[r.referrerFamilyId] || []).find(x => x.referralId === r.id);
    const unused = !!c && c.status === 'available' && (c.left ?? c.months) === c.months;
    if (unused) c.status = 'void';
    Object.assign(r, { status: 'void', reason: 'staff', note: String(note).slice(0, 300), voidedBy: s.userId, voidedAt: Date.now() });
    M.save(); M.audit('referral.void', `Voided a family referral${unused ? ' and its unused free month' : ''}`);
    return wait({ status: 'void', creditVoided: unused, creditUsed: !!c && !unused && c.status !== 'void' });
  },
  /* Reasoning check results for the whole programme. Aggregates only; groups smaller than analytics.minGroup are hidden. */
  reasoningSummary: () => {
    page('analytics'); const R = cfg().reasoningCheck; if (!R) throw E('unavailable');
    const min = cfg().analytics?.minGroup ?? 3, all = db().reasoningChecks || {};
    const recs = Object.entries(all).flatMap(([cid, list]) => (list || []).map(r => ({ ...r, cid, band: db().children[cid]?.ageBand || null })));
    const agg = list => { if (list.length < min) return { n: list.length, hidden: true };
      const of = list.reduce((a, r) => a + (r.outOf || 0), 0), got = list.reduce((a, r) => a + (r.score || 0), 0);
      return { n: list.length, hidden: false, score: of ? Math.round(got / of * 100) / 100 : null,
        parts: R.parts.map(p => { const x = list.map(r => r.parts?.[p.id]).filter(Boolean), o = x.reduce((a, y) => a + y.of, 0); return { id: p.id, name: p.name, score: o ? Math.round(x.reduce((a, y) => a + y.got, 0) / o * 100) / 100 : null }; }) }; };
    const bands = cfg().ageBands.map(b => b.id), first = R.checks[0]?.week, last = R.checks.at(-1)?.week;
    const pairs = Object.values(all).map(list => [list?.find(r => r.week === first), list?.find(r => r.week === last)]).filter(([a, b]) => a && b && first !== last);
    const ch = pairs.map(([a, b]) => b.score - a.score);
    return wait({ checks: R.checks.map(c => ({ week: c.week, all: agg(recs.filter(r => r.week === c.week)), bands: bands.map(id => ({ id, ...agg(recs.filter(r => r.week === c.week && r.band === id)) })) })),
      compare: pairs.length >= min ? { n: pairs.length, avgChange: Math.round(ch.reduce((a, b) => a + b, 0) / pairs.length * 10) / 10, up: ch.filter(x => x > 0).length, same: ch.filter(x => x === 0).length, down: ch.filter(x => x < 0).length } : { n: pairs.length, hidden: true },
      minGroup: min });
  },

  /* ---------- Phase 6: squads, tournaments, club kit, social post ---------- */
  /* A squad's options: values pack, city and country for standings, all-boys or all-girls (only where config.singleGender
     allows it, and only while the squad is empty), and whether its times must avoid prayer times. */
  setSquadOptions: (squadId, patch = {}) => {
    need('programme'); const t = found(db().squads[squadId], 'squad'), out = {};
    if (patch.valuesPack !== undefined) { if (!packIds().includes(patch.valuesPack)) bad('valuesPack'); out.valuesPack = patch.valuesPack; }
    if (patch.city !== undefined) { const v = String(patch.city || '').trim(); if (v.length > 40) bad('city'); out.city = v || null; }
    if (patch.country !== undefined) { const v = String(patch.country || '').trim().toUpperCase(); if (v && !/^[A-Z]{2}$/.test(v)) bad('country'); out.country = v || null; }
    if (patch.gender !== undefined && patch.gender !== (t.gender || 'mixed')) {
      const g = patch.gender, opts = cfg().singleGender?.options || [];
      if (g !== 'mixed' && !opts.includes(g)) bad('gender');
      if (g !== 'mixed' && !(M.singleGenderIn && M.singleGenderIn(t.tz))) bad('gender', 'Not offered in this region', { reason: 'region' });
      if (squadKids(t.id).length) bad('gender', 'Only an empty squad can change', { reason: 'members' });
      out.gender = g;
    }
    if (patch.avoidPrayer !== undefined) out.avoidPrayer = !!patch.avoidPrayer;
    Object.assign(t, out); M.save(); M.audit('squad.options', `Changed ${t.name}’s options (${Object.keys(out).join(', ') || 'none'})`);
    return wait(squadRow(t));
  },
  /* Which facilitator supervises an Playground squad (up to config.supervision.maxRooms each). null removes them. */
  setSupervisor: (squadId, userId) => {
    need('programme'); const t = found(db().squads[squadId], 'squad'); if (t.type !== 'playground') bad('squadId');
    if (userId) { const u = user(userId); if (u?.role !== 'facilitator') throw E('not_found');
      const max = cfg().supervision?.maxRooms ?? 4, n = Object.values(db().squads).filter(x => x.supervisorId === userId && x.id !== t.id).length; if (n >= max) bad('userId', 'Too many squads', { max }); }
    t.supervisorId = userId || null; M.save(); M.audit('squad.supervisor', userId ? `Set ${fullName(user(userId))} to supervise ${t.name}` : `Removed ${t.name}’s supervisor`);
    return wait(squadRow(t));
  },
  tournaments: () => { page('events'); return wait(Object.values(db().tournaments || {}).sort((a, b) => b.startsAt - a.startsAt).map(tourView)); },
  /* An inter-school (or inter-squad) knockout. Entrants in seed order; byes go to the top seeds. Safe to retry with `key`. */
  createTournament: ({ name, kind, entrants, startsAt, key } = {}) => {
    const s = need('programme'), T = cfg().tournaments, all = (db().tournaments = db().tournaments || {});
    if (key) { const was = Object.values(all).find(x => x.key === String(key)); if (was) return wait(tourView(was)); }
    const nm = String(name || '').trim(); if (!nm || nm.length > 60) bad('name');
    if (!['school', 'squad'].includes(kind)) bad('kind');
    const ids = [...new Set(Array.isArray(entrants) ? entrants : [])];
    if (ids.length < T.minEntrants || ids.length > T.maxEntrants || ids.some(id => !(kind === 'school' ? db().schools[id] : db().squads[id]))) bad('entrants');
    if (kind === 'squad' && new Set(ids.map(id => db().squads[id].ageBand)).size > 1) bad('entrants', 'One age band', { reason: 'ageBand' });
    const at = +startsAt; if (!Number.isFinite(at) || at < Date.now() - day) bad('startsAt');
    let size = 2; while (size < ids.length) size *= 2;
    const seeds = [...ids, ...Array(size - ids.length).fill(null)], id = M.id('tour');
    const rounds = [Array.from({ length: size / 2 }, (_, i) => ({ id: `r1m${i + 1}`, a: seeds[i], b: seeds[size - 1 - i] }))];
    while (rounds.at(-1).length > 1) rounds.push(Array.from({ length: rounds.at(-1).length / 2 }, (_, i) => ({ id: `r${rounds.length + 1}m${i + 1}`, a: null, b: null })));
    const x = { id, key: key ? String(key).slice(0, 60) : null, name: nm, kind, entrants: ids, startsAt: at, rounds, createdAt: Date.now(), by: s.userId };
    rounds[0].forEach((m, i) => { if (m.a && !m.b) { m.winner = m.a; m.bye = true; advance(x, 0, i); } });
    x.status = tourStatus(x); all[id] = x; M.save(); M.audit('tournament.create', `Created the tournament “${nm}”`);
    return wait(tourView(x));
  },
  /* The winner of one match. It can be changed until the next round's match has a result. */
  recordMatch: (tournamentId, matchId, winnerId) => {
    need('programme'); const x = found((db().tournaments || {})[tournamentId], 'tournament');
    let r = -1, i = -1; x.rounds.forEach((ms, ri) => ms.forEach((m, mi) => { if (m.id === matchId) { r = ri; i = mi; } }));
    if (r < 0) throw E('not_found'); const m = x.rounds[r][i];
    if (!m.a || !m.b || m.bye) bad('matchId', 'Not ready', { reason: 'waiting' });
    if (![m.a, m.b].includes(winnerId)) bad('winnerId');
    const next = x.rounds[r + 1]?.[Math.floor(i / 2)]; if (next?.winner) bad('matchId', 'The next round has a result', { reason: 'locked' });
    m.winner = winnerId; m.at = Date.now(); advance(x, r, i); x.status = tourStatus(x);
    M.save(); M.audit('tournament.result', `Recorded a result in “${x.name}”`);
    return wait(tourView(x));
  },
  /* The after-school club kit, for a school to download: sessions plan, the promises of the default pack, a question a week. */
  clubKit: () => {
    page('schools'); const K = cfg().schools.clubKit, bank = cfg().questionVote?.bank || {};
    const packs = Array.isArray(cfg().valuesPacks) ? cfg().valuesPacks : Object.values(cfg().valuesPacks || {}), pack = packs.find(p => p.id === (cfg().live?.defaultValuesPack || 'fairPlay')) || packs[0] || null;
    return wait({ minutes: K.minutes, groupSize: K.groupSize, weeks: K.weeks, sections: K.sections, promises: pack?.promises || [], packName: pack?.name || null,
      questions: Object.fromEntries(cfg().ageBands.map(b => [b.id, (bank[b.id] || []).slice(0, K.weeks)])) });
  },
  /* Best reasons that may go in a public post: the family consented to sharing that line, and it holds no name. */
  socialCandidates: () => { page('questions'); const p = socialPool(); return wait({ ...p, maxReasons: cfg().social?.maxReasons ?? 3 }); },
  socialPosts: () => { page('questions'); return wait((db().socialPosts || []).slice().sort((a, b) => b.at - a.at).map(postView)); },
  /* A draft post. The server builds the text from the stored lines (never from the browser). Safe to retry with `key`. */
  createSocialPost: ({ question, lines, key } = {}) => {
    const s = need('programme'), posts = (db().socialPosts = db().socialPosts || []);
    if (key) { const was = posts.find(p => p.key === String(key)); if (was) return wait(postView(was)); }
    const pool = socialPool().lines, want = Array.isArray(lines) ? lines : [], max = cfg().social?.maxReasons ?? 3;
    if (!want.length || want.length > max) bad('lines');
    const picked = want.map(w => pool.find(x => x.sessionId === w?.sessionId && x.feedId === w?.feedId)); if (picked.some(x => !x)) bad('lines', 'Not allowed', { reason: 'consent' });
    const q = String(question || picked[0].question || '').trim(); if (!q || q.length > 200 || hasName(q)) bad('question');
    const p = { id: M.id('post'), key: key ? String(key).slice(0, 60) : null, question: q, lines: picked.map(x => ({ sessionId: x.sessionId, feedId: x.feedId })), text: postText(q, picked), status: 'draft', at: Date.now(), by: s.userId };
    posts.unshift(p); M.save(); M.audit('social.create', 'Drafted a question-of-the-week post');
    return wait(postView(p));
  },
  /* The safeguarding lead (or owner) approves a draft before anyone posts it. Consent is checked again. */
  approveSocialPost: id => {
    const s = need('safety'), p = found((db().socialPosts || []).find(x => x.id === id), 'post');
    if (p.status === 'approved') return wait({ ...postView(p), again: true });
    const pool = socialPool().lines; if (p.lines.some(l => !pool.some(x => x.sessionId === l.sessionId && x.feedId === l.feedId))) bad('lines', 'Consent was withdrawn', { reason: 'consent' });
    Object.assign(p, { status: 'approved', approvedBy: s.userId, approvedAt: Date.now() }); M.save(); M.audit('social.approve', 'Approved a question-of-the-week post');
    return wait(postView(p));
  },

  /* ---------- Phase 7: junior facilitators, training and quality, partners, gifts ---------- */
  juniorApplications: () => {
    const s = page('facilitators'), seeKids = may('students', s), order = { pending_staff: 0, pending_parent: 1 };
    return wait({ helpBands: cfg().juniors?.helpBands || {}, minSessions: cfg().juniors?.minSessions ?? null,
      list: jaList().map(a => jaView(a, seeKids)).sort((a, b) => (order[a.status] ?? 2) - (order[b.status] ?? 2) || b.at - a.at) });
  },
  /* Staff say yes or no to a teen's application once a parent has said yes ('pending_staff'). Safe to repeat. */
  decideJunior: (id, { approve, note = '', languages } = {}) => {
    const s = need('juniors'), a = found(jaList().find(x => x.id === id), 'application');
    if (['approved', 'declined'].includes(a.status) && a.staff?.status) return wait({ ...jaView(a, may('students', s)), again: true });
    if (a.status !== 'pending_staff') bad('status', 'A parent must say yes first', { status: a.status });
    const c = db().children[a.childId], langs = languages == null ? [c?.language || 'en'] : [...new Set(languages)];
    if (!langs.length || langs.some(l => !F.i18n?.LANGS?.[l])) bad('languages');
    const at = Date.now(), status = approve ? 'approved' : 'declined';
    Object.assign(a, { status, staff: { status, at, by: s.userId, note: String(note).slice(0, 300) }, decidedBy: s.userId, decidedAt: at, ...(approve ? { languages: langs } : {}) });
    M.save(); M.audit('juniors.decide', `${approve ? 'Approved' : 'Declined'} junior application ${a.ref || a.id}`);
    return wait(jaView(a, may('students', s)));
  },
  /* Every facilitator's certification progress and quality scores (definitions: config.quality). */
  trainingOverview: () => {
    page('facilitators'); const mods = db().trainingContent?.modules || [];
    return wait({ modules: mods.map(m => ({ id: m.id, title: m.title, withCoach: !!m.withCoach })), quality: !!M.fac?.qualityFor, metrics: (cfg().quality?.metrics || []).map(m => ({ id: m.id, label: m.label, target: m.target, format: m.format })),
      team: Object.values(db().users).filter(u => u.role === 'facilitator').map(u => { const t = trainingOf(u.id); delete t.modules; return { id: u.id, name: fullName(u), ...t, quality: qualityOf(u.id) }; }) });
  },
  facilitatorTraining: id => { page('facilitators'); const u = user(id); if (u?.role !== 'facilitator') throw E('not_found'); return wait({ id, name: fullName(u), ...trainingOf(id) }); },
  facilitatorQuality: id => { page('facilitators'); const u = user(id); if (u?.role !== 'facilitator') throw E('not_found'); const q = qualityOf(id); if (!q) throw E('unavailable'); return wait(q); },
  /* The coach signs off a module done with a coach (the live practice assessment). */
  completeTrainingModule: (facilitatorId, moduleId) => {
    need('programme'); const u = user(facilitatorId); if (u?.role !== 'facilitator') throw E('not_found');
    const m = found((db().trainingContent?.modules || []).find(x => x.id === moduleId), 'module'); if (!m.withCoach) bad('moduleId');
    const p = (db().facProfiles = db().facProfiles || {})[u.id] = db().facProfiles[u.id] || {};
    p.done = [...new Set([...(p.done || []), m.id])]; M.save(); M.audit('training.signoff', `Signed off “${m.title}” for ${fullName(u)}`);
    return wait({ id: u.id, name: fullName(u), ...trainingOf(u.id) });
  },
  /* What each partner is owed for one month: commissionPct of each family it brought, for the kind's `months`. */
  partnerPayouts: ({ month } = {}) => {
    need('billing'); const cur = cfg().currency, PC = partnerCfg();
    const m = /^\d{4}-\d{2}$/.test(month || '') ? month : new Date().toISOString().slice(0, 7), mi = s => { const [y, mo] = s.split('-').map(Number); return y * 12 + mo - 1; }, idx = mi(m);
    const rows = (db().referrals || []).map(r => {
      const months = r.months ?? PC.kinds[kindOf(r)]?.months ?? 0, counted = (r.joins || []).filter(j => { const k = mi(new Date(j.at).toISOString().slice(0, 7)); return k <= idx && idx < k + months; });
      const amount = Math.round(counted.reduce((a, j) => a + price(j.plan) * (j.children || 1) * r.commissionPct / 100, 0) * 100) / 100;
      return { code: r.code, partner: r.partner, kind: kindOf(r), commissionPct: r.commissionPct, months, families: counted.length, amount };
    }).filter(x => x.families);
    const min = PC.minPayout?.[cur] ?? 0;
    return wait({ month: m, currency: cur, minPayout: min, payoutDay: PC.payoutDay ?? 1, rows: rows.map(x => ({ ...x, status: x.amount >= min ? 'due' : 'carried' })), total: Math.round(rows.reduce((a, x) => a + x.amount, 0) * 100) / 100 });
  },
  /* Gift subscriptions, read-only. Codes are never sent (they can be redeemed); emails are masked. */
  gifts: () => {
    need('billing'); M.runGiftJobs?.(); const mask = e => { const [u, d] = String(e || '').split('@'); return u && d ? `${u[0]}***@${d}` : null; };
    const list = Object.values(db().gifts || {}).filter(g => g.status !== 'pending_payment').sort((a, b) => b.at - a.at).map(g => ({ id: g.id, plan: g.plan, months: g.months, children: g.children || 1, amount: g.amount, currency: g.currency,
      status: g.status, at: g.at, paidAt: g.paidAt || null, sendAt: g.sendAt || null, redeemedAt: g.redeemedAt || null, expiresAt: g.expiresAt || null, refundedAt: g.refundedAt || null, method: g.method || null, instalments: g.instalments || null,
      left: g.status === 'redeemed' ? (g.left ?? g.months) : null, buyer: mask(g.buyerEmail), recipient: mask(g.recipientEmail) }));
    const sum = st => list.filter(g => st.includes(g.status)).reduce((a, g) => a + (g.amount || 0), 0);
    return wait({ currency: cfg().currency, refundDays: cfg().gifts?.refundDays ?? null, totals: { sold: list.length, paid: Math.round(sum(['scheduled', 'sent', 'redeemed']) * 100) / 100, waiting: list.filter(g => ['scheduled', 'sent'].includes(g.status)).length, redeemed: list.filter(g => g.status === 'redeemed').length, refunded: list.filter(g => g.status === 'refunded').length }, list });
  },
  /* Settings > Programme settings: the config the Phase 3–7 pages run on, grouped. `edit` gives the limits of keys the owner may change here. */
  configView: () => {
    need('settings'); const c = cfg();
    return wait(CONFIG_GROUPS.map(([id, keys]) => ({ id, keys: keys.map(path => ({ path, value: summarise(getPath(c, path)) ?? null, ...(EDITABLE[path] ? { edit: { min: EDITABLE[path][0], max: EDITABLE[path][1] } } : {}) })) })));
  },
});

function classRow(c) {
  const kids = Object.values(db().children).filter(k => k.classId === c.id);
  return { id: c.id, name: c.name, teacher: c.teacher, day: c.day, time: c.time, size: c.size, logic: kids.length ? avg(kids, 'logic') : (c.logic ?? null), character: kids.length ? avg(kids.map(k => ({ character: charOf(k) })), 'character') : charOf(c) };
}
})();
