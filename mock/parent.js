/* Mock backend for the parent app (parent/). Made-up data only: every child, report, incident and message here is invented.
   Adds the parent app's API functions (documented in docs/api/parent.md) and its sample data.
   The backend team does not ship this file; the real API must enforce the same rules (see the notes on each function). */
(() => {
'use strict';
const F = window.Flicky;
const M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const day = 864e5;

/* Config the parent app needs that the core config does not hold yet. The real config should serve these
   (reported to the core owner); until then the mock fills them in without overwriting anything. */
M.CONFIG.limits.messageMax = M.CONFIG.limits.messageMax || 1000;

/* ---------- time zone helpers: a squad meets at a wall-clock time in its own time zone ---------- */
const parts = (t, tz) => {
  const o = {}; for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(t)) o[p.type] = +p.value || p.value;
  return o;
};
const offset = (t, tz) => { const p = parts(t, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
/* 'YYYY-MM-DD' + 'HH:MM' in tz -> epoch ms */
const zoned = (ymd, hm, tz) => { const [y, m, d] = ymd.split('-').map(Number), [h, mi] = hm.split(':').map(Number); const guess = Date.UTC(y, m - 1, d, h, mi); let t = guess - offset(guess, tz); t = guess - offset(t, tz); return t; };
const ymdIn = (t, tz) => { const p = parts(t, tz); return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`; };
const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const weekday = ymd => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

const planOf = c => { const db = M.db(), t = db.squads[c.squadId]; return (t && t.type) || db.families[c.familyId]?.plan || 'squadlive'; };
const userName = uid => { const u = M.db().users[uid]; return u ? { id: u.id, firstName: u.firstName, lastName: u.lastName, role: u.role, staffRole: u.staffRole } : null; };
const ownKids = s => Object.values(M.db().children).filter(c => c.familyId === s.familyId);
const ref = () => `FL-S-${String(Math.floor(1000 + Math.random() * 9000))}`;

/* ---------- sample data ---------- */
M.seed('parent', db => {
  const now = Date.now();
  /* The most recent Saturday, 09:00: weekly reports arrive on Saturday mornings. */
  const sat = new Date(now); sat.setHours(9, 0, 0, 0); sat.setDate(sat.getDate() - ((sat.getDay() + 1) % 7)); if (sat > now) sat.setDate(sat.getDate() - 7);
  const wk = n => sat.getTime() - n * 7 * day;
  db.reports = db.reports || [];
  db.reports.push(
    { id: 'r_maya_6', childId: 'c_maya', week: 6, date: wk(0), question: 'Should zoos exist?', attended: 2, logicDelta: 5, characterDelta: 4, step: { from: 3, to: 3 }, stepWhy: 'Maya held step 3 on the Ladder. She ended the week with plenty of Sparks, so she starts next week close to moving up.',
      character: { honesty: 1, fairness: 2, humility: 0, kindness: 1 }, characterHighlight: { point: 'fairness', text: 'Maya asked Omar to finish his reason before she answered it.' },
      workedOn: 'Backing up a reason with a real example', bestReason: 'Zoos can protect animals that would die out, for example the snow leopard.',
      flickNote: 'Maya changed a “because it’s sad” into a reason with an example. Next step: asking others for their reasons, not just giving hers.',
      facilitatorId: 'u_grace', facilitatorNote: 'Maya was a bit quiet at the start but gave the strongest reason of the session on Wednesday. Lovely to see.',
      dinner: 'If you could free one animal from a zoo, which one, and what would happen to it next?' },
    { id: 'r_maya_5', childId: 'c_maya', week: 5, date: wk(1), question: 'Is a white lie ever kind?', attended: 2, logicDelta: 4, characterDelta: 6, step: { from: 2, to: 3 }, stepWhy: 'Maya went down one step after another child won a Face-off. Nobody drops more than one step in a session, and a strong reason with an example wins it back.',
      character: { honesty: 1, fairness: 1, humility: 2, kindness: 1 }, characterHighlight: { point: 'humility', text: 'Maya changed her stand after hearing a better reason, and said why.' },
      workedOn: 'Seeing the other side before voting', bestReason: 'A white lie is kind only if it doesn’t stop someone fixing a problem.', flickNote: 'Maya listened well and voted for a reason she disagreed with because it was strong.', facilitatorId: 'u_grace', facilitatorNote: 'Great week.', dinner: 'Have you ever told a white lie to be kind? Was it the right call?' },
    { id: 'r_maya_4', childId: 'c_maya', week: 4, date: wk(2), question: 'Should robots run sports matches?', attended: 1, logicDelta: 4, characterDelta: 6, step: { from: 3, to: 2 }, stepWhy: 'Maya moved up to step 2 after winning a Face-off with a reason and an example.',
      character: { honesty: 2, fairness: 1, humility: 0, kindness: 1 }, characterHighlight: { point: 'honesty', text: 'Maya said “I’m not sure, I don’t know enough about robots yet” before giving her reason.' },
      workedOn: 'Spotting a weak reason', bestReason: 'A robot can see every foul, but it can’t tell if someone fell by accident.', flickNote: 'Missed Monday but made up for it on Wednesday.', facilitatorId: 'u_grace', facilitatorNote: '', dinner: 'Would you trust a robot to pick the winner of a drawing competition?' },
    { id: 'r_leo_3', childId: 'c_leo', week: 3, date: wk(0), question: 'Can a video game teach you more than school?', attended: 2, logicDelta: 5, characterDelta: 3, step: { from: 6, to: 5 }, stepWhy: 'Leo moved up one step after two reasons and an example earned him the most Sparks in his squad.',
      character: { honesty: 0, fairness: 1, humility: 0, kindness: 1 }, characterHighlight: { point: 'kindness', text: 'Leo disagreed with a squad-mate and said “I like your example, but…” first.' },
      workedOn: 'Finding the flaw in an argument', bestReason: 'Games teach you to try again after failing, but school teaches you things a game never would, like history.',
      flickNote: 'Leo is quick to spot weak arguments. Next step: being as kind as he is sharp when he points them out.', facilitatorId: null, facilitatorNote: '',
      dinner: 'What’s one thing a game taught you that school never did?' },
    { id: 'r_leo_2', childId: 'c_leo', week: 2, date: wk(1), question: 'Should kids be allowed to vote?', attended: 2, logicDelta: 4, characterDelta: 6, step: { from: 6, to: 6 }, stepWhy: 'Leo held step 6 on the Ladder. He ended the week half way to the next step.',
      character: { honesty: 1, fairness: 2, humility: 1, kindness: 0 }, characterHighlight: { point: 'fairness', text: 'Leo said the other side’s best point out loud before answering it.' },
      workedOn: 'Giving reasons that others can check', bestReason: 'If 16-year-olds can work and pay tax, they should have a say in how it’s spent.', flickNote: 'Strong week.', facilitatorId: null, facilitatorNote: '', dinner: 'At what age should people be allowed to vote, and why that age?' },
  );
  /* Scores by week, attendance (1 = came, 0 = missed), badges and plain-words skills. Filled by Flick and the facilitator. */
  db.progress = db.progress || {};
  Object.assign(db.progress, {
    c_maya: { logic: [41, 48, 55, 59, 63, 68, 72], character: [47, 55, 58, 64, 70, 75, 79], attendance: [1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1], streak: 6,
      badges: [{ emoji: '🎉', colour: '#ffd23f', name: 'First session' }, { emoji: '💡', colour: '#ffe66b', name: 'Because Boss' }, { emoji: '🔥', colour: '#ff9f6b', name: 'On Fire' }, { emoji: '👂', colour: '#9be6c0', name: 'Good Listener' }, { emoji: '🏔️', colour: '#a9d6ff', name: 'Halfway There' }],
      skills: [{ status: 'ok', text: 'Gives a reason, not just an answer', since: 2 }, { status: 'ok', text: 'Backs reasons up with examples', since: 5 }, { status: 'ok', text: 'Votes for strong reasons, even ones she disagrees with', since: 5 }, { status: 'grow', text: 'Speaking first in a group', stage: 'working' }, { status: 'grow', text: 'Asking others “why do you think that?”', stage: 'next' }] },
    c_leo: { logic: [52, 57, 61, 66], character: [44, 49, 55, 58], attendance: [1, 1, 1, 0, 1, 1, 1], streak: 3,
      badges: [{ emoji: '🎉', colour: '#ffd23f', name: 'First session' }, { emoji: '🕵️', colour: '#ffd9a0', name: 'Flaw Finder' }],
      skills: [{ status: 'ok', text: 'Spots weak or unfair arguments quickly', since: 1 }, { status: 'ok', text: 'Gives reasons others can check', since: 2 }, { status: 'grow', text: 'Disagreeing kindly', stage: 'working' }, { status: 'grow', text: 'Changing his mind when a reason is better', stage: 'next' }] },
  });
  /* A safety incident in Vega. Leo was on the receiving end; the other child (Ravi) is shown to Leo's family by first name only. */
  db.safety = db.safety || [];
  db.safety.push({ id: 'saf_leo_1', ref: 'FL-S-1042', at: now - 14 * day, squadId: 'vega', childIds: ['c_leo', 'c_m12'], category: 'unkind_words',
    quotes: [{ childId: 'c_m12', text: 'that’s a dumb answer' }, { childId: 'c_leo', text: 'I still think games teach you to keep trying.' }],
    actions: ['flick_reminder', 'child_warned', 'family_told'], note: 'Another child in Vega used unkind words about Leo’s answer.',
    by: 'u_safe', source: 'flick', status: 'handled', handledBy: 'u_safe',
    outcome: 'Flick stepped in straight away and reminded the squad to criticise reasons, not people. The other child was warned and their family told. Leo said he was fine.' });
  db.threads = db.threads || [];
  db.threads.push(
    { id: 'th_grace', familyId: 'fam_chen', withUserId: 'u_grace', subject: 'Maya’s sessions', read: {}, messages: [{ by: 'u_grace', at: now - 2 * 36e5, text: 'Hi Wei! Just wanted to say Maya spoke up first on Wednesday for the first time. She was really proud.' }] },
    { id: 'th_support', familyId: 'fam_chen', withUserId: 'u_support', subject: 'Plans', read: { u_wei: now - 18 * 36e5 }, messages: [{ by: 'u_wei', at: now - 20 * 36e5, text: 'How do we move Maya to the facilitator plan?' }, { by: 'u_support', at: now - 19 * 36e5, text: 'Lovely to hear! I’ve switched it for you. It starts from the next payment date.' }] },
  );
  db.skips = db.skips || [];
});

/* ---------- reports ---------- */
/* db.reports holds two kinds of rows: weekly reports (Flick's summary, below) and facilitator recaps (source 'facilitator',
   written by facilitator/ sendRecap). A recap fills the facilitator note of that week's report, or stands as a short report
   of its own until the weekly one exists. */
const weeklyFor = childId => {
  const rows = (M.db().reports || []).filter(r => r.childId === childId), out = rows.filter(r => r.source !== 'facilitator').map(r => ({ ...r }));
  for (const rc of rows.filter(r => r.source === 'facilitator').sort((a, b) => a.date - b.date)) {
    const w = out.find(x => x.week === rc.week);
    if (w) { if (!w.facilitatorNote) Object.assign(w, { facilitatorNote: rc.note, facilitatorId: rc.by }); continue; }
    out.push({ id: rc.id, childId, week: rc.week, date: rc.date, question: rc.question, attended: null, logicDelta: null, characterDelta: null, character: rc.character || null, characterHighlight: null,
      step: rc.stepBefore != null && rc.stepAfter != null ? { from: rc.stepBefore, to: rc.stepAfter } : null, stepWhy: '', workedOn: null, bestReason: null, flickNote: null,
      facilitatorId: rc.by, facilitatorNote: rc.note, dinner: null, fromRecap: true });
  }
  return out.sort((a, b) => b.date - a.date);
};
/* What the parent app shows for one child, counted the same way everywhere (Account › Your data and the data export use
   this too): weeks of scores, weekly reports (with recaps merged), and attendance (the Season's attendance list, or the
   live session records when there are more of those). */
M.childRecords = childId => {
  const db = M.db(), p = db.progress?.[childId] || null, reports = weeklyFor(childId);
  const sessions = Object.entries(db.attendance || {}).filter(([, rows]) => rows?.[childId]).map(([session, rows]) => ({ session, ...rows[childId] }));
  return { scores: (p?.logic || []).length, reports: reports.length, attendance: Math.max((p?.attendance || []).length, sessions.length), progress: p, reportList: reports, sessions };
};
const reportView = r => ({ ...r, facilitator: r.facilitatorId ? (({ firstName, lastName }) => ({ firstName, lastName }))(M.db().users[r.facilitatorId] || {}) : null });
M.extend('reports', {
  /* Weekly reports for one child, newest first. Own family, the child's facilitator or staff. */
  list: childId => { M.ownChild(childId); return M.wait(weeklyFor(childId).map(reportView)); },
  /* A report as plain text, for the Download button. The real backend renders it in the parent's language. */
  text: reportId => {
    const raw = (M.db().reports || []).find(x => x.id === reportId); if (!raw) return Promise.reject(E('not_found'));
    const { c } = M.ownChild(raw.childId), r = weeklyFor(raw.childId).find(x => x.id === reportId) || weeklyFor(raw.childId).find(x => x.week === raw.week), L = F.L, stepName = x => x === 1 ? L('the top step') : L('step {n}', { n: x });
    const lines = [L('{name} · week {week} · {date}', { name: c.firstName, week: r.week, date: F.i18n.fmt.date(r.date, { day: 'numeric', month: 'long', year: 'numeric' }) }), '',
      L('Question: {q}', { q: r.question }), r.workedOn && L('Worked on: {w}', { w: r.workedOn }), r.bestReason && L('Best reason: “{r}”', { r: r.bestReason }),
      r.logicDelta != null && L('Logic +{l} · Character +{c}', { l: r.logicDelta, c: r.characterDelta }), ...(r.step ? [L('The Ladder: {step}', { step: stepName(r.step.to) }) + (r.stepWhy ? ` ${r.stepWhy}` : '')] : []),
      ...(r.characterHighlight ? [L('Character highlight: {text}', { text: r.characterHighlight.text })] : []), '',
      r.flickNote && L('Flick: {note}', { note: r.flickNote }), ...(r.facilitatorNote ? [L('{name}: {note}', { name: M.db().users[r.facilitatorId]?.firstName || '', note: r.facilitatorNote })] : []), '', r.dinner && L('For dinner: {q}', { q: r.dinner })];
    return M.wait(lines.filter(x => x !== false && x != null).join('\n'));
  },
  /* Scores, attendance, badges and skills across the Season. A child with no sessions yet gets empty lists. */
  progress: childId => {
    const { c } = M.ownChild(childId), p = M.db().progress?.[childId];
    return M.wait({ childId, week: p ? c.week : 0, weeks: M.CONFIG.season?.weeks ?? 12, plan: planOf(c), logic: [], character: [], attendance: [], streak: 0, badges: [], skills: [], ...(p || {}) });
  },
});

/* ---------- sessions ---------- */
/* SAMPLE DATA (made up): attendance for the last few sessions of Orion and Vega, so the parent app and the portal have
   something to show before a real session has run. Real attendance is written by the live session host (mock/live.js
   finish()) into db.attendance[sessionId] = { childId: { attended, minutes, late } }. The same seed is in mock/portal-seed.js;
   whichever page loads first writes it, once. */
if (!M.seeds.some(([n]) => n === 'sample-attendance')) M.seed('sample-attendance', db => {
  if (!M.slots) return;
  db.attendance = db.attendance || {};
  for (const tid of ['orion', 'vega']) {
    const t = db.squads[tid]; if (!t) continue;
    const plan = M.CONFIG.plans[t.type] || {}, past = M.slots(t, 12, Date.now() - 16 * day).filter(x => x.at + (plan.minutes || 45) * 6e4 < Date.now()).slice(-4);
    const kids = Object.values(db.children).filter(c => c.squadId === tid);
    past.forEach((x, i) => {
      const id = `${tid}_${x.ymd}`; if (db.attendance[id]) return;
      db.attendance[id] = {}; (db.sampleAttendance = db.sampleAttendance || []).push(id);
      kids.forEach((c, j) => {
        const missed = (i + j) % 5 === 3, late = !missed && (i + 2 * j) % 7 === 1;
        db.attendance[id][c.id] = { attended: !missed, minutes: missed ? 0 : late ? (plan.minutes || 45) - 9 : plan.minutes || 45, late };
      });
    });
  }
});

/* When a session in the past started (ms): from its id <squadId>_<YYYY-MM-DD>, or the demo's start time. */
const sessionAt = (db, id) => {
  const i = id.lastIndexOf('_'), t = db.squads[id.slice(0, i)], day0 = id.slice(i + 1); if (!t) return null;
  if (day0 === 'demo') return db.liveDemo?.[t.id]?.startsAt || db.rowsAt?.[t.id] || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day0)) return null;
  const [y, m, d] = day0.split('-').map(Number), [h, mi] = String(t.time || '16:00').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi), p = parts(guess, t.tz);
  return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - guess);
};
/* The live room's saved state (the prototype keeps it in localStorage 'flicky-live:<id>'; the real backend reads the session row). */
const liveSaved = id => { try { return JSON.parse(localStorage.getItem(`flicky-live:${id}`)); } catch (e) { return null; } };

/* Round ids in order (config live.rounds, from the live engine): stand, reason, faceoff, catch, rethink. */
const ROUND_IDS = ['stand', 'reason', 'faceoff', 'catch', 'rethink'];
const roundId = i => { const r = (M.CONFIG.live?.rounds || ROUND_IDS)[i]; return r == null ? null : typeof r === 'string' ? r : r.id || null; };
M.extend('sessions', {
  /* A child's past sessions, newest first: [{ id, squadId, date, at, minutes (session length), attended, late, minutesIn, skipped }].
     Only the child's own attendance, never anyone else's. Own family, the child, their facilitator or staff. */
  past: (childId, n = 8) => {
    const { c } = M.ownChild(childId), db = M.reload(), out = [];
    for (const [id, rows] of Object.entries(db.attendance || {})) {
      const r = rows?.[childId]; if (!r) continue;
      const tid = id.slice(0, id.lastIndexOf('_')), t = db.squads[tid], at = sessionAt(db, id); if (!t || !at || at > Date.now()) continue;
      const date = id.endsWith('_demo') ? ymdIn(at, t.tz) : id.slice(id.lastIndexOf('_') + 1);
      const sk = (db.skips || []).find(k => k.childId === c.id && k.date === date);
      out.push({ id, squadId: tid, date, at, minutes: (id.endsWith('_demo') && db.liveDemo?.[t.id]?.minutes) || M.CONFIG.plans[t.type]?.minutes || 45, attended: !!r.attended, late: !!r.late, minutesIn: r.minutes || 0, skipped: sk ? { reason: sk.reason } : null, demo: id.endsWith('_demo') });
    }
    return M.wait(out.sort((a, b) => b.at - a.at).slice(0, n));
  },
  /* Whether a session's room is open or running now: { status: 'none'|'waiting'|'live'|'ended', round, roundName, startedAt,
     endedAt, mine: [{ childId, online, late }] }. mine lists only the caller's own children in that squad. Nothing else about
     the room (no other children, no feed) comes back. A parent with no child in the squad gets 'forbidden'. */
  liveStatus: sessionId => {
    const id = String(sessionId || ''), tid = id.slice(0, id.lastIndexOf('_')), db = M.reload(), t = db.squads[tid];
    if (!t) throw E('not_found');
    const s = M.need('parent', 'child'), mine = Object.values(db.children).filter(c => c.squadId === tid && (s.role === 'parent' ? c.familyId === s.familyId : c.id === s.childId));
    if (!mine.length) throw E('forbidden');
    const st = liveSaved(id), ok = st && st.v === 1 && st.id === id;
    const stale = ok && st.status !== 'ended' && Date.now() > st.startsAt + (st.minutes + 10) * 6e4;
    return M.wait({ id, status: !ok ? 'none' : stale ? 'ended' : st.status, round: ok ? st.round : -1, roundName: ok ? roundId(st.round) : null,
      startedAt: ok ? st.startedAt : null, endedAt: ok ? st.endedAt : null,
      mine: mine.map(c => ({ childId: c.id, online: !!(ok && !stale && st.status !== 'ended' && st.players?.[c.id]?.online), late: !!(ok && st.players?.[c.id]?.late) })) }, 20);
  },

  /* A parent says their child can't make one session. reason: one of SKIP_REASONS. The facilitator (or the squad) is told. */
  skip: (childId, date, reason) => {
    const { s } = M.ownChild(childId); if (s.role !== 'parent') return Promise.reject(E('forbidden'));
    if (!['unwell', 'family', 'school', 'other'].includes(reason)) return Promise.reject(E('invalid', 'Unknown reason', { field: 'reason' }));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return Promise.reject(E('invalid', 'Bad date', { field: 'date' }));
    const db = M.db(); db.skips = db.skips || [];
    if (!db.skips.some(x => x.childId === childId && x.date === date)) db.skips.push({ childId, date, reason, at: Date.now(), by: s.userId });
    M.save(); return M.wait({ skipped: true, date, reason });
  },
  /* Undo a skip. */
  unskip: (childId, date) => {
    const { s } = M.ownChild(childId); if (s.role !== 'parent') return Promise.reject(E('forbidden'));
    const db = M.db(); db.skips = (db.skips || []).filter(x => !(x.childId === childId && x.date === date)); M.save(); return M.wait({ skipped: false, date });
  },
});

/* ---------- safety ---------- */
M.extend('safety', {
  /* Safety items involving this parent's children. Quotes: only the family's own child's words. Other children: first name only. */
  forFamily: () => {
    const s = M.need('parent'), db = M.db(), mine = new Set(ownKids(s).map(c => c.id));
    return M.wait((db.safety || []).filter(x => x.childIds.some(id => mine.has(id))).sort((a, b) => b.at - a.at).map(x => {
      const h = x.handledBy && db.users[x.handledBy];
      return { id: x.id, ref: x.ref, at: x.at, squadId: x.squadId, category: x.category, source: x.source, status: x.status, note: x.note, outcome: x.outcome || null, actions: x.actions || [],
        childIds: x.childIds.filter(id => mine.has(id)),
        others: x.childIds.filter(id => !mine.has(id)).map(id => M.publicName(db.children[id]?.firstName)).filter(Boolean),
        quotes: (x.quotes || []).filter(q => mine.has(q.childId)).map(q => ({ childId: q.childId, text: q.text })),
        withheldQuotes: (x.quotes || []).filter(q => !mine.has(q.childId)).length,
        handledBy: h ? { firstName: h.firstName, lastName: h.lastName } : null, mine: x.source === 'parent' && x.by === s.userId };
    }));
  },
  /* A parent raises a concern about their own child. Goes to the safeguarding team (db.safety, source 'parent', status 'open'). */
  raiseConcern: ({ childId, text } = {}) => {
    const s = M.need('parent'); const { c } = M.ownChild(childId); const t = String(text || '').trim();
    if (!t) return Promise.reject(E('invalid', 'Say what happened', { field: 'text' }));
    if (t.length > M.CONFIG.limits.messageMax) return Promise.reject(E('invalid', 'Too long', { field: 'text' }));
    const db = M.db(), item = { id: M.id('saf'), ref: ref(), at: Date.now(), squadId: c.squadId, childIds: [childId], category: 'parent_concern', quotes: [], actions: [], note: t, by: s.userId, source: 'parent', status: 'open' };
    (db.safety = db.safety || []).push(item); M.audit('safety.raiseConcern', { ref: item.ref, childId }); M.save();
    return M.wait({ id: item.id, ref: item.ref, status: item.status });
  },
});

/* ---------- messages ---------- */
const threadView = (t, s) => {
  const db = M.db(), w = db.users[t.withUserId], last = t.messages.at(-1), seen = t.read?.[s.userId] || 0;
  const kids = w?.role === 'facilitator' ? ownKids(s).filter(c => db.squads[c.squadId]?.facilitatorId === w.id).map(c => c.firstName) : [];
  return { id: t.id, subject: t.subject, with: w ? { id: w.id, firstName: w.firstName, lastName: w.lastName, role: w.role === 'admin' ? 'support' : w.role, children: kids } : null,
    unread: !!last && last.by !== s.userId && last.at > seen,
    messages: t.messages.map(m => ({ at: m.at, text: m.text, mine: m.by === s.userId, by: m.by === s.userId ? null : (db.users[m.by] ? { firstName: db.users[m.by].firstName, lastName: db.users[m.by].lastName } : null) })) };
};
const ownThread = (s, threadId) => { const t = (M.db().threads || []).find(x => x.id === threadId); if (!t) throw E('not_found'); if (t.familyId !== s.familyId) throw E('forbidden'); return t; };
M.extend('messages', {
  /* This family's conversations with their facilitators and Flicky support, newest activity first. */
  threads: () => { const s = M.need('parent'); return M.wait((M.db().threads || []).filter(t => t.familyId === s.familyId).sort((a, b) => (b.messages.at(-1)?.at || 0) - (a.messages.at(-1)?.at || 0)).map(t => threadView(t, s))); },
  /* Add a message to a thread. */
  reply: (threadId, text) => {
    const s = M.need('parent'), t = ownThread(s, threadId), v = String(text || '').trim();
    if (!v) return Promise.reject(E('invalid', 'Empty message', { field: 'text' }));
    if (v.length > M.CONFIG.limits.messageMax) return Promise.reject(E('invalid', 'Too long', { field: 'text' }));
    const at = Date.now(); t.messages.push({ by: s.userId, at, text: v }); t.read = { ...(t.read || {}), [s.userId]: at }; M.save();
    return M.wait(threadView(t, s));
  },
  /* Mark a thread as read by the signed-in parent. */
  markRead: threadId => { const s = M.need('parent'), t = ownThread(s, threadId); t.read = { ...(t.read || {}), [s.userId]: Date.now() }; M.save(); return M.wait(threadView(t, s)); },
  /* The family's thread with Flicky support, created empty if there isn't one yet. */
  support: () => {
    const s = M.need('parent'), db = M.db(); db.threads = db.threads || [];
    let t = db.threads.find(x => x.familyId === s.familyId && db.users[x.withUserId]?.staffRole === 'support');
    if (!t) { t = { id: M.id('th'), familyId: s.familyId, withUserId: 'u_support', subject: 'Support', read: {}, messages: [] }; db.threads.push(t); M.save(); }
    return M.wait(threadView(t, s));
  },
});

/* ---------- family ---------- */
M.extend('family', {
  /* The family's invite (referral) code for friends. Kept separate from the children's sign-in code (family.code),
     which must never be shared outside the family. */
  inviteCode: () => {
    const s = M.need('parent'), f = M.db().families[s.familyId];
    if (!f.inviteCode) { const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; f.inviteCode = `FL-${Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join('')}`; M.save(); }
    return M.wait({ code: f.inviteCode, discountPct: M.CONFIG.referral.discountPct });
  },
  /* Junior helpers (trained teens aged 14–16) may support a child's sessions only when every family in the squad said yes.
     Per child, off by default; a parent can withdraw at any time. db.juniorOptIns[familyId][childId] = { on, at }. */
  juniorHelpers: () => {
    const s = M.need('parent'), db = M.db(), mine = db.juniorOptIns?.[s.familyId] || {};
    return M.wait(Object.values(db.children).filter(c => c.familyId === s.familyId && !c.suspended).map(c => ({ childId: c.id, on: !!mine[c.id]?.on, at: mine[c.id]?.at || null })));
  },
  setJuniorHelpers: (childId, on) => {
    const s = M.need('parent'), db = M.db(), c = db.children[childId];
    if (!c || c.familyId !== s.familyId) return Promise.reject(E('forbidden'));
    if (typeof on !== 'boolean') return Promise.reject(E('invalid', null, { field: 'on' }));
    const ins = db.juniorOptIns = db.juniorOptIns || {}, fam = ins[s.familyId] = ins[s.familyId] || {};
    fam[childId] = { on, at: Date.now() }; M.save(); M.audit(on ? 'juniors.optIn' : 'juniors.optOut', { familyId: s.familyId, childId });
    return M.wait({ childId, on, at: fam[childId].at });
  },
});

/* =====================================================================================================================
   Phases 5–7, the family side (docs/api/parent.md): friendLinks, referral credit, report extras (reasoning check, session
   summaries, own child's highlights), the "best reason" card, family mode, sitting in on a session, the parent course.
   New config keys are added here with `M.CONFIG.<key> = M.CONFIG.<key> || …` until the lead moves them into seed.js.
   ===================================================================================================================== */
const C = M.CONFIG;
C.links = C.links || { kids: 'meetflicky.com/kids', site: 'meetflicky.com' };
C.links.join = C.links.join || `${C.links.site}/join`;      /* friendLink links: <links.join>/<code> (same keys as mock/onboarding.js) */
C.links.invite = C.links.invite || `${C.links.site}/invite`;  /* a family's own referral link: <links.invite>/<code> */
/* Friend links: a parent's invite link so friends join the same squad. maxFamilies: families one link can bring in;
   expiryDays: how long a link works; perChild: open links per child at once. Seats are still limited by the squad. */
C.friendLinks = C.friendLinks || { maxFamilies: 3, expiryDays: 14, perChild: 1 };
/* Referral credit: freeMonths per family who joins through a link and makes a first payment (mock/account.js gives it;
   referral.maxPerYear is set there too). */
C.referral = C.referral || { discountPct: 10, freeMonths: 1 };
/* Reminders and reports: how long before a session the reminder goes, and the hour the weekly report arrives. */
C.notify = C.notify || { reminderMinutes: 30, reportHour: 9 };
C.live = C.live || { opensMinutesBefore: 15 };
if (C.live.closesMinutesAfter == null) C.live.closesMinutesAfter = 10;
/* The shareable "best reason" card: text only. */
C.share = C.share || { maxChars: 240 };
/* Family mode: questions per age band (English keys; translated by the app). Merged with config.questionVote.bank when present. */
C.familyMode = C.familyMode || {
  choices: 3,
  questions: {
    '8-10': ['Should children choose what the family eats one night a week?', 'Is it ever OK to break a promise?', 'Should pets be allowed at school?', 'Is it better to be clever or kind?'],
    '11-13': ['Should there be a screen-free day every week at home?', 'Is it fair that grown-ups make most of the rules?', 'Should everyone learn to cook before they turn 14?', 'Is winning the most important part of a game?'],
    '14-16': ['Should teenagers choose their own bedtime?', 'Is it OK to keep a secret from your parents to protect a friend?', 'Should social media have an age limit of 16?', 'Is it better to be honest or polite?'],
  },
};
/* Parents watching a session (watch only). Every family in the squad must opt in; voice needs every family's voice opt-in too.
   maxWatchers: parents watching one session at once. The live room's 'parent-observer' role comes from the live engine;
   until it is there, config.features.parentObserver stays false and the app only shows the opt-in. */
C.observe = C.observe || { maxWatchers: 2 };
C.features = C.features || {};
if (C.features.parentObserver == null) C.features.parentObserver = false;
/* The parent course (Phase 7). Copy is English and translated by the app; the real server serves it from the content tables. */
C.parentCourse = C.parentCourse || { modules: [
  { id: 'reasons', title: 'Talking about reasons at home', minutes: 5, lessons: [
    { id: 'reasons-why', title: 'Ask “why?”, then wait', body: ['When your child gives an answer, ask “why?” and then wait. Count to five in your head: the pause is where the thinking happens.', 'Try not to give your own answer first. Children often copy the grown-up’s view instead of finding their own.'], tryThis: 'Tonight, ask one “why?” and wait five seconds before you say anything.' },
    { id: 'reasons-praise', title: 'Praise the reason, not the answer', body: ['Say what was good about how they argued: “You gave an example. That made it easy to follow.”', 'This tells them the thinking matters more than being right.'], tryThis: 'Notice one good reason this week and say out loud what made it good.' },
    { id: 'reasons-example', title: 'Ask for an example', body: ['“Can you think of a time that happened?” turns an opinion into something you can both look at.', 'One example isn’t proof. Ask if it would be true for everyone.'], tryThis: 'Ask “for example?” once at dinner.' },
  ] },
  { id: 'disagree', title: 'Handling disagreement', minutes: 5, lessons: [
    { id: 'disagree-idea', title: 'Argue with the idea, not the person', body: ['In Flicky sessions children learn to say “I disagree with that reason” rather than “you’re wrong”.', 'Use the same words at home, and point it out kindly when someone forgets.'], tryThis: 'Next time you disagree with your child, start with “I see it differently, because…”.' },
    { id: 'disagree-change', title: 'Changing your mind is a strength', body: ['Flick gives Sparks for changing your mind for a good reason. Show your child it’s safe at home too.', 'Say it out loud when they convince you: “Your reason changed my mind.”'], tryThis: 'Let your child’s reason change your mind about one small thing this week.' },
    { id: 'disagree-heated', title: 'When it gets heated', body: ['If voices rise, pause the debate. Strong feelings are fine, but thinking needs a calm head.', 'Come back to it later and ask each person to say the other side’s best reason first.'], tryThis: 'Agree a family word that means “let’s pause and come back to this”.' },
  ] },
  { id: 'ai', title: 'AI and kids', minutes: 5, lessons: [
    { id: 'ai-flick', title: 'What Flick does, and what it never does', body: ['Flick scores how well children give reasons. It never gives them the answer, and it never decides who is right.', 'A safety filter checks every message, and a trained grown-up reads anything it flags.'], tryThis: 'Ask your child what Flick said about their last reason.' },
    { id: 'ai-check', title: 'An AI can be wrong', body: ['AI tools sound sure of themselves even when they are wrong or make things up.', 'Teach the same question Flicky uses: “How do you know that?”'], tryThis: 'Look up one AI answer together and check it in a second place.' },
    { id: 'ai-private', title: 'Keeping private things private', body: ['Children should never type their full name, address, school or phone number into an AI tool or a chat.', 'In Flicky, Flick hides these straight away. Other apps may not.'], tryThis: 'Agree together which details stay private, online and off.' },
  ] },
] };

const day0 = 864e5;
const ownKid = childId => { const s = M.need('parent'); const { c } = M.ownChild(childId); return { s, c }; };
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = (prefix, n = 6) => `${prefix}${Array.from({ length: n }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('')}`;
const joinLink = code => `${C.links.join || `${C.links.site}/join`}/${code}`;
const inviteLink = code => `${C.links.invite || `${C.links.site}/invite`}/${code}`;
const squadSeatsLeft = (db, t) => Math.max(0, (t.max || C.plans[t.type]?.squadMax || 10) - Object.values(db.children).filter(c => c.squadId === t.id && !c.suspended).length);

/* Sample data (made up). Every key is only filled when empty, so data written by other apps (live rooms, the facilitator
   console, the children's app) is never overwritten. */
M.seed('parent-p567', db => {
  const now = Date.now();
  /* The same demo friendLink as mock/onboarding.js (sq_demo, 'ORION-FRIENDS'): whichever page runs first writes it. Referrals and
     credits (db.familyReferrals, db.referralCredits) belong to mock/onboarding.js and mock/account.js; this file only reads them. */
  db.friendLinks = db.friendLinks || {};
  if (!Object.values(db.friendLinks).some(q => q.code === 'ORION-FRIENDS')) db.friendLinks.sq_demo = { id: 'sq_demo', code: 'ORION-FRIENDS', familyId: 'fam_chen', childId: 'c_maya', squadId: 'orion', joined: ['fam_m5'], at: now - 9 * 864e5, expiresAt: now + 21 * 864e5 };
  /* Watching a session: four of the five other families in Orion have opted in. */
  db.observeOptIns = db.observeOptIns || {};
  db.observeOptIns.orion = db.observeOptIns.orion || { fam_m1: { watch: true, voice: false, at: now - 5 * day0 }, fam_m2: { watch: true, voice: true, at: now - 5 * day0 }, fam_m3: { watch: true, voice: false, at: now - 4 * day0 }, fam_m4: { watch: true, voice: true, at: now - 3 * day0 } };
  /* A finished Orion session: highlights (H1 writes them when a session ends) and its summary (H2's facilitator console). */
  const t = db.squads.orion; if (!t || !M.slots) return;
  const last = M.slots(t, 6, now - 10 * day0).filter(x => x.at + 60 * 6e4 < now && db.attendance?.[`orion_${x.ymd}`]?.c_maya?.attended !== false).at(-1); if (!last) return;
  const sid = `orion_${last.ymd}`;
  db.highlights = db.highlights || {};
  db.highlights[sid] = db.highlights[sid] || [
    { feedId: 'f12', childId: 'c_maya', firstName: 'Maya', text: 'Zoos can save animals that would die out, like the snow leopard.', rubric: 'example' },
    { feedId: 'f19', childId: 'c_m2', firstName: 'Aiko', text: 'Animals in the wild can roam for miles, and a zoo can’t give them that.', rubric: 'reason' },
  ];
  db.sessionSummaries = db.sessionSummaries || {};
  db.sessionSummaries[sid] = db.sessionSummaries[sid] || { sessionId: sid, squadId: 'orion', at: last.at, question: 'Should zoos exist?',
    forParents: 'The squad argued about zoos. Most started on “no”, and three children changed their minds after hearing examples about endangered animals. The best reasons gave a real example.',
    children: { c_maya: { note: 'Maya gave the reason of the session, with a real example, and changed one child’s mind.' } } };
});

/* ---------- friendLinks (Phase 5) ---------- */
const friendLinkStatus = (db, q, now = Date.now()) => q.revokedAt || q.revoked ? 'revoked' : now > q.expiresAt ? 'expired' : (q.joined || []).length >= (q.max ?? C.friendLinks.maxFamilies) || !db.squads[q.squadId] || squadSeatsLeft(db, db.squads[q.squadId]) === 0 ? 'full' : 'open';
/* A friendLink as its owner sees it: how many families joined, never who. */
const friendLinkView = (db, q) => ({ id: q.id, code: q.code, link: joinLink(q.code), childId: q.childId, squadId: q.squadId, status: friendLinkStatus(db, q),
  joinedCount: (q.joined || []).length, max: q.max ?? C.friendLinks.maxFamilies, seatsLeft: db.squads[q.squadId] ? squadSeatsLeft(db, db.squads[q.squadId]) : 0, createdAt: q.createdAt ?? q.at ?? null, expiresAt: q.expiresAt });
M.extend('friendLinks', {
  /* Make (or return the open) invite link for one child. Safe to retry: one open link per child (config.friendLinks.perChild). */
  create: ({ childId } = {}) => {
    const { s, c } = ownKid(childId), db = M.db();
    if (!c.squadId || !db.squads[c.squadId]) throw E('invalid', 'This child has no squad yet', { field: 'childId', reason: 'no_squad' });
    if (c.suspended) throw E('invalid', 'This child is stopped', { field: 'childId', reason: 'suspended' });
    db.friendLinks = db.friendLinks || {};
    const open = Object.values(db.friendLinks).filter(q => q.childId === c.id && q.squadId === c.squadId && friendLinkStatus(db, q) !== 'revoked' && friendLinkStatus(db, q) !== 'expired');
    if (open.length >= (C.friendLinks.perChild || 1)) return M.wait(friendLinkView(db, open[0]));
    const used = new Set(Object.values(db.friendLinks).map(q => q.code)); let code; do { code = randCode('SQ'); } while (used.has(code));
    const now = Date.now(), q = { id: M.id('sq'), code, familyId: s.familyId, childId: c.id, squadId: c.squadId, joined: [], max: C.friendLinks.maxFamilies, at: now, createdAt: now, expiresAt: now + C.friendLinks.expiryDays * day0, revokedAt: null };
    db.friendLinks[q.id] = q; M.audit('friendLinks.create', { friendLinkId: q.id, childId: c.id }); M.save();
    return M.wait(friendLinkView(db, q));
  },
  /* The family's friendLinks, newest first (open, full, expired and revoked). */
  mine: () => { const s = M.need('parent'), db = M.reload(); return M.wait(Object.values(db.friendLinks || {}).filter(q => q.familyId === s.familyId).map(q => friendLinkView(db, q)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))); },
  /* Stop a link. Families who already joined stay. Idempotent. */
  revoke: id => {
    const s = M.need('parent'), db = M.db(), q = db.friendLinks?.[id]; if (!q) throw E('not_found'); if (q.familyId !== s.familyId) throw E('forbidden');
    if (!q.revokedAt) { q.revokedAt = Date.now(); M.audit('friendLinks.revoke', { friendLinkId: id }); M.save(); }
    return M.wait(friendLinkView(db, q));
  },
});

/* ---------- referral credit (Phase 5) ---------- */
/* db.referralCredits[familyId] = [{ id, referralId, months, left, at, availableAt, status: 'held'|'available'|'used'|'void' }] (written by
   mock/account.js when a referred family pays; billing uses them at the next charge). */
M.referralBalance = (db, familyId) => {
  const list = (Array.isArray(db.referralCredits?.[familyId]) ? db.referralCredits[familyId] : []).filter(x => x.status !== 'void');
  /* 'held' until the referred family's refund window closes (mock/account.js); then usable. */
  const isHeld = x => x.status === 'held' && !(x.availableAt <= Date.now()), left = x => Math.max(0, x.left ?? x.months ?? 0);
  const earned = list.reduce((n, x) => n + (x.months || 0), 0), held = list.filter(isHeld).reduce((n, x) => n + left(x), 0);
  const available = list.filter(x => x.status === 'available' || (x.status === 'held' && !isHeld(x))).reduce((n, x) => n + left(x), 0);
  return { earned, used: Math.max(0, earned - available - held), available, held };
};
M.extend('referrals', {
  /* The family's referral link and credits. Counts only: never which families joined. */
  mine: () => {
    const s = M.need('parent'), db = M.reload(), f = db.families[s.familyId]; if (!f) throw E('not_found');
    if (!f.inviteCode) { let code; const used = new Set(Object.values(db.families).map(x => x.inviteCode).filter(Boolean)); do { code = randCode('FL-'); } while (used.has(code)); f.inviteCode = code; M.save(); }
    const refs = (db.familyReferrals || []).filter(r => r.referrerFamilyId === s.familyId && r.status !== 'void'), bal = M.referralBalance(db, s.familyId);
    const credits = (Array.isArray(db.referralCredits?.[s.familyId]) ? db.referralCredits[s.familyId] : []).filter(x => x.status !== 'void');
    const used = (db.invoices || []).filter(x => x.familyId === s.familyId).flatMap(x => (x.credits || []).filter(k => k.kind === 'referral').map(() => ({ at: x.date, months: 1, kind: 'used', invoiceRef: x.ref || null })));
    const history = [...credits.map(x => ({ at: x.at, months: x.months, kind: 'earned' })), ...used].sort((a, b) => b.at - a.at);
    return M.wait({ code: f.inviteCode, link: inviteLink(f.inviteCode), discountPct: C.referral.discountPct, freeMonths: C.referral.freeMonths, maxPerYear: C.referral.maxPerYear ?? null,
      joined: refs.length, waiting: refs.filter(r => r.status === 'pending').length, capped: refs.filter(r => r.status === 'capped').length, ...bal, history });
  },
});

/* ---------- report extras (Phases 5–6) ---------- */
const mineHighlight = (h, c) => !!h && h.childId === c.id;
const sessionTime = (db, id, fallback) => fallback || sessionAt(db, id) || null;
M.extend('reports', {
  /* Automatic session summaries (facilitator console) for sessions of the child's squad, newest first. Only the part
     written for parents (other children by first name only, as everywhere), and this child's own note. */
  sessionSummaries: (childId, n = 4) => {
    const { c } = ownKid(childId), db = M.reload(), out = [];
    for (const [sid, x] of Object.entries(db.sessionSummaries || {})) {
      const tid = sid.slice(0, sid.lastIndexOf('_')); if (tid !== c.squadId || !x) continue;
      const att = db.attendance?.[sid]?.[c.id]; if (att && !att.attended) continue;
      const text = x.forParents ?? x.parents ?? null, own = x.children?.[c.id], note = typeof own === 'string' ? own : own?.note || null;
      if (!text && !note) continue;
      out.push({ sessionId: sid, at: sessionTime(db, sid, x.at || x.endedAt), question: x.questionKey || x.question || null, text: text || null, forChild: note || null });
    }
    return M.wait(out.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, n));
  },
  /* The child's own lines among session highlights, newest first. Never another child's line. */
  highlights: (childId, n = 6) => {
    const { c } = ownKid(childId), db = M.reload(), out = [];
    for (const [sid, list] of Object.entries(db.highlights || {})) {
      if (!sid.startsWith(`${c.squadId}_`) || !Array.isArray(list)) continue;
      for (const h of list) if (mineHighlight(h, c)) out.push({ sessionId: sid, feedId: h.feedId ?? null, at: sessionTime(db, sid, h.at), text: String(h.text || '').slice(0, C.share.maxChars), rubric: h.rubric || null });
    }
    return M.wait(out.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, n));
  },
});

/* ---------- the "best reason" card (Phase 6) ---------- */
M.extend('share', {
  /* Make a text-only card of the child's own best reason. consent must be true every time; each card is a consent record.
     The server takes the text from the report or highlight (never from the browser). showName: the parent's choice. */
  bestReasonCard: ({ childId, reportId, sessionId, feedId, showName = false, consent, idempotencyKey } = {}) => {
    const { s, c } = ownKid(childId), db = M.db();
    if (consent !== true) throw E('invalid', 'Consent is needed for each card', { field: 'consent' });
    if (!/^[\w-]{8,64}$/.test(String(idempotencyKey || ''))) throw E('invalid', 'Bad key', { field: 'idempotencyKey' });
    db.shareConsents = db.shareConsents || [];
    const again = db.shareConsents.find(x => x.key === idempotencyKey && x.familyId === s.familyId);
    if (again) return M.wait(again.card);
    let text = null, question = null, week = null;
    if (reportId) { const r = weeklyFor(c.id).find(x => x.id === reportId); if (!r || !r.bestReason) throw E('not_found'); text = r.bestReason; question = r.question; week = r.week; }
    else if (sessionId) { const h = (db.highlights?.[sessionId] || []).find(x => (feedId == null || x.feedId === feedId) && mineHighlight(x, c)); if (!h || !sessionId.startsWith(`${c.squadId}_`)) throw E('not_found'); text = h.text; question = db.sessionSummaries?.[sessionId]?.question || null; }
    else throw E('invalid', 'Choose a reason', { field: 'source' });
    const card = { id: M.id('card'), text: String(text).slice(0, C.share.maxChars), question, week, firstName: showName ? c.firstName : null, at: Date.now() };
    db.shareConsents.push({ id: M.id('sc'), key: idempotencyKey, familyId: s.familyId, childId: c.id, by: s.userId, at: card.at, source: reportId ? { reportId } : { sessionId, feedId: feedId ?? null }, showName: !!showName, policyVersion: C.policy.version, card });
    M.audit('share.bestReasonCard', { childId: c.id, showName: !!showName }); M.save();
    return M.wait(card);
  },
  /* The family's sharing consents, newest first (shown under Safety). */
  consents: () => { const s = M.need('parent'); return M.wait((M.db().shareConsents || []).filter(x => x.familyId === s.familyId).sort((a, b) => b.at - a.at).map(x => ({ id: x.id, childId: x.childId, at: x.at, showName: x.showName, text: x.card.text }))); },
});

/* ---------- family mode (Phase 6): parent and child debate at home, Flick referees. Nothing is stored or shared. ---------- */
const famQuestions = c => { const band = c.ageBand || M.band(c.age); return [...new Set([...(C.familyMode.questions?.[band] || []), ...(C.questionVote?.bank?.[band] || [])])]; };
M.extend('familyMode', {
  /* A few questions for this child's age band: [{ key, text }]. The app translates text. */
  questions: childId => {
    const { c } = ownKid(childId), all = famQuestions(c), n = Math.min(C.familyMode.choices || 3, all.length), start = Math.floor(Math.random() * Math.max(1, all.length));
    return M.wait(Array.from({ length: n }, (_, i) => all[(start + i) % all.length]).map(key => ({ key, text: key })));
  },
  /* Flick's call on one turn. The server judges (the same judge as live rounds); the browser never sends points.
     who: 'child' | 'parent'. Nothing is saved and nothing reaches the squad. */
  judge: ({ childId, questionKey, side, text, who, changedFrom } = {}) => {
    const { c } = ownKid(childId);
    if (!famQuestions(c).includes(questionKey)) throw E('invalid', 'Unknown question', { field: 'questionKey' });
    if (!['yes', 'no', 'depends'].includes(side)) throw E('invalid', 'Pick a side', { field: 'side' });
    if (!['child', 'parent'].includes(who)) throw E('invalid', null, { field: 'who' });
    const t = String(text || '').trim(); if (!t) throw E('invalid', 'Say why', { field: 'text' });
    if (t.length > (C.limits.reasonMax || 240)) throw E('invalid', 'Too long', { field: 'text' });
    if (!M.flick) throw E('unavailable');
    const v = M.flick.judge({ text: t, lang: c.language || 'en', question: questionKey, side, round: changedFrom ? 4 : 1, childAge: who === 'child' ? c.age : null, changedFrom: changedFrom || undefined });
    return M.wait({ rubric: v.rubric, points: v.safety?.hidden ? 0 : v.sparks ?? v.score ?? 0, reason: !!v.reason, example: !!v.example, feedback: v.feedback || '', followUp: v.followUp || '', hidden: !!v.safety?.hidden });
  },
});

/* ---------- sitting in on a session, watch only (Phase 6) ---------- */
const squadFamilies = (db, squadId) => [...new Set(Object.values(db.children).filter(c => c.squadId === squadId && !c.suspended).map(c => c.familyId))];
M.observeRules = (db, squadId) => {
  const fams = squadFamilies(db, squadId), o = db.observeOptIns?.[squadId] || {}, t = db.squads[squadId];
  const watch = fams.filter(f => o[f]?.watch).length, voice = fams.filter(f => o[f]?.watch && o[f]?.voice).length;
  return { families: fams.length, watchOptedIn: watch, voiceOptedIn: voice, allowed: fams.length > 0 && watch === fams.length, voice: !!t && t.type === 'squadlive' && fams.length > 0 && voice === fams.length };
};
const observeView = (db, s, c) => { const o = db.observeOptIns?.[c.squadId]?.[s.familyId] || {}; return { childId: c.id, squadId: c.squadId, mine: { watch: !!o.watch, voice: !!(o.watch && o.voice), at: o.at || null }, ...M.observeRules(db, c.squadId), maxWatchers: C.observe.maxWatchers, ready: !!(db.configPatch?.features?.parentObserver ?? C.features.parentObserver) }; };
M.extend('observe', {
  /* Whether parents may watch this child's squad, and this family's own choice. Counts only, never which families. */
  status: childId => { const { s, c } = ownKid(childId); if (!c.squadId) throw E('invalid', null, { field: 'childId', reason: 'no_squad' }); return M.wait(observeView(M.reload(), s, c)); },
  /* Opt in or out, per squad, per family. voice needs watch. */
  setOptIn: ({ childId, watch, voice } = {}) => {
    const { s, c } = ownKid(childId), db = M.db(); if (!c.squadId) throw E('invalid', null, { field: 'childId', reason: 'no_squad' });
    const o = (db.observeOptIns = db.observeOptIns || {})[c.squadId] = db.observeOptIns[c.squadId] || {};
    o[s.familyId] = { watch: !!watch, voice: !!watch && !!voice, at: Date.now(), by: s.userId };
    M.audit('observe.setOptIn', { squadId: c.squadId, watch: !!watch, voice: !!watch && !!voice }); M.save();
    return M.wait(observeView(db, s, c));
  },
});
/* Prototype only (not API): every other family in a squad opts in, so the "watch" state can be tried. */
M.observeAllOptIn = (squadId, voice = false) => { const db = M.db(), o = (db.observeOptIns = db.observeOptIns || {})[squadId] = db.observeOptIns[squadId] || {}; for (const f of squadFamilies(db, squadId)) if (!o[f]?.watch || (voice && !o[f].voice)) o[f] = { watch: true, voice: !!voice || !!o[f]?.voice, at: Date.now(), by: 'proto' }; M.save(); };

/* ---------- the parent course (Phase 7) ---------- */
const lessonIds = () => (C.parentCourse.modules || []).flatMap(m => m.lessons.map(l => l.id));
const courseView = done => { const ids = lessonIds(); return { done: Object.fromEntries(Object.entries(done || {}).filter(([k]) => ids.includes(k))), total: ids.length, count: ids.filter(i => done?.[i]).length }; };
M.extend('course', {
  /* This parent's progress: { done: { lessonId: at }, total, count }. Content is config.parentCourse. */
  progress: () => { const s = M.need('parent'); return M.wait(courseView(M.db().parentCourse?.[s.userId])); },
  /* Mark a lesson done (idempotent: the first time is kept). */
  complete: lessonId => {
    const s = M.need('parent'); if (!lessonIds().includes(lessonId)) throw E('invalid', 'Unknown lesson', { field: 'lessonId' });
    const db = M.db(), p = (db.parentCourse = db.parentCourse || {})[s.userId] = db.parentCourse[s.userId] || {};
    if (!p[lessonId]) { p[lessonId] = Date.now(); M.save(); }
    return M.wait(courseView(p));
  },
});
})();
