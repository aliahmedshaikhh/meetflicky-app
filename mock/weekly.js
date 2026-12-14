/* Weekly reports (Phase B5). Every Saturday at 09:00 in the family's time zone, each child who took part in a session
   that week gets a report for their parents, built from the week's real sessions (db.sessionScores, written when a room
   ends in mock/live.js). The server runs it as a job:
     1. M.weeklyDue(now)                 -> what is due, with the input for Flick's two personal lines
     2. the server asks Claude for those lines (server/flick.js 'weekly'), outside the rules
     3. M.writeWeekly(item, notes|null)  -> the report; without Claude's lines, the templates below are used
   A facilitator's recap for the same squad week is merged in by mock/parent.js (weeklyFor), as before.
   Loaded on the server only (server/lib/sandbox.js). */
(() => {
'use strict';
const F = window.Flicky, M = F.mock;
const day = 864e5;
const CHAR = ['honesty', 'fairness', 'humility', 'kindness'];
M.CONFIG.reports = { lateDays: 2, ...(M.CONFIG.reports || {}) };   // a report more than lateDays late is skipped, not sent

/* Wall-clock time in a time zone -> the moment it happens. */
const offsetOf = (t, tz) => {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
  } catch (e) { return 0; }
};
/* The latest Saturday 09:00 (in tz) at or before now. */
M.reportTime = (now, tz) => {
  const local = new Date(now + offsetOf(now, tz));                 // the wall clock there, read as UTC
  const back = (local.getUTCDay() + 1) % 7;                         // days since Saturday
  let wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - back, 9);
  if (wall > now + offsetOf(now, tz)) wall -= 7 * day;
  const guess = wall - offsetOf(wall, tz);
  return wall - offsetOf(guess, tz);
};

const tzOf = (db, c) => db.users[db.families[c.familyId]?.guardians?.[0]]?.tz || db.squads[c.squadId]?.tz || 'UTC';

/* -> [{ childId, at, week, input }] for reports due now and not yet written. Only the latest week is written: a report
   that is more than config.reports.lateDays late is skipped rather than sent. */
M.weeklyDue = (now = Date.now()) => {
  const db = M.db(), out = [], late = (M.fullConfig().reports?.lateDays ?? 2) * day;
  db.weeklyDone = db.weeklyDone || {};
  for (const c of Object.values(db.children)) {
    if (c.suspended) continue;
    const at = M.reportTime(now, tzOf(db, c));
    if ((db.weeklyDone[c.id] || 0) >= at || now - at > late) continue;
    const week = (db.sessionScores?.[c.id] || []).filter(x => x.at >= at - 7 * day && x.at < at && x.kind !== 'catchup');
    if (!week.length) { db.weeklyDone[c.id] = at; continue; }   // no session this week: no report
    const sum = k => week.reduce((a, x) => a + (+x[k] || 0), 0);
    const points = Object.fromEntries(CHAR.map(p => [p, week.reduce((a, x) => a + (x.characterPoints?.[p] || 0), 0)]));
    const best = week.filter(x => x.best).sort((a, b) => b.bestPoints - a.bestPoints)[0];
    const first = [...week].sort((a, b) => a.at - b.at)[0], last = [...week].sort((a, b) => b.at - a.at)[0];
    out.push({ childId: c.id, at, squadId: last.squadId || c.squadId, input: {
      lang: db.users[db.families[c.familyId]?.guardians?.[0]]?.language || c.language || 'en', ageBand: c.ageBand, questions: [...new Set(week.map(x => x.question).filter(Boolean))], sessions: week.length,
      reasons: sum('reasons'), examples: sum('examples'), changedMind: week.some(x => x.changedMind), steelmen: sum('steelmen'), caught: sum('caught'),
      logic: sum('logic'), character: sum('character'), characterPoints: points, bestReason: best?.best || null,
      step: first.stepFrom != null && last.stepTo != null ? { from: first.stepFrom, to: last.stepTo } : null, question: last.question || null,
    } });
  }
  return out;
};

/* The templates when Claude's lines aren't there (no key, a failure, or a line the safety rules stopped). */
const fallbackNotes = i => {
  const workedOn = i.caught ? 'Spotting a weak argument' : i.changedMind ? 'Changing their mind for a good reason' : i.steelmen ? 'Saying the other side’s point fairly'
    : i.reasons && i.examples < i.reasons ? 'Backing up a reason with a real example' : 'Listening to the other side before answering';
  const did = i.examples ? `{name} gave ${i.reasons} ${i.reasons === 1 ? 'reason' : 'reasons'} this week and backed ${i.examples} with an example.`
    : i.reasons ? `{name} gave ${i.reasons} ${i.reasons === 1 ? 'reason' : 'reasons'} this week.` : '{name} listened to the squad this week.';
  const next = i.reasons && !i.examples ? 'Next step: adding “for example…” to one reason.' : !i.changedMind ? 'Next step: asking someone on the other side for their best reason.' : 'Next step: explaining what changed their mind.';
  return { workedOn, flickNote: `${did} ${next}` };
};
const stepWhy = (name, s) => !s ? '' : s.to < s.from ? `${name} moved up the Ladder this week, from step ${s.from} to step ${s.to}.`
  : s.to > s.from ? `${name} went from step ${s.from} to step ${s.to} on the Ladder. Nobody stays down for long: good reasons win steps back.`
  : `${name} held step ${s.to} on the Ladder.`;

/* Writes one report from M.weeklyDue's item. notes: Claude's { workedOn, flickNote }, or null. */
M.writeWeekly = (item, notes = null) => {
  const db = M.db(), c = db.children[item.childId]; if (!c) return null;
  db.weeklyDone = db.weeklyDone || {};
  if ((db.weeklyDone[c.id] || 0) >= item.at) return null;
  const i = item.input, n = notes || fallbackNotes(i), name = c.firstName;
  const top = CHAR.map(p => [p, i.characterPoints[p] || 0]).sort((a, b) => b[1] - a[1])[0];
  const r = {
    id: M.id('rep'), childId: c.id, week: db.squadProgress?.[item.squadId]?.week || null, date: item.at, squadId: item.squadId, source: 'flick', ai: !!notes,
    question: i.question, attended: i.sessions, logicDelta: i.logic, characterDelta: i.character, character: i.characterPoints,
    characterHighlight: top && top[1] > 0 ? { point: top[0], text: `${name} earned ${top[1]} ${top[0]} ${top[1] === 1 ? 'point' : 'points'} this week.` } : null,
    step: i.step, stepWhy: stepWhy(name, i.step), workedOn: n.workedOn, bestReason: i.bestReason, flickNote: n.flickNote.replace(/\{name\}/g, name),
    facilitatorId: null, facilitatorNote: '', dinner: i.question ? `What’s the best reason someone could give for the other side of “${i.question}”?` : null,
  };
  (db.reports = db.reports || []).push(r);
  db.weeklyDone[c.id] = item.at;
  M.mail?.('report_ready', { childId: c.id, reportId: r.id });
  M.save();
  return r;
};
})();
