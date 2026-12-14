/* Made-up records for the admin portal (mock backend only). Every person, school, number and message here is invented.
   Builds on the core records in mock/seed.js (users, families, children, squads, schools) and adds what the portal
   needs: guardians for the other families, a few families waiting for a squad, progress history, safety items,
   facilitator profiles and applications, school classes, questions, support threads, referrals, sign-ins.
   Shared arrays (db.safety, db.threads, db.reports, db.dataRequests, db.outbox, db.audit) are pushed into, never replaced. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const M = F.mock = F.mock || { seeds: [] };
const day = 864e5, hour = 36e5;

M.seed('portal', db => {
  const now = Date.now();
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const arr = k => (db[k] = db[k] || []);

  /* ---------- guardians for the other families (core gives them none) ---------- */
  const G = [
    ['Lakshmi', 'Iyer', 'Asia/Dubai'], ['Yumi', 'Tanaka', 'Asia/Dubai'], ['Claire', 'Martin', 'Asia/Dubai'], ['Ngozi', 'Nwosu', 'Asia/Dubai'], ['Farah', 'Rahman', 'Asia/Dubai'],
    ['Marta', 'Duarte', 'Asia/Dubai'], ['Bilal', 'Aziz', 'Asia/Dubai'], ['Irina', 'Petrov', 'Asia/Dubai'], ['Hina', 'Malik', 'Asia/Dubai'],
    ['Giulia', 'Rossi', 'Asia/Dubai'], ['Erik', 'Berg', 'Asia/Dubai'],
    ['Deepa', 'Nair', 'Asia/Dubai'], ['Miriam', 'Weiss', 'Asia/Dubai'], ['Chidi', 'Okeke', 'Asia/Dubai'], ['Ken', 'Mori', 'Asia/Dubai'],
    ['Sophie', 'Laurent', 'Europe/Paris'], ['Julien', 'Moreau', 'Europe/Paris'], ['Amélie', 'Girard', 'Europe/Paris'],
    ['Layla', 'Farouk', 'Asia/Dubai'], ['Emre', 'Demir', 'Asia/Dubai'], ['Paula', 'Silva', 'Asia/Dubai'], ['Siobhan', 'Byrne', 'Asia/Dubai'], ['Petr', 'Novak', 'Asia/Dubai'],
  ];
  G.forEach(([firstName, lastName, tz], i) => {
    const fam = db.families[`fam_m${i + 1}`]; if (!fam) return;
    const uid = `u_g${i + 1}`;
    db.users[uid] = { id: uid, role: 'parent', firstName, lastName, email: `${firstName.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}.${lastName.toLowerCase()}@mail.example`, familyId: fam.id, language: tz === 'Europe/Paris' ? 'fr' : 'en', tz, twoFactor: false, notify: { reports: true, reminders: true, safety: true, news: false } };
    if (!fam.guardians.includes(uid)) fam.guardians.push(uid);
    fam.since = now - (20 + Math.floor(rnd() * 150)) * day;
    fam.nextPay = now + (1 + Math.floor(rnd() * 27)) * day;
    fam.hasMethod = true;
  });
  /* One paused plan, one older consent version, one found through a partner code. */
  Object.assign(db.families.fam_m11 || {}, { status: 'paused', pausedUntil: now + 24 * day });
  Object.assign(db.families.fam_m8 || {}, { consent: { version: '2.0', at: now - 120 * day, by: 'u_g8', method: 'email_link' } });
  Object.assign(db.families.fam_m4 || {}, { referral: 'BRIGHTMINDS10' });
  Object.assign(db.families.fam_m17 || {}, { referral: 'CHESSCLUB' });

  /* ---------- families waiting for a squad (new sign-ups and free trials) ---------- */
  const kid = (id, familyId, firstName, age, language, colour, extra = {}) => ({ id, familyId, firstName, age, ageBand: M.band(age), language, colour, world: 'creatures', costume: 'creatures', xp: 0, streak: 0, logic: null, character: null, week: 1, practiced: 0, squadId: null, likes: [], promised: [], look: age >= 12 ? 'cool' : 'bright', sound: true, ...extra });
  const NEW = [
    ['fam_p1', 'u_p1', 'Rania', 'Haddad', 'Asia/Dubai', 'en', 'trial', 2, [['c_p1', 'Yara', 9, '#ffc93c']]],
    ['fam_p2', 'u_p2', 'Kenji', 'Yamada', 'Asia/Tokyo', 'en', 'trial', 4, [['c_p2', 'Hana', 12, '#7fb2ff']]],
    ['fam_p3', 'u_p3', 'Beatriz', 'Costa', 'America/Sao_Paulo', 'en', 'active', 6, [['c_p3', 'Rafael', 10, '#8edb4f']]],
    ['fam_p4', 'u_p4', 'Huda', 'Saleh', 'Asia/Dubai', 'ar', 'trial', 1, [['c_p4', 'Kareem', 13, '#c79bff']]],
    ['fam_p5', 'u_p5', 'Grace', 'Okoro', 'America/New_York', 'en', 'trial', 3, [['c_p5', 'Olivia', 9, '#ff9f6b'], ['c_p6', 'Ben', 11, '#7fb2ff']]],
  ];
  for (const [fid, uid, firstName, lastName, tz, language, status, ago, kids] of NEW) {
    db.users[uid] = { id: uid, role: 'parent', firstName, lastName, email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@mail.example`, familyId: fid, language, tz, twoFactor: false, notify: { reports: true, reminders: true, safety: true, news: false } };
    const since = now - ago * day;
    db.families[fid] = { id: fid, guardians: [uid], plan: kids[0][2] >= 12 ? 'playground' : 'squadlive', status, currency: 'USD', since, trialEnds: status === 'trial' ? since + M.CONFIG.trial.days * day : null, nextPay: status === 'active' ? now + 20 * day : null, code: null, consent: fid === 'fam_p5' ? null : { version: M.CONFIG.policy.version, at: since, by: uid, method: 'checkbox+email_link' }, hasMethod: status === 'active' };
    for (const [cid, name, age, colour] of kids) db.children[cid] = kid(cid, fid, name, age, language, colour);
  }

  /* ---------- progress per child: last 8 sessions, attendance, badges, a facilitator note ---------- */
  const notes = ['Great at spotting flaws; next step is listening before answering.', 'Shy in week 1, now volunteers first most sessions.', 'Strong reasons, sometimes talks over others. Working on turn-taking.', 'Gives an example for almost every claim.'];
  const inactive = { c_m3: 18, c_m16: 21 };
  db.progress = db.progress || {};
  Object.values(db.children).forEach((c, i) => {
    if (!c.squadId || c.logic == null) return;
    const last = now - (inactive[c.id] ?? (1 + Math.floor(rnd() * 3))) * day;
    const gainL = 2 + rnd() * 4, gainF = 2 + rnd() * 4, ch = c.character;
    const history = Array.from({ length: 8 }, (_, k) => ({
      at: last - (7 - k) * 3.5 * day,
      logic: Math.max(20, Math.round(c.logic - gainL * (7 - k) + (rnd() - .5) * 4)),
      character: Math.max(20, Math.round(ch - gainF * (7 - k) + (rnd() - .5) * 4)),
      evidence: Math.round(Math.min(5, .6 + k * .45 + (rnd() - .5)) * 10) / 10,
    }));
    history[7].logic = c.logic; history[7].character = ch;
    const booked = 16;
    db.progress[c.id] = { history, lastAt: last, booked, attended: inactive[c.id] ? 10 : 12 + Math.floor(rnd() * 5), badges: 2 + Math.floor(rnd() * 6), note: { by: db.squads[c.squadId]?.facilitatorId || null, at: now - 7 * day, text: notes[i % notes.length] } };
  });

  /* Weekly parent reports (shape shared with the parent app). Not for the Chen family: the parent app seeds theirs. */
  const reports = arr('reports');
  Object.values(db.children).forEach(c => { const p = db.progress[c.id]; if (!p || c.familyId === 'fam_chen' || now - p.lastAt > 7 * day) return; reports.push({ id: `rep_${c.id}_w${c.week}`, childId: c.id, week: c.week, date: now - 2 * day, opened: rnd() > .3 }); });

  /* ---------- schools: more made-up schools, classes and pupils ---------- */
  Object.assign(db.schools.sch_harbour, { status: 'pilot', seats: 60, contactName: 'Nadia Karim', contactEmail: 'clubs@harbourview.example', until: now + 10 * day });
  Object.assign(db.schools, {
    sch_green: { id: 'sch_green', name: 'Greenfield International School (made up)', city: 'Singapore', status: 'active', seats: 120, contactName: 'Dewi Anggraini', contactEmail: 'dewi@greenfield.example', until: now + 220 * day },
    sch_lake: { id: 'sch_lake', name: 'Lakeside Academy (made up)', city: 'Abu Dhabi', status: 'setup', seats: 30, contactName: 'Grace Lim', contactEmail: 'grace.lim@lakeside.example', until: null },
  });
  db.schoolClasses = [
    { id: 'cl_h5', schoolId: 'sch_harbour', name: 'Year 5 Oak', teacher: 'Emma Hughes', day: 3, time: '13:30', size: 26 },
    { id: 'cl_h6', schoolId: 'sch_harbour', name: 'Year 6 Ash', teacher: 'Liam Carter', day: 5, time: '13:30', size: 22 },
    { id: 'cl_g5a', schoolId: 'sch_green', name: 'Grade 5A', teacher: 'Putri Lestari', day: 2, time: '10:00', size: 24, logic: 66, character: 72 },
    { id: 'cl_g5b', schoolId: 'sch_green', name: 'Grade 5B', teacher: 'Andi Wijaya', day: 2, time: '11:00', size: 25, logic: 63, character: 70 },
    { id: 'cl_g6a', schoolId: 'sch_green', name: 'Grade 6A', teacher: 'Sarah Tan', day: 4, time: '10:00', size: 23, logic: 71, character: 77 },
    { id: 'cl_l4', schoolId: 'sch_lake', name: 'P4 Kindness', teacher: 'Ravi Pillai', day: 1, time: '12:00', size: 0 },
  ];
  /* Pupils of Harbourview who are also in a Flicky squad (the school sees only these, by first name). */
  [['c_m1', 'cl_h5'], ['c_m4', 'cl_h5'], ['c_m5', 'cl_h6'], ['c_m6', 'cl_h5'], ['c_m9', 'cl_h6']].forEach(([cid, cl]) => { if (db.children[cid]) Object.assign(db.children[cid], { schoolId: 'sch_harbour', classId: cl }); });

  /* ---------- facilitators: profiles, background checks, applications ---------- */
  const fac = (id, firstName, lastName, email, tz) => { db.users[id] = db.users[id] || { id, role: 'facilitator', firstName, lastName, email, language: 'en', tz, twoFactor: true }; };
  fac('u_daniel', 'Daniel', 'Park', 'daniel@flicky.example', 'Asia/Seoul');
  fac('u_tom', 'Tom', 'Byrne', 'tom@flicky.example', 'Europe/Dublin');
  fac('u_rahul', 'Rahul', 'Verma', 'rahul@flicky.example', 'Asia/Kolkata');
  db.facProfiles = {
    u_grace: { country: 'Ghana', since: now - 180 * day, avail: 'Mon–Thu, 14:00–19:00 Dubai time', rating: 4.9, reviews: 23, sessionsThisMonth: 8, late: 0, missed: 0, checkValidTo: now + 110 * day, quotes: ['My son actually looks forward to Mondays now.', 'Kind, firm and fair with the kids.'] },
    u_amara: { country: 'Senegal', since: now - 150 * day, avail: 'Mon, Tue, Thu evenings', rating: 4.7, reviews: 18, sessionsThisMonth: 8, late: 1, missed: 0, checkValidTo: now + 12 * day, quotes: ['She makes every child feel heard.'] },
    u_daniel: { country: 'South Korea', since: now - 120 * day, avail: 'Weekday afternoons', rating: 4.6, reviews: 12, sessionsThisMonth: 0, late: 0, missed: 1, checkValidTo: now + 200 * day, quotes: [] },
    u_tom: { country: 'Ireland', since: now - 90 * day, avail: 'Mon & Thu afternoons', rating: 4.8, reviews: 9, sessionsThisMonth: 0, late: 0, missed: 0, checkValidTo: now + 300 * day, quotes: [] },
    u_rahul: { country: 'India', since: now - 6 * day, avail: 'Weekdays after 15:00 India time', rating: 0, reviews: 0, sessionsThisMonth: 0, late: 0, missed: 0, checkValidTo: now + 360 * day, quotes: [] },
  };
  db.facApplications = [
    { id: 'app_1', firstName: 'Sara', lastName: 'Lindqvist', country: 'Sweden', stage: 'applied', at: now - 2 * day, note: 'Primary teacher, 8 years. Runs a school debate club.' },
    { id: 'app_2', firstName: 'Mei', lastName: 'Lin', country: 'Malaysia', stage: 'applied', at: now - 4 * day, note: 'Youth leader and tutor. Speaks English, Malay and Mandarin.' },
    { id: 'app_3', firstName: 'Mateo', lastName: 'Ruiz', country: 'Mexico', stage: 'interview', at: now - 9 * day, note: 'Interview booked for Thursday afternoon.' },
    { id: 'app_4', firstName: 'Aisha', lastName: 'Bello', country: 'Nigeria', stage: 'trial', at: now - 14 * day, note: 'Ran a trial session with Kestra. Kids rated it 4.5.' },
    { id: 'app_5', firstName: 'Jonas', lastName: 'Keller', country: 'Germany', stage: 'check', at: now - 20 * day, note: 'Background check sent 6 days ago.' },
  ];

  /* ---------- safety (shared shape: see the brief / API docs) ---------- */
  const safety = arr('safety');
  const flag = (n, hrs, squadId, childId, category, severity, source, text, note, done) => safety.push({ id: `sf_${n}`, ref: `FL-S-${n}`, at: now - hrs * hour, squadId, childIds: [childId], category, severity, quotes: text ? [{ childId, text }] : [], actions: done ? [done[0]] : [], note, by: source === 'facilitator' ? db.squads[squadId]?.facilitatorId : null, source, status: done ? 'handled' : 'open', ...(done ? { handledBy: 'u_safe', outcome: done[1] } : {}) });
  flag(1041, 2, 'atlas', 'c_m20', 'personal_details', 'high', 'flick', 'my number is [phone number hidden] text me after', 'Flick hid the number straight away and reminded the squad not to share contact details.');
  flag(1040, 5, 'vega', 'c_m14', 'unkind_words', 'high', 'flick', 'that’s a stupid answer, [you’re so dumb]', 'Flick asked everyone to criticise reasons, not people.');
  flag(1039, 26, 'orion', 'c_m2', 'upset', 'med', 'facilitator', '[nobody ever listens to me] in this group', 'Grace invited her to go first in the next round.');
  flag(1038, 30, 'atlas', 'c_m19', 'parent_report', 'med', 'parent', '', 'From her mum: “Zara said someone laughed at her answer and she doesn’t want to go back.”');
  flag(1037, 52, 'kestra', 'c_m7', 'link', 'low', 'flick', 'check this out [link hidden]', 'Flick hid the link until an adult checks it.', ['dismiss', 'Dismissed: the link was a school science article.']);
  flag(1036, 75, 'kestra', 'c_m6', 'violent_words', 'low', 'flick', 'I’m going to [kill] this argument', 'Flick did not step in.', ['dismiss', 'Dismissed: a figure of speech.']);
  db.incidents = [
    { id: 'inc_1', at: now - 6 * day, by: 'u_safe', text: 'Warned a child for unkind words in Kestra. Guardian told by email.' },
    { id: 'inc_2', at: now - 11 * day, by: 'u_safe', text: 'Escalated a parent report from Atlas. Spoke to the family by phone; resolved.' },
    { id: 'inc_3', at: now - 19 * day, by: 'u_support', text: 'Removed a shared video link in Pip. No further action.' },
    { id: 'inc_4', at: now - 27 * day, by: 'u_safe', text: 'Muted a child for one session after repeated talking over others.' },
  ];
  const dr = arr('dataRequests');
  dr.push({ id: 'dr_s1', familyId: 'fam_m23', type: 'delete', at: now - 5 * day, status: 'open' }, { id: 'dr_s2', familyId: 'fam_m21', type: 'export', at: now - 2 * day, status: 'open' });

  /* ---------- question library and what each squad gets ---------- */
  db.questions = [
    ['Should homework be banned?', 'dilemma', '8-10', 'detective', 2, 31, 3.4, 22],
    ['Is it fair that older kids get a later bedtime?', 'dilemma', '8-10', 'creatures', 1, 28, 3.1, 25],
    ['Is it ever okay to break a promise?', 'dilemma', '14-16', 'club', 3, 19, 3.8, 31],
    ['Should every school have a pet?', 'dilemma', '11-13', 'creatures', 1, 24, 3.0, 18],
    ['Should robots be allowed to referee games?', 'dilemma', '8-10', 'show', 2, 17, 2.9, 20],
    ['Can a video game teach you more than school?', 'dilemma', '11-13', 'show', 2, 21, 3.6, 27],
    ['All cats in town are black. Milo is black. Is Milo a cat?', 'logic', '8-10', 'detective', 1, 44, 2.2, 12],
    ['Put the steps in order to plant a tree.', 'order', '8-10', 'creatures', 1, 38, 1.8, 6],
    ['Spot the flaw: “Everyone has a phone, so phones are safe.”', 'flaw', '11-13', 'trial', 2, 29, 3.2, 15],
    ['If some Zogs are Bips and all Bips fly, do some Zogs fly?', 'logic', '14-16', 'detective', 3, 22, 2.7, 9],
    ['Is a white lie ever kind?', 'dilemma', '11-13', 'club', 2, 26, 3.5, 33],
    ['Should zoos exist?', 'dilemma', '8-10', 'creatures', 2, 30, 3.3, 24],
    ['The judge must decide: who ate the last cookie?', 'logic', '8-10', 'trial', 1, 0, 0, 0],
    ['Should kids be allowed to vote?', 'dilemma', '14-16', 'trial', 3, 15, 3.9, 36],
    /* made-up questions in Arabic (Character (Akhlaq) pack) and French */
    ['هل يجب أن نقول الحقيقة دائمًا حتى لو أحزنت صديقًا؟', 'dilemma', '11-13', 'club', 2, 12, 3.3, 29, 'ar', 'akhlaq'],
    ['هل الواجب المنزلي مفيد؟', 'dilemma', '8-10', 'detective', 1, 9, 2.8, 18, 'ar', 'akhlaq'],
    ['Faut-il interdire les téléphones à l’école ?', 'dilemma', '11-13', 'show', 2, 7, 3.1, 21, 'fr', 'all'],
  ].map(([text, type, ageBand, world, level, uses, reasons, minds, language = 'en', pack = 'all'], i) => ({ id: `q_${i + 1}`, text, type, ageBand, language, pack, world, level, uses, reasons, minds, status: uses ? 'live' : 'draft' }));
  db.squadQuestions = { orion: { current: 'q_1', next: null }, kestra: { current: 'q_2', next: null }, pip: { current: 'q_12', next: null }, vega: { current: 'q_6', next: null }, lumen: { current: 'q_11', next: null }, atlas: { current: 'q_3', next: 'q_14' } };

  /* ---------- support threads (shared shape db.threads) ---------- */
  const threads = arr('threads');
  const th = (id, familyId, subject, status, unread, msgs) => threads.push({ id, familyId, withUserId: 'u_support', subject, status, staffUnread: unread, messages: msgs.map(([by, hrs, text]) => ({ by, at: now - hrs * hour, text })) });
  th('th_s1', 'fam_m19', 'My daughter felt left out', 'open', true, [['u_g19', 3, 'Zara said someone laughed at her answer on Monday and she doesn’t want to go back. Can someone help?']]);
  th('th_s2', 'fam_m6', 'Can’t join the session, link not working', 'open', true, [['u_g6', 1, 'Ines is on the join page but it keeps loading. We tried two browsers.']]);
  th('th_s3', 'fam_chen', 'Switch to Squad Live', 'waiting', false, [['u_wei', 22, 'Maya loves it. How do we move Leo to Squad Live?'], ['u_support', 20, 'Lovely to hear! I’ve sent a link to upgrade. It starts from the next billing date.']]);
  th('th_s4', 'fam_m3', 'Charged twice', 'closed', false, [['u_g3', 76, 'I think I was charged twice for Hugo.'], ['u_finance', 74, 'You were, sorry! The extra charge is on its way back to your card.']]);
  th('th_s5', 'fam_p2', 'Time zone looks wrong', 'open', false, [['u_p2', 30, 'The schedule shows sessions at 2am for us. We’re in Tokyo.']]);
  db.msgTemplates = [
    { id: 'tpl_welcome', name: 'Welcome to your squad', desc: 'Sent when a child is placed in a squad.', subject: 'Welcome to your squad', body: 'Hi! Your child has a squad. Their first session is on the schedule in the app. See you there!' },
    { id: 'tpl_cancel', name: 'Session cancelled', desc: 'Sent when a session is cancelled or moved.', subject: 'This week’s session is cancelled', body: 'Hi! This week’s session is cancelled. We’re sorry. The next one is on the usual day and time.' },
    { id: 'tpl_report', name: 'Weekly report is ready', desc: 'Sent every Saturday with the parent report.', subject: 'Your weekly report is ready', body: 'Hi! This week’s report is ready in the app, with one question to talk about at dinner.' },
    { id: 'tpl_miss', name: 'We miss you', desc: 'Sent after 14 days with no session.', subject: 'We miss you', body: 'Hi! We haven’t seen your child for two weeks. Their squad misses them. Need a different time? Just reply.' },
  ];
  const outbox = arr('outbox');
  outbox.push(
    { id: 'ob_s1', kind: 'broadcast', at: now - 2 * day, by: 'u_support', audience: { kind: 'all' }, subject: 'Holiday schedule: no sessions over the winter break', n: 22 },
    { id: 'ob_s2', kind: 'broadcast', at: now - 5 * day, by: 'u_prog', audience: { kind: 'squad', squadId: 'orion' }, subject: 'Great debate this week!', n: 5 },
    { id: 'ob_s3', kind: 'broadcast', at: now - 8 * day, by: 'u_support', audience: { kind: 'inactive' }, subject: 'We miss you', n: 2 },
  );

  /* ---------- partner referral codes ---------- */
  db.referrals = [
    { code: 'BRIGHTMINDS10', partner: 'Bright Minds Tutoring', email: 'hello@brightminds.example', discountPct: 10, commissionPct: 15, signups: { playground: 4, squadlive: 2 }, active: true },
    { code: 'HILLSIDE-PTA', partner: 'Hillside Primary PTA', email: 'pta@hillside.example', discountPct: 15, commissionPct: 0, signups: { playground: 3, squadlive: 1 }, active: true },
    { code: 'CHESSCLUB', partner: 'Northside Chess Club', email: 'coach@northside.example', discountPct: 10, commissionPct: 10, signups: { playground: 1, squadlive: 2 }, active: true },
    { code: 'SUMMER25', partner: 'Flicky summer promo', email: 'hello@flicky.example', discountPct: 25, commissionPct: 0, signups: { playground: 6, squadlive: 3 }, active: false },
  ];

  /* ---------- staff security and portal settings ---------- */
  db.signins = [
    { userId: 'u_owner', device: 'Chrome on Mac', city: 'Dubai', at: now - 2 * hour, ok: true },
    { userId: 'u_owner', device: 'Safari on iPhone', city: 'Dubai', at: now - 1 * day, ok: true },
    { userId: 'u_safe', device: 'Chrome on Windows', city: 'Dubai', at: now - 5 * hour, ok: true },
    { userId: 'u_support', device: 'Firefox on Mac', city: 'London', at: now - 2 * day, ok: true },
    { userId: null, device: 'Chrome on Windows', city: 'Unknown', at: now - 3 * day, ok: false },
  ];
  db.adminSettings = { idleMinutes: 30, taxPct: 0, worlds: { creatures: true, detective: true, club: true, show: true, trial: true } };
  const audit = arr('audit');
  [['u_safe', 'safety.handle', 'Resolved a safety flag in Kestra', 6], ['u_support', 'ticket.reply', 'Replied to “Switch to Squad Live”', 1], ['u_prog', 'question.publish', 'Published “Is a white lie ever kind?”', 4], ['u_owner', 'facilitator.invite', 'Invited Rahul Verma as a facilitator', 12]]
    .forEach(([by, action, detail, d], i) => audit.push({ id: `a_s${i}`, at: now - d * day, by, role: db.users[by]?.staffRole, action, detail }));
  audit.sort((a, b) => b.at - a.at);
});
/* SAMPLE DATA (made up): attendance for the last few sessions of Orion and Vega, so the portal and the parent app have
   something to show before a real session has run. Real attendance is written by the live session host (mock/live.js).
   The same seed is in mock/parent.js; whichever page loads first writes it, once. */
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
/* SAMPLE DATA (made up) for the Phase 3–7 portal pages. Only adds records that aren't there yet, so it sits safely beside
   the account, student, facilitator and live mocks that own these tables. */
M.seed('portal-p37', db => {
  const now = Date.now(), arr = k => (db[k] = db[k] || []), obj = k => (db[k] = db[k] || {});
  const cur = M.CONFIG.currency, price = plan => M.CONFIG.plans[plan]?.price?.[cur] ?? 0;
  const ymd = t => new Date(t).toISOString().slice(0, 10);

  /* Refunds waiting for finance (more than one refund in 12 months goes to a person). */
  const invoices = arr('invoices'), refunds = arr('refunds');
  [['fam_m3', 'FL-I-2207', 3, 'Moving abroad, we can’t keep the session time.', true], ['fam_m14', 'FL-I-2311', 9, 'We were charged after pausing.', false]].forEach(([fid, ref, ago, text, ends], i) => {
    const f = db.families[fid]; if (!f || refunds.some(r => r.familyId === fid)) return;
    const n = Object.values(db.children).filter(c => c.familyId === fid).length || 1, inv = `inv_s${i + 1}`, at = now - ago * day;
    invoices.push({ id: inv, familyId: fid, ref, date: at - day, amount: price(f.plan) * n, currency: cur, status: 'refund_pending', plan: f.plan, children: n, period: { from: at - day, to: at + 29 * day } });
    refunds.push({ id: `rf_s${i + 1}`, ref: `FL-R-${3101 + i}`, familyId: fid, invoiceId: inv, amount: price(f.plan) * n, currency: cur, status: 'review', at, endsAccess: ends, reason: i ? 'charged_wrongly' : 'moving', text });
  });

  /* Sign-ups whose parent sent a signed consent form, waiting for the safeguarding team (consent.reviewHours). */
  const su = obj('signups'), hours = M.CONFIG.consent?.reviewHours ?? 24;
  [['su_s1', 'Mariam', 'mariam.k@mail.example', [['Yusuf', 9]], 3], ['su_s2', 'Tom', 'tom.b@mail.example', [['Ella', 12], ['Jack', 10]], 20]].forEach(([id, firstName, email, kids, ago]) => {
    if (su[id]) return; const at = now - ago * hour;
    su[id] = { id, status: 'review', at, device: 'dev_seed', method: 'signed_form', data: { parent: { firstName, email }, children: kids.map(([n, age]) => ({ firstName: n, age })), plan: 'squadlive', tz: 'Asia/Dubai', language: 'en' },
      signedForm: { signature: `${firstName} ${id === 'su_s1' ? 'Khan' : 'Baker'}`, fileName: `consent-${firstName.toLowerCase()}.pdf`, at }, reviewBy: at + hours * hour };
  });

  /* Consent records (proof of consent) for a few families. */
  const consents = arr('consents');
  for (const [fid, v, method, ago, status] of [['fam_m1', '2.1', 'card_check', 30, 'active'], ['fam_m8', '2.0', 'signed_form', 120, 'active'], ['fam_m2', '2.0', 'card_check', 90, 'superseded'], ['fam_m2', '2.1', 'reconfirm', 12, 'active']]) {
    if (consents.some(c => c.familyId === fid && c.version === v)) continue;
    consents.push({ id: M.id('cons'), familyId: fid, childIds: Object.values(db.children).filter(c => c.familyId === fid).map(c => c.id), version: v, at: now - ago * day, by: db.families[fid]?.guardians?.[0], method,
      verification: { ref: `FL-V-${2000 + consents.length}`, at: now - ago * day }, agreed: M.CONFIG.consent?.items || ['policy', 'child_data', 'sessions', 'reports'], status });
  }

  /* Data requests: a child's deletion in its cooling-off period, an export done in the app, and one that came by email. */
  const reqs = arr('dataRequests');
  if (!reqs.some(r => r.id === 'dr_s3')) {
    const ben = db.children.c_p6; if (ben) ben.suspended = true;
    reqs.push({ id: 'dr_s3', familyId: 'fam_p5', type: 'delete', scope: 'child', childId: 'c_p6', reason: 'parent_request', at: now - 2 * day, executeAt: now + ((M.CONFIG.privacy?.coolingOffDays ?? 7) - 2) * day, status: 'scheduled', by: 'u_p5' },
      { id: 'dr_s4', familyId: 'fam_m6', type: 'export', scope: 'family', at: now - 6 * day, status: 'done', doneAt: now - 6 * day },
      { id: 'dr_s5', familyId: 'fam_m10', type: 'correct', scope: 'family', via: 'email', at: now - 4 * day, status: 'open', note: 'Asks us to fix the child’s age (8, not 9).', by: 'u_safe' });
  }

  /* Gift subscriptions (bought by relatives). */
  const gifts = obj('gifts');
  [['gift_s1', 'squadlive', 3, 'scheduled', 2, 'nana@mail.example', 'family.ahmed@mail.example', now + 5 * day], ['gift_s2', 'playground', 6, 'redeemed', 40, 'uncle.r@mail.example', 'fam6@mail.example', now - 38 * day],
    ['gift_s3', 'squadlive', 1, 'sent', 6, 'grandpa.j@mail.example', 'mila.parent@mail.example', now - 5 * day], ['gift_s4', 'playground', 12, 'refunded', 20, 'aunt.s@mail.example', 'cousins@mail.example', now - 18 * day]]
    .forEach(([id, plan, months, status, ago, buyer, to, sendAt]) => {
      if (gifts[id]) return; const at = now - ago * day;
      gifts[id] = { id, code: `GIFT-SEED-${id.slice(-1)}AAA`, plan, months, children: 1, amount: price(plan) * months, currency: cur, fromName: 'Family', message: '', recipientEmail: to, buyerEmail: buyer, status, at, paidAt: at, method: months >= 3 && status === 'scheduled' ? 'tabby' : 'card',
        sendAt, expiresAt: at + (M.CONFIG.gifts?.validDays ?? 365) * day, ...(status === 'redeemed' ? { redeemedBy: 'fam_m6', redeemedAt: now - 36 * day, left: months - 1 } : {}), ...(status === 'refunded' ? { refundedAt: now - 15 * day } : {}), ...(status === 'sent' ? { sentAt: sendAt } : {}) };
    });

  /* Parent referrals (invite links and friendLinks) and the free months they earned. */
  const refs = arr('familyReferrals'), credits = obj('referralCredits');
  if (!refs.some(r => r.id === 'ref_s1')) {
    refs.push({ id: 'ref_s1', referrerFamilyId: 'fam_chen', referredFamilyId: 'fam_m5', via: 'friendLink', code: 'ORION-FRIENDS', at: now - 9 * day, status: 'credited', reason: null },
      { id: 'ref_s2', referrerFamilyId: 'fam_m2', referredFamilyId: 'fam_m9', via: 'invite', code: 'AIKO-2Q7', at: now - 40 * day, status: 'credited', reason: null },
      { id: 'ref_s3', referrerFamilyId: 'fam_m2', referredFamilyId: 'fam_p3', via: 'invite', code: 'AIKO-2Q7', at: now - 6 * day, status: 'pending', reason: null },
      { id: 'ref_s4', referrerFamilyId: 'fam_m12', referredFamilyId: 'fam_p1', via: 'invite', code: 'RAVI-8KD', at: now - 2 * day, status: 'pending', reason: null });
    (credits.fam_chen = credits.fam_chen || []).push({ id: 'rc_s1', referralId: 'ref_s1', months: 1, left: 1, at: now - 8 * day, status: 'available' });
    (credits.fam_m2 = credits.fam_m2 || []).push({ id: 'rc_s2', referralId: 'ref_s2', months: 1, left: 0, at: now - 38 * day, status: 'used' });
  }
  const friendLinks = obj('friendLinks');
  if (!friendLinks.sq_s2) friendLinks.sq_s2 = { id: 'sq_s2', code: 'VEGA-SQUAD', familyId: 'fam_m12', childId: 'c_m12', squadId: 'vega', joined: [], at: now - 20 * day, expiresAt: now - 6 * day };

  /* Partner codes: what kind of partner each is, and when its families joined (for the payout report). */
  const kinds = { BRIGHTMINDS10: 'tutoring', 'HILLSIDE-PTA': 'community', CHESSCLUB: 'community', SUMMER25: 'other' };
  for (const r of db.referrals || []) {
    if (!r.kind) r.kind = kinds[r.code] || 'other';
    if (!r.joins) { let k = 0; r.joins = Object.entries(r.signups || {}).flatMap(([plan, n]) => Array.from({ length: n }, () => ({ plan, children: 1, at: now - (8 + 23 * k++) * day }))); }
  }

  /* Junior facilitator applications: one waiting for staff (a parent said yes), one waiting for a parent. */
  const ja = db.juniorApplications = db.juniorApplications || [];
  const jaArr = Array.isArray(ja) ? ja : Object.values(ja), addJa = rec => { if (Array.isArray(ja)) ja.unshift(rec); else ja[rec.id] = rec; };
  if (!jaArr.some(a => a.id === 'ja_s1') && db.children.c_m19) addJa({ id: 'ja_s1', ref: 'FL-J-4102', childId: 'c_m19', familyId: 'fam_m19', squadId: 'atlas', at: now - 4 * day, why: 'I remember being nervous in my first sessions. I want to help younger kids feel brave enough to give a reason.', strengths: ['listening', 'encouraging'], status: 'pending_staff', parentApproval: { status: 'approved', at: now - 3 * day, by: 'u_g19' }, staff: { status: 'pending', at: null, by: null, note: '' } });
  if (!jaArr.some(a => a.id === 'ja_s2') && db.children.c_m20) addJa({ id: 'ja_s2', ref: 'FL-J-4107', childId: 'c_m20', familyId: 'fam_m20', squadId: 'atlas', at: now - day, why: 'I like explaining things and I am patient with my little cousins when they ask why.', strengths: ['explaining', 'patience'], status: 'pending_parent', parentApproval: { status: 'pending', at: null, by: null }, staff: { status: 'pending', at: null, by: null, note: '' } });

  /* Reasoning check results (week 1 for many children, week 12 for some), for the aggregate view. */
  const rc = obj('reasoningChecks'), parts = (score, outOf) => { const ids = ['reason', 'example', 'weak', 'follows'], p = {}; ids.forEach((id, i) => { p[id] = { got: i < score ? 1 : 0, of: 1 }; }); return p; };
  const rows = [['c_m1', 1, 3], ['c_m2', 2, 3], ['c_m3', 2, 4], ['c_m4', 1, null], ['c_m6', 2, null], ['c_m7', 3, null], ['c_m12', 2, 3], ['c_m13', 3, 4], ['c_m14', 1, 3], ['c_m15', 2, null], ['c_m16', 2, null], ['c_m20', 2, null], ['c_m21', 3, null], ['c_m22', 1, null]];
  for (const [cid, w1, w12] of rows) { if (!db.children[cid] || rc[cid]) continue; rc[cid] = [{ week: 1, score: w1, outOf: 4, parts: parts(w1), at: now - 80 * day }, ...(w12 != null ? [{ week: 12, score: w12, outOf: 4, parts: parts(w12), at: now - 2 * day }] : [])]; }

  /* Training progress for the facilitators (content comes from mock/facilitator.js when it is loaded). */
  const mods = (db.trainingContent?.modules || []).map(m => m.id), prof = obj('facProfiles');
  if (mods.length) for (const [uid, n, cert] of [['u_amara', mods.length, true], ['u_daniel', 5, false], ['u_tom', 3, false], ['u_rahul', mods.length - 1, false]]) {
    const p = prof[uid] = prof[uid] || {}; if (p.done?.length) continue;
    p.done = mods.slice(0, n); p.certLevel = cert ? 2 : 1;
    if (cert) { p.certificate = { ref: 'FL-C-5521', level: 2, issuedAt: now - 30 * day, modules: mods.length }; p.certSince = now - 30 * day; p.safetyRenews = now + 335 * day; }
  }

  /* A finished session per squad with its best reasons (H1 writes these when a session ends) and two families' consent to
     share a line (the parent app's "best reason" card). One line holds a name, so it can never go in a post. */
  const hl = obj('highlights'), meta = obj('sessionMeta'), share = arr('shareConsents');
  const pastSid = tid => { const t = db.squads[tid]; if (!t || !M.slots) return null; const x = M.slots(t, 6, now - 9 * day).filter(s => s.at + 60 * 6e4 < now).at(-1); return x ? { sid: `${tid}_${x.ymd}`, at: x.at } : null; };
  for (const [tid, q, lines] of [
    ['atlas', 'Should the voting age be 16?', [['f4', 'c_m21', 'If you can work and pay tax at 16, you should get a say in how that money is spent.', 'reason'], ['f9', 'c_m22', 'My cousin voted at 16 in Scotland and spent weeks reading about it first, so teens do take it seriously.', 'example'], ['f13', 'c_m23', 'Finn made a good point, but some 16-year-olds just copy their parents.', 'fairHearing']]],
    ['vega', 'Should phones stay out of the bedroom at night?', [['f3', 'c_m13', 'Sleep matters more than one more video, because a tired brain can’t learn the next day.', 'reason'], ['f8', 'c_m15', 'I used to change my mind about this, but when I left my phone in the kitchen I slept an hour more.', 'changedMind']]],
  ]) {
    const x = pastSid(tid); if (!x || hl[x.sid]) continue;
    hl[x.sid] = lines.map(([feedId, childId, text, rubric]) => ({ feedId, childId, firstName: M.publicName(db.children[childId]?.firstName) || null, text, rubric }));
    meta[x.sid] = meta[x.sid] || { questionKey: q, at: x.at, kind: 'regular', squadIds: [tid] };
    for (const [feedId, childId] of lines.filter(l => ['c_m21', 'c_m22', 'c_m23', 'c_m13'].includes(l[1]))) {
      const fam = db.children[childId]?.familyId; if (!fam || share.some(s => s.childId === childId && s.source?.sessionId === x.sid)) continue;
      share.push({ id: M.id('sc'), key: `seed-${childId}`, familyId: fam, childId, by: db.families[fam]?.guardians?.[0], at: now - day, source: { sessionId: x.sid, feedId }, showName: false, policyVersion: M.CONFIG.policy.version, card: { text: '' } });
    }
  }

  /* The safeguarding queue from Phase 3: an urgent flag Flick raised in an Playground room, and a child's own report. */
  const safety = arr('safety');
  if (!safety.some(x => x.id === 'sf_p3a')) {
    const pip = pastSid('pip'), vega = pastSid('vega');
    safety.unshift({ id: 'sf_p3a', ref: 'FL-S-1050', at: now - 2 * hour, squadId: 'pip', sessionId: pip?.sid || null, flickFlagId: 'fl7', childIds: ['c_m10'], category: 'upset', kinds: ['distress'], priority: 'urgent', severity: 'high',
      quotes: [{ childId: 'c_m10', text: 'nobody ever listens to me, I want to disappear' }], actions: [], note: '', by: 'flick', source: 'flick', status: 'open' },
    { id: 'sf_p3b', ref: 'FL-S-1051', at: now - 5 * hour, squadId: 'vega', sessionId: vega?.sid || null, childIds: ['c_m14', 'c_m12'], aboutIds: ['c_m12'], category: 'unkind', priority: 'high', severity: 'high',
      quotes: [{ childId: 'c_m14', text: 'Someone kept laughing at my answers in the chat.' }], actions: [], note: '', by: 'c_m14', source: 'child', status: 'open' });
  }

  /* Season standings (H1's engine adds to them when sessions end). */
  const seasons = M.CONFIG.seasons || [], st = obj('seasonStandings');
  if (seasons[0] && !st[seasons[0].id]) st[seasons[0].id] = { updatedAt: now - day, squads: { orion: 46, kestra: 38, pip: 41, vega: 52, lumen: 33, atlas: 57, noor: 12, saqr: 15 }, cities: { Dubai: 261, Paris: 33 }, countries: { AE: 261, FR: 33 } };

  /* An inter-school tournament with its first result. */
  const tours = obj('tournaments'), sch = Object.keys(db.schools || {});
  if (!Object.keys(tours).length && sch.length >= 3) {
    const r1 = [{ id: 'r1m1', a: sch[0], b: null, winner: sch[0], bye: true }, { id: 'r1m2', a: sch[1], b: sch[2], winner: sch[2], at: now - 2 * day }];
    tours.tour_s1 = { id: 'tour_s1', key: null, name: 'Winter schools cup', kind: 'school', entrants: sch.slice(0, 3), startsAt: now - 3 * day, rounds: [r1, [{ id: 'r2m1', a: sch[0], b: sch[2] }]], createdAt: now - 10 * day, by: 'u_prog', status: 'running' };
  }
});
})();
