/* Mock backend for the student app (student/). Made-up data and the functions the student screens call.
   Loaded after mock/seed.js and mock/adapter.js. The real backend implements the same functions (docs/api/student.md).
   Content (puzzles, badge names, stickers, goals) is returned already in the child's language, as the real server will:
   here F.L() stands in for the server's translations. */
(() => {
'use strict';
const F = window.Flicky;
const M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const L = (s, v) => F.L(s, v);
const day = 864e5;
const now = Date.now();

/* ---------- made-up data ---------- */
/* Practice puzzles. `a` (the right answer) never leaves the server. */
const PUZZLES = {
  logic: { em: '🧠', colour: '#b9dcff', name: 'Logic battle', desc: 'Does the answer really follow?', list: [
    { id: 'pz_logic_1', q: 'All cats in town are black. Milo is black. Is Milo a cat?', o: ['Yes, definitely', 'Not necessarily', 'No, never'], a: 1, hint: 'Could something else in town be black too?', why: 'Yes! A black dog or a black hat is black too. Being black doesn’t make Milo a cat.' },
    { id: 'pz_logic_2', q: 'Every Zog can fly. Pip is a Zog. Can Pip fly?', o: ['Yes', 'Not necessarily', 'No'], a: 0, hint: 'What does the rule say about every Zog?', why: 'Right. If every Zog can fly and Pip is a Zog, Pip can fly.' },
  ] },
  flaw: { em: '🕵️', colour: '#ffd9a0', name: 'Spot the flaw', desc: 'Find what’s wrong with a reason', list: [
    { id: 'pz_flaw_1', q: '“Everyone in my school has a phone, so phones must be safe for kids.” What’s the flaw?', o: ['Lots of people doing something doesn’t make it safe', 'Phones cost too much', 'There’s no flaw'], a: 0, hint: 'Does “everyone does it” prove it’s safe?', why: 'Exactly. Popular isn’t the same as safe.' },
    { id: 'pz_flaw_2', q: '“I ate carrots and then got a good mark. Carrots make you clever!”', o: ['One time isn’t proof. Something else could have caused it', 'Carrots are orange', 'It’s a great reason'], a: 0, hint: 'What else might have helped with the good mark?', why: 'Yes! Maybe you studied, or the test was easy. One time doesn’t prove carrots did it.' },
  ] },
  reason: { em: '💡', colour: '#ffe66b', name: 'Best reason', desc: 'Pick the strongest reason', list: [
    { id: 'pz_reason_1', q: 'Which is the strongest reason for “Kids should help with chores”?', o: ['Because my mum says so', 'Because everyone uses the house, so everyone helps keep it nice', 'Because chores are fun'], a: 1, hint: 'Which one would still make sense to someone who disagrees?', why: 'That one works for everyone, not just you. That’s a strong reason.' },
  ] },
  order: { em: '🔢', colour: '#c9f0b0', name: 'What comes first?', desc: 'Put ideas in the right order', list: [
    { id: 'pz_order_1', q: 'You want to plant a tree. What do you do first?', o: ['Water it', 'Dig a hole', 'Put the tree in'], a: 1, hint: 'Where does the tree need to go?', why: 'Yes. Hole first, then the tree, then water.' },
  ] },
};
const PUZ_BY_ID = {};
for (const [mode, m] of Object.entries(PUZZLES)) for (const p of m.list) PUZ_BY_ID[p.id] = { ...p, mode };

/* Badges reward thinking habits (spec §5). Names, how to earn them and the count come from config.badges. */
const BADGE_COLOURS = ['#ffe66b', '#ff9f6b', '#c9b2ff', '#9be6c0', '#ffd9a0', '#a9d6ff', '#ffc0d3'];
const BADGES = () => (M.CONFIG.badges || []).map((b, i) => ({ id: b.id, em: b.em, colour: b.colour || BADGE_COLOURS[i % BADGE_COLOURS.length], name: b.name, how: b.how, need: b.rule?.count || 1, rule: b.rule || {} }));
const STICKERS = [{ id: 'reason', em: '💡', name: 'Great reason' }, { id: 'listen', em: '👂', name: 'Good listener' }, { id: 'brave', em: '🦁', name: 'Brave mind-change' }, { id: 'kind', em: '💛', name: 'Kind words' }];
/* The squad's promises when a values pack has none of its own: short, in kid words. */
const PROMISES = ['I say why I think it.', 'I let my squad-mates finish.', 'I can change my mind. That’s brave.', 'I argue with the idea, never the person.'];

M.seed('student', db => {
  /* This week's squad question. The live session debates it. */
  db.currentQuestion = 'Should homework be banned?';
  /* db.ladder (each child's step, 1 = top) is seeded in mock/seed.js, shared with the live session and the facilitator. */
  /* Each child's past weeks: question, Logic and Character after the week, step on the Ladder at the end of the week. */
  db.history = db.history || {};
  db.history.c_maya = {
    weeks: [
      ['Is it fair that older kids get a later bedtime?', 41, 47, 6], ['Should every squad have a pet?', 48, 55, 5],
      ['All cats in town are black. Milo is black. Is Milo a cat?', 55, 58, 4], ['Should robots run sports matches?', 59, 64, 3],
      ['Is a white lie ever kind?', 63, 70, 4], ['Should zoos exist?', 68, 75, 4],
    ].map(([question, logic, character, step], i) => ({ week: i + 1, question, logic, character, step })),
    best: [
      { text: 'Zoos can protect animals that would die out, for example the snow leopard.', week: 6, votes: 4 },
      { text: 'A robot can see every foul, but it can’t tell if someone fell by accident.', week: 4, votes: 3 },
      { text: 'A white lie is kind only if it doesn’t stop someone fixing a problem.', week: 5, votes: 5 },
    ],
    attended: [true, false, true],
  };
  db.history.c_leo = {
    weeks: [['Should robots run sports matches?', 52, 58, 6], ['Is a white lie ever kind?', 57, 63, 5], ['Should zoos exist?', 61, 67, 5]].map(([question, logic, character, step], i) => ({ week: i + 1, question, logic, character, step })),
    best: [{ text: 'A robot never gets tired, but it can’t see why a player did something.', week: 1, votes: 3 }],
    attended: [true, false, true],
  };
  /* Badge progress the server keeps per child. */
  db.badgeProgress = db.badgeProgress || {};
  db.badgeProgress.c_maya = { firstExample: 1, fiveInARow: 5, braveMindChange: 0, fairListener: 2, caughtFlick: 0 };
  db.badgeProgress.c_leo = { firstExample: 1, fiveInARow: 3, braveMindChange: 1, fairListener: 1, caughtFlick: 0 };
  /* Stickers between squad-mates (ids only; the screen shows first names). */
  db.stickers = db.stickers || [];
  db.stickers.push({ id: 'st_1', from: 'c_m1', to: 'c_maya', sticker: 'reason', at: now - 2 * day }, { id: 'st_2', from: 'c_m2', to: 'c_maya', sticker: 'kind', at: now - 5 * day }, { id: 'st_3', from: 'c_m3', to: 'c_maya', sticker: 'listen', at: now - 9 * day });
  /* Weekly goals. */
  db.goals = { orion: { text: 'Everyone speaks at least twice in each session.', done: 3, target: 4, reward: 'a new crest colour', trend: [61, 63, 64, 68, 70, 74] } };
  db.childGoals = { c_maya: { text: 'Give 3 reasons with a “for example”.', done: 2, target: 3 } };
  /* Last session's result for the made-up child, in the shape a live room leaves (mock/live.js finish()), so the recap
     has something to show. Steps: 1 = the top of the Ladder. Ids and first names only, never a surname. */
  db.sessionResults = db.sessionResults || {};
  db.sessionResults.c_maya = {
    sessionId: 'orion_demo-past', live: true, at: now - 3 * day, claimed: true, childId: 'c_maya', question: 'Should zoos exist?', side: 'yes', earned: 4, stepFrom: 3, stepTo: 3, steps: 6, ladderCounts: true, characterPoints: { honesty: 0, fairness: 1, humility: 0, kindness: 1 },
    moves: [], changedMind: false, reasons: 2, line: 'Zoos can protect animals that would die out, for example the snow leopard.', example: true,
    faceoffs: [{ vsId: 'c_m2', challenger: true, won: false }], ladder: [],
  };
  db.practiceLog = db.practiceLog || {};
  /* Daily practice streaks: Maya practised the last 4 days (not yet today). */
  if (db.children.c_maya) Object.assign(db.children.c_maya, { practiceStreak: 4, practiceLast: new Date(now - day).toISOString().slice(0, 10) });
  db.safety = db.safety || [];
});

/* ---------- helpers ---------- */
const me = () => { const s = M.need('child'); const c = M.db().children[s.childId]; if (!c) throw E('not_found'); return { s, c }; };
const localDay = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
/* The UTC instant of a wall-clock time in a time zone. */
const zoned = (y, mo, d, h, mi, tz) => {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(guess).map(x => [x.type, x.value]));
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return guess - (asLocal - guess);
};
const onHoliday = ymd => (M.CONFIG.holidays || []).some(h => ymd >= h.from && ymd <= h.to);
/* M.schedule (a squad's next session times) is in mock/live.js, shared by every app. */
/* Another child as this child may see them: first name and avatar only. */
const mateOf = c => c ? { id: c.id, firstName: M.publicName(c.firstName), colour: c.colour, world: c.world || null } : null;
const today = () => new Date().toISOString().slice(0, 10);
const prog = cid => { const db = M.db(); db.badgeProgress[cid] = db.badgeProgress[cid] || {}; return db.badgeProgress[cid]; };
/* Badge steps that come from a claimed live result (config.badges[].rule says what counts). The real backend adds these
   when the session ends. */
const countResult = cid => {
  const r = M.db().sessionResults?.[cid];
  if (!r || !r.claimed || r.badgesCounted || r.practice) return;
  const p = prog(cid);
  for (const b of BADGES()) {
    const k = b.rule.kind, add = k === 'example' ? (r.example ? 1 : 0) : k === 'changedMind' ? (r.after === 'changed' || r.changedMind ? 1 : 0)
      : k === 'character' ? (r.characterPoints?.[b.rule.point] || 0) : k === 'caught' ? (r.caught || 0) : k === 'sessionsInARow' ? (r.live ? 1 : 0) : 0;
    if (add) p[b.id] = (p[b.id] || 0) + add;
  }
  r.badgesCounted = true; M.save();
};

/* ---------- practice ---------- */
/* Daily practice (config.practice): puzzles a day, and a streak of days in a row with at least one solved puzzle.
   A day missed resets the streak; it shows 0 until the child practises again. */
const dailyGoal = () => M.CONFIG.practice?.puzzlesPerDay ?? M.CONFIG.xp.practiceGoal;
const ymdOf = t => new Date(t).toISOString().slice(0, 10);
const practiceStreak = c => (c.practiceLast === today() || c.practiceLast === ymdOf(Date.now() - day)) ? c.practiceStreak || 0 : 0;
const countPracticeDay = c => {
  if (c.practiceLast === today()) return;
  c.practiceStreak = c.practiceLast === ymdOf(Date.now() - day) ? (c.practiceStreak || 0) + 1 : 1;
  c.practiceLast = today();
};
M.extend('practice', {
  /* The practice modes, with today's count. */
  modes: () => { const { c } = me(); return M.wait({ modes: Object.entries(PUZZLES).map(([id, m]) => ({ id, em: m.em, colour: m.colour, name: L(m.name), desc: L(m.desc), count: m.list.length })), practiced: c.practiced || 0, goal: dailyGoal(), streak: practiceStreak(c) }); },
  /* The puzzles in one mode, without the answers. */
  puzzles: mode => { me(); const m = PUZZLES[mode]; if (!m) throw E('invalid', 'No such mode', { field: 'mode' }); return M.wait({ mode, em: m.em, name: L(m.name), puzzles: m.list.map(p => ({ id: p.id, q: L(p.q), options: p.o.map(x => L(x)) })) }); },
  /* Checks an answer on the server. XP comes from config.xp: first try or a retry. */
  answer: (puzzleId, choice) => {
    const { s, c } = me(), p = PUZ_BY_ID[puzzleId], db = M.db();
    if (!p) throw E('not_found');
    if (!Number.isInteger(+choice) || +choice < 0 || +choice >= p.o.length) throw E('invalid', 'Bad choice', { field: 'choice' });
    const log = db.practiceLog[s.childId] = db.practiceLog[s.childId] || { day: today(), tries: {}, solved: [] };
    if (log.day !== today()) { log.day = today(); log.tries = {}; log.solved = []; c.practiced = 0; }
    if (+choice !== p.a) { log.tries[puzzleId] = (log.tries[puzzleId] || 0) + 1; M.save(); return M.wait({ right: false, hint: L(p.hint) }); }
    const cfg = M.CONFIG.xp, again = log.solved.includes(puzzleId);
    const xp = again ? 0 : (log.tries[puzzleId] ? cfg.puzzleRetry : cfg.puzzleFirstTry);
    if (!again) {
      log.solved.push(puzzleId); c.xp = (c.xp || 0) + xp; c.practiced = Math.min(dailyGoal(), (c.practiced || 0) + 1); countPracticeDay(c);
          }
    M.save();
    return M.wait({ right: true, why: L(p.why), xp, xpTotal: c.xp, practiced: c.practiced, goal: dailyGoal(), streak: practiceStreak(c) });
  },
  /* Every badge with this child's progress. */
  badges: () => { const { s } = me(); countResult(s.childId); const p = prog(s.childId); return M.wait(BADGES().map(b => ({ id: b.id, em: b.em, colour: b.colour, name: L(b.name), how: L(b.how), have: Math.min(b.need, p[b.id] || 0), need: b.need }))); },
  /* Sticker kinds and the stickers this child got. Senders appear by first name only. */
  stickers: () => {
    const { s } = me(), db = M.db();
    return M.wait({
      kinds: STICKERS.map(k => ({ id: k.id, em: k.em, name: L(k.name) })),
      received: db.stickers.filter(x => x.to === s.childId).sort((a, b) => b.at - a.at).slice(0, 20).map(x => ({ id: x.id, sticker: x.sticker, at: x.at, from: mateOf(db.children[x.from]) })),
    });
  },
  /* Sends a sticker to a squad-mate. Only to children in the same squad, never to yourself, one of each kind per mate per day. */
  sendSticker: (toChildId, stickerId) => {
    const { s, c } = me(), db = M.db(), to = db.children[toChildId];
    if (!to || !c.squadId || to.squadId !== c.squadId || to.id === c.id) throw E('forbidden');
    if (!STICKERS.some(k => k.id === stickerId)) throw E('invalid', 'No such sticker', { field: 'sticker' });
    const dup = db.stickers.find(x => x.from === s.childId && x.to === toChildId && x.sticker === stickerId && x.at > Date.now() - day);
    if (dup) return M.wait({ sent: true, again: true });
    db.stickers.push({ id: M.id('st'), from: s.childId, to: toChildId, sticker: stickerId, at: Date.now() });
    if (stickerId === 'kind') { const p = prog(toChildId); p.kind = (p.kind || 0) + 1; }
    M.save(); return M.wait({ sent: true });
  },
  /* This week's goal for the child and for their squad, and the squad’s Character trend (squad-wide, no names). */
  goals: () => {
    const { s, c } = me(), db = M.db(), g = db.childGoals?.[s.childId], t = c.squadId && db.goals?.[c.squadId];
    return M.wait({
      mine: g ? { text: L(g.text), done: g.done, target: g.target } : null,
      squad: t ? { text: L(t.text), done: t.done, target: t.target, reward: L(t.reward), trend: t.trend } : null,
      promises: PROMISES.map(x => L(x)),
    });
  },
});

/* ---------- sessions ---------- */
M.extend('sessions', {
  /* sessions.upcoming (the child's next sessions, each with the id for live.join) lives in mock/live.js, shared by every app. */

  /* The squad's Ladder: each child's step (1 = top; null before their first session). Others appear by first name and avatar only
     (the child's own record has their name). */
  ladder: squadId => {
    const s = M.need('child', 'parent', 'facilitator', 'admin'), db = M.db();
    if (s.role === 'child' && db.children[s.childId]?.squadId !== squadId) throw E('forbidden');
    if (s.role === 'parent' && !Object.values(db.children).some(c => c.familyId === s.familyId && c.squadId === squadId)) throw E('forbidden');
    const kids = Object.values(db.children).filter(c => c.squadId === squadId), steps = { ...(db.ladder?.[squadId] || {}) };
    /* The newest counted live result in the squad sets the steps (the real backend writes db.ladder when a session ends). */
    const latest = kids.map(c => db.sessionResults?.[c.id]).filter(r => r && !r.practice && r.ladderCounts !== false && r.ladder?.length && r.at > (db.ladderAt?.[squadId] || 0)).sort((a, b) => b.at - a.at)[0];
    if (latest) for (const x of latest.ladder) if (kids.some(k => k.id === x.id)) steps[x.id] = x.step;
    return M.wait(kids.map(c => ({ ...M.childView(c), step: steps[c.id] ?? null })));
  },
  /* The child's Season so far: past weeks (question, Logic, Character, step), best reasons, recent attendance. */
  history: childId => {
    const s = M.need('child', 'parent'), cid = childId || s.childId; M.ownChild(cid);
    const db = M.db(), h = db.history?.[cid] || { weeks: [], best: [], attended: [] }, t = db.squads[db.children[cid].squadId];
    /* Attendance is stored newest-last; dates come from the squad's past session days. */
    const past = t ? M.slots(t, 12, Date.now() - 28 * day).filter(x => x.at < Date.now() - 36e5) : [];
    /* Each past session's id (for a catch-up round, ladder/?catchup=<id>). The room's attendance record wins over the history. */
    const attended = h.attended.slice(-past.length).map((came, i, a) => {
      const x = past[past.length - a.length + i], id = `${t.id}_${x.ymd}`, rec = db.attendance?.[id]?.[cid];
      return { id, at: x.at, came: rec ? !!rec.attended : came };
    });
    return M.wait({ weeks: h.weeks.map(w => ({ ...w, question: L(w.question) })), best: h.best.map(b => ({ ...b, text: L(b.text) })), attended });
  },
});

/* ---------- safety ---------- */
M.extend('safety', {
  /* "Tell a grown-up": a child's own report. It goes to the safeguarding team (and the squad's facilitator), never to other children.
     Phase 3: from a live session's 🚩 too: { category, text?, sessionId?, aboutId? (a squad-mate, picked by first name), key? (idempotency) }.
     Priority comes from config.flick.safety.childCategories (upset is urgent). */
  childReport: ({ category, text, sessionId, aboutId, key } = {}) => {
    const { s, c } = me(), db = M.db();
    const pr = M.CONFIG.flick?.safety?.childCategories || { unkind: 'high', private: 'high', upset: 'urgent', other: 'medium' };
    if (!pr[category]) throw E('invalid', 'Pick what happened', { field: 'category' });
    let about = null;
    if (aboutId != null && aboutId !== '') { const a = db.children[aboutId]; if (!a || a.id === c.id || !c.squadId || a.squadId !== c.squadId) throw E('invalid', null, { field: 'aboutId' }); about = a.id; }
    db.safety = db.safety || [];
    if (key) { const dup = db.safety.find(x => x.key === String(key) && x.by === s.childId); if (dup) return M.wait({ ref: dup.ref, received: true }); }
    /* A child can always tell a grown-up, but not flood the queue: config.limits.childReportsPerHour per child. */
    const perHour = M.CONFIG.limits?.childReportsPerHour ?? 10;
    if (db.safety.filter(x => x.by === s.childId && x.source === 'child' && x.at > Date.now() - 36e5).length >= perHour) throw E('rate_limited', null, { field: 'report' });
    const t = String(text || '').trim().slice(0, 400);
    const ref = M.safetyRef ? M.safetyRef(db) : `FL-S-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const priority = pr[category];
    db.safety.unshift({ id: M.id('sf'), ref, at: Date.now(), squadId: c.squadId || null, childIds: [s.childId, ...(about ? [about] : [])], aboutIds: about ? [about] : [], category,
      priority, severity: ['urgent', 'high'].includes(priority) ? 'high' : 'med', sessionId: sessionId ? String(sessionId).slice(0, 60) : null, key: key ? String(key).slice(0, 60) : undefined,
      quotes: t ? [{ childId: s.childId, text: t }] : [], actions: [], note: '', by: s.childId, source: 'child', status: 'open' });
    M.save(); M.audit('safety.childReport', { ref });
    return M.wait({ ref, received: true });
  },
});

/* =====================================================================================================================
   Phases 5–7 (children's side): question vote, reasoning check, seasons, fallacy cards, highlights, catch-up,
   the weekly detective case, recap claiming, and for teens (14–16) the certificate, portfolio and junior facilitators.
   New config keys are added here with `M.CONFIG.<key> = M.CONFIG.<key> || …` until the lead moves them into
   mock/seed.js. Keys marked SERVER-ONLY hold answers: the real config.get must not send them to browsers.
   ===================================================================================================================== */
const C = M.CONFIG;
/* Level names, in order (one level per config.xp.perLevel XP). */
C.levels = C.levels || ['Curious Cub', 'Question Asker', 'Reason Finder', 'Sharp Thinker', 'Fair Judge', 'Logic Legend'];
/* Simpler screens for the youngest: one currency (⭐ XP), no Logic / Character numbers. */
C.kidsView = C.kidsView || { simpleBands: ['8-10'] };
/* Question vote (Phase 5): closes each week on closeDay (0 = Sunday) at closeTime in the squad's time zone. */
C.questionVote = C.questionVote || {
  closeDay: 5, closeTime: '18:00', options: 3,
  /* Seed shortlists come from here; staff (portal) can replace a squad's shortlist. Keys are the English question. */
  bank: {
    '8-10': ['Should kids get to pick the family dinner once a week?', 'Is it OK to keep something you find in the park?', 'Would the world be better if animals could talk?', 'Is it fair that the youngest always goes first?'],
    '11-13': ['Should phones stay out of the bedroom at night?', 'Is it OK to copy a friend’s idea if you make it better?', 'Should kids be paid for doing chores?', 'Is it ever right to keep a secret from a best friend?'],
    '14-16': ['Should the voting age be 16?', 'Is it fair to judge someone by their old posts online?', 'Should art made with AI be allowed to win competitions?', 'Is it OK to break a rule you think is unfair?'],
  },
};
/* Reasoning check (Phase 5): the same short check in week 1 and week 12. `checks` say in which weeks each is open.
   items[].a is SERVER-ONLY. */
C.reasoningCheck = C.reasoningCheck || {
  checks: [{ week: 1, from: 1, to: 2 }, { week: 12, from: 11, to: 13 }],
  parts: [{ id: 'reason', name: 'Spotting the reason' }, { id: 'example', name: 'Spotting the example' }, { id: 'weak', name: 'Spotting a weak argument' }, { id: 'follows', name: 'Checking if it follows' }],
  items: {
    '8-10': [
      { id: 'rc_y1', part: 'reason', q: '“Our family should get a pet because looking after it teaches us to be kind.” What is the reason?', o: ['Our family should get a pet', 'Looking after it teaches us to be kind', 'There is no reason'], a: 1 },
      { id: 'rc_y2', part: 'example', q: 'Which one is a real example?', o: ['Dogs are the best', 'Last week our neighbour’s dog found a lost cat', 'I think dogs are nice'], a: 1 },
      { id: 'rc_y3', part: 'weak', q: '“Ice cream is healthy because I like it.” What’s wrong?', o: ['Liking something doesn’t make it healthy', 'Nothing, it’s a great reason', 'Ice cream is cold'], a: 0 },
      { id: 'rc_y4', part: 'follows', q: 'All the birds in the story can sing. Tweety is a bird in the story. So…', o: ['Tweety can sing', 'Tweety can’t sing', 'We can’t know'], a: 0 },
    ],
    '11-13': [
      { id: 'rc_m1', part: 'reason', q: '“Bikes should be allowed on the path, since it’s the only safe way to the park.” What is the reason?', o: ['Bikes should be allowed on the path', 'It’s the only safe way to the park', 'The park is nice'], a: 1 },
      { id: 'rc_m2', part: 'example', q: 'Which sentence backs up “Being kind spreads” with an example?', o: ['Kindness is important', 'When Sara helped a new girl, the new girl helped someone the next day', 'Everyone should be kind'], a: 1 },
      { id: 'rc_m3', part: 'weak', q: '“Millions of people watch this show, so it must be good for you.” What’s the weak spot?', o: ['Popular doesn’t mean good for you', 'Millions is too many', 'Shows are boring'], a: 0 },
      { id: 'rc_m4', part: 'follows', q: 'Some players in the club are left-handed. Mia is in the club. So…', o: ['Mia is left-handed', 'Mia is not left-handed', 'We can’t tell'], a: 2 },
    ],
    '14-16': [
      { id: 'rc_t1', part: 'reason', q: '“The town should plant more trees: shade cuts how hot the streets get in summer.” Which part is the reason?', o: ['The town should plant more trees', 'Shade cuts how hot the streets get', 'Summer is hot'], a: 1 },
      { id: 'rc_t2', part: 'example', q: 'Which best supports “Small changes can save water”?', o: ['Water matters a lot', 'One family cut their water bill by a fifth by fixing a dripping tap', 'Everyone should save water'], a: 1 },
      { id: 'rc_t3', part: 'weak', q: '“You can’t trust her view on the new park; she’s only 15.” What kind of weak argument is this?', o: ['It attacks the person, not the idea', 'It uses a made-up number', 'It’s a strong argument'], a: 0 },
      { id: 'rc_t4', part: 'follows', q: 'If it rains, the match is cancelled. The match was cancelled. So…', o: ['It rained', 'It didn’t rain', 'It may have rained, but something else could have cancelled it'], a: 2 },
    ],
  },
};
/* Weekly detective case (Phase 7). One case a week per age group, rotating through the bank. Scored on the server:
   `points` per right trust call, right link, right verdict and right strongest clue; XP = points × xpPerPoint.
   trust / points / why / answer / best / explain are SERVER-ONLY (they come back only after the child submits). */
C.detectiveCases = C.detectiveCases || {
  xpPerPoint: 2, points: { trust: 1, link: 1, verdict: 2, best: 1 },
  bank: [
    { id: 'case_cake', bands: ['8-10'], title: 'The case of the missing cake', story: 'Grandma’s lemon cake was on the kitchen table at 3 o’clock. At 4 o’clock, half of it was gone. Who ate it?',
      claims: [{ id: 'max', text: 'Max the dog' }, { id: 'sam', text: 'Little brother Sam' }, { id: 'ada', text: 'Cousin Ada' }],
      clues: [
        { id: 'k1', text: 'There are cake crumbs all over Max’s bed.', trust: 'solid', points: 'max', why: 'Crumbs are something anyone can go and see. They point to Max.' },
        { id: 'k2', text: 'Sam says Ada did it. Sam got told off yesterday and doesn’t want to be in trouble again.', trust: 'shaky', points: 'ada', why: 'Sam has a reason to blame someone else, so this clue is shaky.' },
        { id: 'k3', text: 'Ada was at the park until 4 o’clock. Her friend’s mum saw her there.', trust: 'solid', points: 'none', why: 'A grown-up saw Ada at the park, so this clue points away from her.' },
        { id: 'k4', text: 'Someone says it must be Sam, because Sam loves cake.', trust: 'shaky', points: 'sam', why: 'Lots of people love cake. Loving cake isn’t proof.' },
      ],
      answer: 'max', best: 'k1', explain: 'The crumbs are evidence anyone can check, and Ada’s story is backed up by a grown-up. The other clues are guesses.' },
    { id: 'case_garden', bands: ['8-10'], title: 'The case of the flooded garden', story: 'On Saturday morning, Mum’s vegetable garden was full of water. What made the flood?',
      claims: [{ id: 'rain', text: 'Rain in the night' }, { id: 'hose', text: 'The hose was left on' }, { id: 'pipe', text: 'A pipe burst' }],
      clues: [
        { id: 'k1', text: 'The hose tap is still turned on.', trust: 'solid', points: 'hose', why: 'You can go and look at the tap. It points to the hose.' },
        { id: 'k2', text: 'Next door’s garden is completely dry.', trust: 'solid', points: 'none', why: 'If it had rained, next door would be wet too. This clue points away from rain.' },
        { id: 'k3', text: 'A friend says it always rains on Fridays.', trust: 'shaky', points: 'rain', why: '“Always” is a big word. One friend’s guess isn’t proof.' },
        { id: 'k4', text: 'A pipe made a funny noise last month.', trust: 'shaky', points: 'pipe', why: 'A noise last month doesn’t show a pipe burst last night.' },
      ],
      answer: 'hose', best: 'k1', explain: 'The tap is still on and only your garden is wet. The other clues are old or just guesses.' },
    { id: 'case_bike', bands: ['11-13', '14-16'], title: 'The case of the vanishing bike', story: 'A bike disappeared from outside the sports club between 5 and 6 pm. What happened to it?',
      claims: [{ id: 'thief', text: 'A stranger stole it' }, { id: 'brother', text: 'The owner’s brother borrowed it' }, { id: 'staff', text: 'The club staff moved it' }],
      clues: [
        { id: 'k1', text: 'The club’s camera shows the owner’s brother riding off on it at 5:20.', trust: 'solid', points: 'brother', why: 'A recording can be checked by anyone, and it shows the brother.' },
        { id: 'k2', text: 'A post online says “loads of bikes get stolen round here”.', trust: 'shaky', points: 'thief', why: 'A general post says nothing about this bike on this evening.' },
        { id: 'k3', text: 'The staff say they never move bikes, and the club’s written rules say the same.', trust: 'solid', points: 'none', why: 'Two sources agree, and they point away from the staff.' },
        { id: 'k4', text: 'The brother says he was at home all evening.', trust: 'shaky', points: 'none', why: 'He has a reason to say that, and the camera shows something else.' },
      ],
      answer: 'brother', best: 'k1', explain: 'The camera is the strongest evidence, and the staff’s story is backed up by the rules. The online post and the brother’s own word are weak.' },
    { id: 'case_poll', bands: ['11-13', '14-16'], title: 'The case of the viral poll', story: 'A post says: “9 out of 10 teens hate the new park!” It has thousands of likes. Do most teens really dislike the park?',
      claims: [{ id: 'dislike', text: 'Yes, most teens dislike it' }, { id: 'like', text: 'No, most teens like it' }, { id: 'cant', text: 'We can’t tell yet' }],
      clues: [
        { id: 'k1', text: 'The poll asked 10 people, all from one group chat set up to complain about the park.', trust: 'solid', points: 'cant', why: 'You can check who was asked. Ten people from a complaints chat can’t speak for all teens.' },
        { id: 'k2', text: 'One teen told the local news she loves the skate area.', trust: 'shaky', points: 'like', why: 'One happy teen is just one view, like the ten in the poll.' },
        { id: 'k3', text: 'The post was shared by an account that sells tickets for a rival skate park.', trust: 'solid', points: 'cant', why: 'The account has a reason to make the park look bad, so its claim needs checking.' },
        { id: 'k4', text: 'Thousands of people liked the post, so it must be true.', trust: 'shaky', points: 'dislike', why: 'Popular isn’t the same as true.' },
      ],
      answer: 'cant', best: 'k1', explain: 'The poll is tiny and one-sided, and one happy teen isn’t proof either. A fair survey of many teens would tell us more.' },
  ],
};
/* Teens' reasoning certificate (Phase 7): every requirement must be met. checkGain = week-12 check score minus week 1. */
C.certificate = C.certificate || { bands: ['14-16'], sessions: 20, logic: 70, character: 70, checkGain: 1 };
/* Junior facilitator programme (Phase 7): who may apply, what they do, and the form's limits. */
C.juniors = C.juniors || { bands: ['14-16'], minSessions: 12, hoursPerMonth: 2, whyMax: 600, strengths: ['listening', 'explaining', 'patience', 'fairness', 'encouraging'] };

/* ---------- made-up data for Phases 5–7 ---------- */
const ymdTz = (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
/* The next time a vote closes for a squad: config closeDay at closeTime in the squad's time zone. */
const nextClose = (t, from = Date.now()) => {
  const cfg = C.questionVote, [h, mi] = String(cfg.closeTime || '18:00').split(':').map(Number);
  for (let k = 0; k < 8; k++) {
    const [y, mo, d] = ymdTz(from + k * day, t.tz).split('-').map(Number);
    if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() !== cfg.closeDay) continue;
    const at = zoned(y, mo, d, h, mi, t.tz); if (at > from) return at;
  }
  return from + 7 * day;
};
const squadWeek = (db, squadId) => Math.max(1, ...Object.values(db.children).filter(c => c.squadId === squadId).map(c => c.week || 1));
M.seed('student-p567', db => {
  /* A shortlist for next week's question in every squad (staff replace it in the portal). */
  db.questionShortlist = db.questionShortlist || {};
  db.questionVotes = db.questionVotes || {};
  db.squadQuestion = db.squadQuestion || {};
  for (const t of Object.values(db.squads)) {
    if (db.questionShortlist[t.id]) continue;
    const bank = C.questionVote.bank[t.ageBand] || C.questionVote.bank['8-10'];
    db.questionShortlist[t.id] = { week: squadWeek(db, t.id) + 1, options: bank.slice(0, C.questionVote.options), closesAt: nextClose(t), closed: false };
  }
  db.questionVotes.orion = db.questionVotes.orion || { c_m1: C.questionVote.bank['8-10'][0], c_m2: C.questionVote.bank['8-10'][1], c_m3: C.questionVote.bank['8-10'][0] };
  /* Maya took the week-1 reasoning check (scores are the server's). */
  db.reasoningChecks = db.reasoningChecks || {};
  db.reasoningChecks.c_maya = db.reasoningChecks.c_maya || [{ week: 1, score: 2, outOf: 4, parts: { reason: { got: 1, of: 1 }, example: { got: 0, of: 1 }, weak: { got: 1, of: 1 }, follows: { got: 0, of: 1 } }, at: now - 45 * day }];
  /* A demo teen (Zara, 15, squad Atlas, from another family) for the certificate, portfolio and junior programme. */
  db.history = db.history || {};
  db.history.c_m19 = db.history.c_m19 || {
    weeks: [['Is it ever okay to break a promise?', 55, 58, 6], ['Should kids be allowed to vote?', 58, 61, 4], ['Is a white lie ever kind?', 61, 63, 4]].map(([question, logic, character, step], i) => ({ week: i + 1, question, logic, character, step })),
    best: [
      { text: 'A promise matters because people plan around it, but keeping one that hurts someone breaks a bigger promise.', week: 1, votes: 5 },
      { text: 'If 16-year-olds can work and pay tax, they should have a say in how that money is spent.', week: 2, votes: 4 },
    ],
    attended: [true, true, true], attendedTotal: 22,
  };
  db.reasoningChecks.c_m19 = db.reasoningChecks.c_m19 || [{ week: 1, score: 2, outOf: 4, parts: { reason: { got: 1, of: 1 }, example: { got: 1, of: 1 }, weak: { got: 0, of: 1 }, follows: { got: 0, of: 1 } }, at: now - 50 * day }];
  /* Formal debate turns (Phase 7 engine mode, written by the live room): the child's own words only. */
  db.debateTurns = db.debateTurns || {};
  db.debateTurns.c_m19 = db.debateTurns.c_m19 || [
    { sessionId: 'atlas_demo-past', at: now - 10 * day, kind: 'opening', question: 'Should the voting age be 16?', text: 'Sixteen-year-olds already make big choices, like what to study and where to work. A vote is one more choice they are ready for.' },
    { sessionId: 'atlas_demo-past', at: now - 10 * day, kind: 'rebuttal', question: 'Should the voting age be 16?', text: 'The other side says teens copy their parents. Many adults copy their friends too, and we don’t take their vote away.' },
  ];
  db.caseResults = db.caseResults || {};
  db.certificates = db.certificates || {};
  db.juniorApplications = db.juniorApplications || [];
});

/* ---------- helpers ---------- */
const band = c => c.ageBand || M.band(c.age);
const familyTz = (db, c) => { const f = db.families[c.familyId], u = f?.guardians?.map(g => db.users[g]).find(Boolean); return u?.tz || db.squads[c.squadId]?.tz || 'UTC'; };
const mySquad = () => { const { s, c } = me(), t = c.squadId && M.db().squads[c.squadId]; return { s, c, t }; };
const keyStr = k => (k == null || k === '' ? null : String(k).slice(0, 80));
const ref = p => `FL-${p}-${String(Math.floor(1000 + Math.random() * 9000))}`;
const attendedCount = (db, cid) => {
  const h = db.history?.[cid] || {}, fromHist = h.attendedTotal ?? (h.attended || []).filter(Boolean).length;
  const fromRoom = Object.values(db.attendance || {}).filter(a => a?.[cid]?.attended).length;
  return fromHist + fromRoom;
};

/* ---------- question vote (Phase 5) ---------- */
/* Closes a squad's vote: counts the votes, the most votes wins (a tie goes to the earlier option, no votes to the
   first), and writes the winner to db.squadQuestion for the live room. The real backend runs this on a schedule. */
const closeVote = (db, squadId) => {
  const sl = db.questionShortlist?.[squadId]; if (!sl || sl.closed) return sl;
  const votes = Object.values(db.questionVotes?.[squadId] || {});
  const counts = sl.options.map(k => votes.filter(v => v === k).length), best = Math.max(0, ...counts);
  const key = sl.options[Math.max(0, counts.indexOf(best))];
  sl.closed = true; sl.winner = key; sl.closedAt = Date.now();
  db.squadQuestion = db.squadQuestion || {}; db.squadQuestion[squadId] = { key, text: key, week: sl.week, at: Date.now() };
  M.save(); return sl;
};
const voteState = (db, squadId) => { const sl = db.questionShortlist?.[squadId]; if (sl && !sl.closed && Date.now() >= sl.closesAt) closeVote(db, squadId); return db.questionShortlist?.[squadId] || null; };
/* Phase B5: the server's job closes every vote that is due, so the live room has its question even if nobody opened an app. */
M.runVoteJobs = (now = Date.now()) => { const db = M.db(); let n = 0; for (const [id, sl] of Object.entries(db.questionShortlist || {})) if (!sl.closed && now >= sl.closesAt) { closeVote(db, id); n++; } return n; };
/* Prototype only (not API): close a squad's vote now. */
M.closeVote = squadId => { const db = M.db(), sl = db.questionShortlist?.[squadId]; if (sl) { sl.closesAt = Date.now(); closeVote(db, squadId); } };
M.extend('questions', {
  /* This week's shortlist for the child's own squad, with the child's own vote. Never who else voted what. */
  shortlist: squadId => {
    const { s, c, t } = mySquad(); if (!t || squadId !== t.id) throw E('forbidden');
    const db = M.db(), sl = voteState(db, t.id);
    if (!sl) return M.wait(null);
    return M.wait({ squadId: t.id, week: sl.week, closesAt: sl.closesAt, closed: !!sl.closed, tz: familyTz(db, c),
      options: sl.options.map(k => ({ key: k, text: L(k) })), myVote: db.questionVotes?.[t.id]?.[s.childId] || null, winner: sl.closed ? { key: sl.winner, text: L(sl.winner) } : null });
  },
  /* One vote per child; voting again changes it, until the vote closes. */
  vote: key => {
    const { s, t } = mySquad(); if (!t) throw E('forbidden');
    const db = M.db(), sl = voteState(db, t.id);
    if (!sl) throw E('not_found');
    if (sl.closed) throw E('invalid', 'Voting has closed', { field: 'closed' });
    if (!sl.options.includes(key)) throw E('invalid', 'Not on the shortlist', { field: 'key' });
    const v = db.questionVotes[t.id] = db.questionVotes[t.id] || {}, changed = !!v[s.childId] && v[s.childId] !== key;
    v[s.childId] = key; M.save();
    return M.wait({ myVote: key, changed });
  },
  /* Counts only. Before the vote closes: how many have voted. After: votes per option and the winner. */
  result: squadId => {
    const { t } = mySquad(); if (!t || squadId !== t.id) throw E('forbidden');
    const db = M.db(), sl = voteState(db, t.id); if (!sl) return M.wait(null);
    const votes = Object.values(db.questionVotes?.[t.id] || {}).filter(v => sl.options.includes(v));
    if (!sl.closed) return M.wait({ closed: false, total: votes.length, closesAt: sl.closesAt });
    return M.wait({ closed: true, total: votes.length, options: sl.options.map(k => ({ key: k, text: L(k), votes: votes.filter(v => v === k).length })), winner: { key: sl.winner, text: L(sl.winner) } });
  },
});

/* ---------- reasoning check (Phase 5) ---------- */
const checkItems = c => C.reasoningCheck.items[band(c)] || C.reasoningCheck.items['8-10'];
const partName = id => C.reasoningCheck.parts.find(p => p.id === id)?.name || id;
const dueCheck = (db, c) => {
  const done = (db.reasoningChecks?.[c.id] || []).map(r => r.week), forced = db.checkOpen?.[c.id];
  if (forced && !done.includes(forced)) return forced;
  const w = c.week || 1, ch = C.reasoningCheck.checks.find(x => w >= x.from && w <= x.to && !done.includes(x.week));
  return ch ? ch.week : null;
};
const checkOut = r => ({ week: r.week, score: r.score, outOf: r.outOf, at: r.at, parts: Object.entries(r.parts).map(([id, p]) => ({ id, name: L(partName(id)), got: p.got, of: p.of })) });
const compareChecks = list => {
  const a = list.find(r => r.week === C.reasoningCheck.checks[0].week), b = list.find(r => r.week === C.reasoningCheck.checks.at(-1).week);
  if (!a || !b) return null;
  return { from: { week: a.week, score: a.score, outOf: a.outOf }, to: { week: b.week, score: b.score, outOf: b.outOf }, change: b.score - a.score,
    parts: Object.keys(b.parts).map(id => ({ id, name: L(partName(id)), from: a.parts[id]?.got ?? 0, to: b.parts[id].got, of: b.parts[id].of })) };
};
/* Prototype only (not API): open a check now for a child (e.g. week 12). */
M.openCheck = (childId, week) => { const db = M.db(); db.checkOpen = { ...(db.checkOpen || {}), [childId]: week }; M.save(); };
M.extend('reasoning', {
  /* Is a check due for the signed-in child? If so, its items (no answers). And which checks are done. */
  status: () => {
    const { c } = me(), db = M.db(), due = dueCheck(db, c);
    return M.wait({ due: due ? { week: due, items: checkItems(c).map(i => ({ id: i.id, q: L(i.q), options: i.o.map(x => L(x)) })) } : null,
      done: (db.reasoningChecks?.[c.id] || []).map(r => ({ week: r.week, at: r.at })) });
  },
  /* Scores the answers on the server. One check per week: a second submit returns the first result. */
  submit: ({ week, answers } = {}) => {
    const { c } = me(), db = M.db(), list = db.reasoningChecks[c.id] = db.reasoningChecks[c.id] || [];
    const old = list.find(r => r.week === +week);
    if (old) return M.wait({ ...checkOut(old), again: true, compare: compareChecks(list) });
    if (dueCheck(db, c) !== +week) throw E('invalid', 'This check isn’t open', { field: 'week' });
    const items = checkItems(c), a = answers || {};
    if (items.some(i => !Number.isInteger(+a[i.id]) || +a[i.id] < 0 || +a[i.id] >= i.o.length)) throw E('invalid', 'Answer every question', { field: 'answers' });
    const parts = {};
    for (const i of items) { const p = parts[i.part] = parts[i.part] || { got: 0, of: 0 }; p.of++; if (+a[i.id] === i.a) p.got++; }
    const rec = { week: +week, score: Object.values(parts).reduce((n, p) => n + p.got, 0), outOf: items.length, parts, at: Date.now() };
    list.push(rec); if (db.checkOpen?.[c.id] === +week) delete db.checkOpen[c.id];
    M.save(); M.audit('reasoning.submit', { childId: c.id, week: rec.week });
    return M.wait({ ...checkOut(rec), compare: compareChecks(list) });
  },
  /* A child's checks and the week-1 vs week-12 comparison: the child themself or their parent (parent report, H4). */
  results: childId => {
    const s = M.need('child', 'parent'), cid = childId || s.childId; M.ownChild(cid);
    const list = M.db().reasoningChecks?.[cid] || [];
    return M.wait({ checks: list.map(checkOut), compare: compareChecks(list) });
  },
});

/* ---------- seasons (Phase 6): read-only view of H1's data ---------- */
const ms = v => (typeof v === 'number' ? v : Date.parse(v));
const pointsList = x => Array.isArray(x) ? x.map(e => ({ id: e.id ?? e.squadId ?? e.name, points: +e.points || 0 })) : Object.entries(x || {}).map(([id, v]) => ({ id, points: typeof v === 'number' ? v : +(v?.points) || 0 }));
const rankIn = (list, id) => { const sorted = [...list].sort((a, b) => b.points - a.points), i = sorted.findIndex(e => e.id === id); return i < 0 ? null : { rank: i + 1, of: sorted.length, points: sorted[i].points }; };
M.extend('seasons', {
  /* The current (or next) season as the child sees it: week x of y, the finale date, and their squad's standing. */
  mine: childId => {
    const s = M.need('child', 'parent'), cid = childId || s.childId; M.ownChild(cid);
    const db = M.db(), c = db.children[cid], list = (F.config || C).seasons || C.seasons || [];
    const t = Date.now(), cur = list.find(x => ms(x.from) <= t && t <= ms(x.to) + day) || list.filter(x => ms(x.from) > t).sort((a, b) => ms(a.from) - ms(b.from))[0];
    if (!cur) return M.wait(null);
    const weeks = cur.weeks || C.season?.weeks || 12, started = ms(cur.from) <= t;
    const st = db.seasonStandings?.[cur.id] || {}, squads = pointsList(st.squads);
    const mine = c.squadId ? rankIn(squads, c.squadId) : null;
    const squad = c.squadId && db.squads[c.squadId];
    /* The squad's city and country: on the squad, or from config.places by the squad's time zone. */
    const where = { ...((F.config || C).places?.[squad?.tz] || {}), ...(squad?.city ? { city: squad.city } : {}), ...(squad?.country ? { country: squad.country } : {}) };
    const places = [['city', 'cities'], ['country', 'countries']].map(([k, many]) => where[k] && st[many] ? { kind: k, name: where[k], ...rankIn(pointsList(st[many]), where[k]) } : null).filter(x => x && x.rank);
    const fin = cur.finale?.date ? (cur.finale.time ? (([y, mo, d], [h, mi]) => zoned(y, mo, d, h, mi, cur.finale.tz || squad?.tz || 'UTC'))(cur.finale.date.split('-').map(Number), cur.finale.time.split(':').map(Number)) : ms(cur.finale.date)) : null;
    return M.wait({ id: cur.id, name: L(cur.name || ''), started, from: ms(cur.from), to: ms(cur.to), weeks, week: started ? Math.min(weeks, 1 + Math.floor((t - ms(cur.from)) / (7 * day))) : 0,
      finale: fin ? { at: fin, timed: !!cur.finale.time } : null, tz: familyTz(db, c),
      squad: mine ? { id: c.squadId, name: squad?.name || '', ...mine } : null,
      top: [...squads].sort((a, b) => b.points - a.points).slice(0, 3).map((e, i) => ({ rank: i + 1, name: db.squads[e.id]?.name || '', points: e.points, mine: e.id === c.squadId })), places });
  },
});

/* ---------- fallacy cards (Phase 6) ---------- */
M.extend('fallacies', {
  /* Every card in config.fallacies. Collected ones in full; locked ones only as a hint (no name or example). */
  collection: () => {
    const { c } = me(), db = M.db(), all = (F.config || C).fallacies || C.fallacies || [], mine = db.fallacyCards?.[c.id] || [];
    return M.wait(all.map(f => {
      const got = mine.filter(x => x.id === f.id);
      /* A locked card shows only its picture as a silhouette and a hint in kid words: the config hint, else the card's own
         plain example ("Everyone thinks so, so it must be true."), never the grown-up name alone. */
      if (!got.length) { const h = f.hint || f.example || f.name; return { id: f.id, have: false, em: f.em || null, hint: h ? L(h) : null }; }
      return { id: f.id, have: true, em: f.em || null, kidName: L(f.kidName || f.name), name: L(f.name || ''), example: f.example ? L(f.example) : '', count: got.length, at: Math.min(...got.map(x => x.at || 0)) };
    }));
  },
});

/* ---------- highlights and catch-up (Phase 6) ---------- */
M.extend('highlights', {
  /* "Best reasons this week": the squad's highlights from sessions in the last 7 days, newest first, first names only.
     The child themself or their parent. */
  recent: childId => {
    const s = M.need('child', 'parent'), cid = childId || s.childId; M.ownChild(cid);
    const db = M.db(), c = db.children[cid]; if (!c.squadId) return M.wait([]);
    const out = [];
    for (const [sessionId, list] of Object.entries(db.highlights || {})) {
      if (!sessionId.startsWith(`${c.squadId}_`) || !Array.isArray(list)) continue;
      const ymd = sessionId.slice(c.squadId.length + 1), at = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? Date.parse(`${ymd}T12:00:00Z`) : null;
      if (at && at < Date.now() - 7 * day) continue;
      out.push({ sessionId, at, items: list.slice(0, 5).map(h => ({ firstName: M.publicName(h.childId ? db.children[h.childId]?.firstName : h.firstName) || null, mine: !!h.childId && h.childId === cid, text: String(h.text || '').slice(0, 300), rubric: h.rubric || null })) });
    }
    return M.wait(out.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 2));
  },
});
M.extend('sessions', {
  /* Sessions the child missed that can still be played as a catch-up round (ladder/?catchup=<id>), newest first.
     Within config.catchup.days (14 if not set). `done` when H1's room recorded the catch-up in db.catchups. */
  missed: () => {
    const { c } = me(), db = M.db(), t = c.squadId && db.squads[c.squadId]; if (!t) return M.wait([]);
    const h = db.history?.[c.id] || { attended: [] }, days = (F.config || C).catchup?.days ?? 14;
    const past = M.slots(t, 12, Date.now() - days * day).filter(x => x.at < Date.now() - 36e5 && !x.holiday);
    const hist = h.attended.slice(-past.length), off = past.length - hist.length;
    return M.wait(past.map((x, i) => {
      const id = `${t.id}_${x.ymd}`, rec = db.attendance?.[id]?.[c.id], came = rec ? !!rec.attended : i >= off ? hist[i - off] : true;
      return came ? null : { id, at: x.at, done: !!db.catchups?.[c.id]?.[id] };
    }).filter(Boolean).reverse());
  },
  /* Claims the last result once and awards its XP on the server (config.xp.recapBase + earned × recapPerZap).
     Safe to call twice: the second call awards nothing. Practice results give no XP. */
  claimRecap: childId => {
    const s = M.need('child'), cid = childId || s.childId; if (cid !== s.childId) throw E('forbidden');
    const db = M.db(), r = db.sessionResults?.[cid], c = db.children[cid];
    if (!r) return M.wait(null);
    /* claimed is set once, here, so a second call awards nothing */
    const done = !!r.claimed || r.xpAwarded != null;
    let xp = 0;
    if (!done) { xp = r.practice ? 0 : C.xp.recapBase + (r.earned || 0) * C.xp.recapPerZap; c.xp = (c.xp || 0) + xp; r.xpAwarded = xp; }
    r.claimed = true; M.save();
    return M.wait({ claimed: true, xp: done ? (r.xpAwarded || 0) : xp, again: !!done, xpTotal: c.xp });
  },
});

/* ---------- weekly detective case (Phase 7) ---------- */
const weekNo = (t = Date.now()) => Math.floor((t - Date.UTC(2026, 0, 5)) / (7 * day)); /* weeks since Monday 5 Jan 2026 */
const caseFor = c => { const list = C.detectiveCases.bank.filter(k => k.bands.includes(band(c))); if (!list.length) return null; const w = weekNo(); return { k: list[((w % list.length) + list.length) % list.length], w }; };
const caseOut = (k, w) => ({ id: k.id, week: w, title: L(k.title), story: L(k.story), claims: k.claims.map(x => ({ id: x.id, text: L(x.text) })), clues: k.clues.map(x => ({ id: x.id, text: L(x.text) })) });
const caseResult = (k, r) => ({ ...r, verdict: { right: r.verdictRight, answer: k.answer, text: L(k.claims.find(x => x.id === k.answer).text) }, explain: L(k.explain),
  clues: k.clues.map(x => ({ id: x.id, trust: x.trust, points: x.points, why: L(x.why), rightTrust: r.marks[x.id].trust, rightLink: r.marks[x.id].link })), best: { right: r.bestRight, id: k.best } });
M.extend('cases', {
  /* This week's case for the child's age group, without answers. done = the child's result if they already solved it. */
  current: () => {
    const { c } = me(), x = caseFor(c); if (!x) return M.wait(null);
    const r = M.db().caseResults?.[c.id]?.[`${x.k.id}@${x.w}`];
    return M.wait({ ...caseOut(x.k, x.w), done: r ? caseResult(x.k, r) : null });
  },
  /* Scores the child's thinking on the server: for each clue, trust (solid/shaky) and what it points to (a claim id or
     'none'); then the verdict and the strongest clue. One go per case per week (a repeat returns the first result). */
  submit: ({ caseId, trust = {}, links = {}, verdict, best } = {}) => {
    const { c } = me(), db = M.db(), x = caseFor(c);
    if (!x || x.k.id !== caseId) throw E('invalid', 'This case is closed', { field: 'caseId' });
    const k = x.k, key = `${k.id}@${x.w}`, mine = db.caseResults[c.id] = db.caseResults[c.id] || {};
    if (mine[key]) return M.wait({ ...caseResult(k, mine[key]), again: true });
    const claimIds = k.claims.map(y => y.id);
    for (const cl of k.clues) {
      if (!['solid', 'shaky'].includes(trust[cl.id])) throw E('invalid', 'Weigh every clue', { field: 'trust' });
      if (![...claimIds, 'none'].includes(links[cl.id])) throw E('invalid', 'Link every clue', { field: 'links' });
    }
    if (!claimIds.includes(verdict)) throw E('invalid', 'Pick your answer', { field: 'verdict' });
    if (!k.clues.some(cl => cl.id === best)) throw E('invalid', 'Pick the strongest clue', { field: 'best' });
    const pts = C.detectiveCases.points, marks = {};
    let points = 0, max = 0;
    for (const cl of k.clues) {
      marks[cl.id] = { trust: trust[cl.id] === cl.trust, link: links[cl.id] === cl.points };
      points += (marks[cl.id].trust ? pts.trust : 0) + (marks[cl.id].link ? pts.link : 0); max += pts.trust + pts.link;
    }
    const verdictRight = verdict === k.answer, bestRight = best === k.best;
    points += (verdictRight ? pts.verdict : 0) + (bestRight ? pts.best : 0); max += pts.verdict + pts.best;
    const xp = points * C.detectiveCases.xpPerPoint;
    c.xp = (c.xp || 0) + xp;
    mine[key] = { points, max, xp, marks, verdictRight, bestRight, at: Date.now() };
    M.save();
    return M.wait({ ...caseResult(k, mine[key]), xpTotal: c.xp });
  },
});

/* ---------- teens: certificate and portfolio (Phase 7) ---------- */
const teen = () => { const r = me(); if (!C.certificate.bands.includes(band(r.c))) throw E('forbidden'); return r; };
const certReqs = (db, c) => {
  const cfg = C.certificate, cmp = compareChecks(db.reasoningChecks?.[c.id] || []);
  return [
    { id: 'sessions', need: cfg.sessions, have: attendedCount(db, c.id) },
    { id: 'logic', need: cfg.logic, have: c.logic ?? 0 },
    { id: 'character', need: cfg.character, have: c.character ?? 0 },
    { id: 'check', need: cfg.checkGain, have: cmp ? cmp.change : null },
  ].map(r => ({ ...r, met: r.have != null && r.have >= r.need }));
};
M.extend('teens', {
  /* The reasoning certificate: each requirement with progress. When all are met the server records it once. */
  certificate: () => {
    const { c } = teen(), db = M.db(), reqs = certReqs(db, c);
    if (reqs.every(r => r.met) && !db.certificates[c.id]) { db.certificates[c.id] = { ref: ref('C'), at: Date.now() }; M.save(); M.audit('teens.certificate', { childId: c.id }); }
    const got = db.certificates[c.id] || null;
    return M.wait({ requirements: reqs, earned: !!got, ref: got?.ref || null, at: got?.at || null, firstName: c.firstName });
  },
  /* The portfolio: the teen's own best reasons and debate turns (their own words only, never anyone else's). */
  portfolio: () => {
    const { c } = teen(), db = M.db(), h = db.history?.[c.id] || { best: [] };
    return M.wait({ firstName: c.firstName, squad: db.squads[c.squadId]?.name || '', best: (h.best || []).map(b => ({ week: b.week, text: b.text, votes: b.votes })).sort((a, b) => b.votes - a.votes),
      turns: (db.debateTurns?.[c.id] || []).map(x => ({ at: x.at, kind: x.kind, question: L(x.question || ''), text: x.text })),
      check: compareChecks(db.reasoningChecks?.[c.id] || []), certificate: db.certificates?.[c.id] || null });
  },
});

/* ---------- junior facilitators (Phase 7) ---------- */
const appOut = a => ({ id: a.id, ref: a.ref, childId: a.childId, at: a.at, why: a.why, strengths: a.strengths, status: a.status, parentApproval: a.parentApproval });
M.extend('juniors', {
  /* A teen applies. Needs the age band and enough sessions. Status starts at 'pending_parent': a parent must say yes in
     the parent app (juniors.parentDecide), then staff decide in the portal. One open application per child. */
  apply: ({ why, strengths = [], agree, key } = {}) => {
    const { c } = me(), db = M.db(), cfg = C.juniors;
    if (!cfg.bands.includes(band(c))) throw E('forbidden');
    const open = db.juniorApplications.find(a => a.childId === c.id && !['declined', 'withdrawn'].includes(a.status));
    if (open) return M.wait({ ...appOut(open), again: true });
    if (attendedCount(db, c.id) < cfg.minSessions) throw E('invalid', 'Not enough sessions yet', { field: 'sessions' });
    const w = String(why || '').trim().slice(0, cfg.whyMax);
    if (w.split(/\s+/).filter(Boolean).length < 5) throw E('invalid', 'Tell us a bit more', { field: 'why' });
    const st = [...new Set((Array.isArray(strengths) ? strengths : []).filter(x => cfg.strengths.includes(x)))];
    if (!st.length) throw E('invalid', 'Pick at least one', { field: 'strengths' });
    if (agree !== true) throw E('invalid', 'Please agree to the promises', { field: 'agree' });
    const a = { id: M.id('ja'), ref: ref('J'), key: keyStr(key), childId: c.id, familyId: c.familyId, squadId: c.squadId, at: Date.now(), why: w, strengths: st,
      status: 'pending_parent', parentApproval: { status: 'pending', at: null, by: null }, staff: { status: 'pending', at: null, by: null, note: '' } };
    db.juniorApplications.unshift(a); M.save(); M.audit('juniors.apply', { ref: a.ref });
    return M.wait(appOut(a));
  },
  /* The child's own applications, or a parent's family's. */
  list: () => {
    const s = M.need('child', 'parent'), db = M.db();
    const mine = db.juniorApplications.filter(a => (s.role === 'child' ? a.childId === s.childId : a.familyId === s.familyId));
    return M.wait(mine.map(appOut));
  },
  /* Parent app (H4): a parent of the child says yes or no. Yes moves it to 'pending_staff' for the portal (H6). */
  parentDecide: (applicationId, approve) => {
    const s = M.need('parent'), db = M.db(), a = db.juniorApplications.find(x => x.id === applicationId);
    if (!a) throw E('not_found'); if (a.familyId !== s.familyId) throw E('forbidden');
    if (a.status !== 'pending_parent') return M.wait({ ...appOut(a), again: true });
    a.parentApproval = { status: approve ? 'approved' : 'declined', at: Date.now(), by: s.userId };
    a.status = approve ? 'pending_staff' : 'declined'; M.save(); M.audit('juniors.parentDecide', { ref: a.ref, approve: !!approve });
    return M.wait(appOut(a));
  },
});
})();
