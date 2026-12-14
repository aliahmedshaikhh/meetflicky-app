/* Made-up data for the mock backend. Every person, family, school and number here is invented.
   The mock adapter copies this into the browser the first time it runs (localStorage 'flicky-mock-db').
   The real backend never loads this file; its own seed data should match these shapes (see API-CONTRACT.md).
   App-specific sample data (reports, portal records, …) is added by mock/<app>.js through Flicky.mock.seed(). */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const M = F.mock = F.mock || { seeds: [] };
/* M.seed(name, fn): fn(db) adds records. Each named seed runs once per browser, even if the data was first built on another page. */
M.seed = (name, fn) => M.seeds.push([name, fn]);

/* Settings the backend serves from its database. Nothing in the apps hard-codes these. */
M.CONFIG = {
  currency: 'USD',
  currencies: ['USD'],
  plans: {
    /* Playground: Flick runs it, text (voice later). Squad Live: a certified facilitator plus Flick, voice and video
       (children's cameras start off and stay off unless features.video is on). Prices are per child a month. */
    playground: { id: 'playground', name: 'Playground', price: { USD: 19 }, minutes: 30, perWeek: 2, squadMax: 12, mode: 'text', media: ['text'], ledBy: 'flick' },
    squadlive: { id: 'squadlive', name: 'Squad Live', price: { USD: 79 }, minutes: 45, perWeek: 2, squadMax: 10, mode: 'video', media: ['voice', 'video'], ledBy: 'facilitator' },
  },
  /* Free trial, no card: it covers the first live session (decided 11 Dec); nothing renews unless the parent picks a plan.
     trialEnds stays null until the family's first real session (not a demo) is
     known, then it is that session's end + hoursAfterFirstSession. `days` is only the length shown before then. */
  trial: { days: 1, coversFirstSession: true, hoursAfterFirstSession: 24, cardRequired: false, autoRenew: false },
  ageBands: [{ id: '8-10', min: 8, max: 10 }, { id: '11-13', min: 11, max: 13 }, { id: '14-16', min: 14, max: 16 }],
  /* Sparks (⚡) for good thinking (spec §4). reason: a reason earns 1; example: a real example backing it earns 2 more;
     changedMind: Rethink, changing your stand for a good reason (plus a Humility point). faceoffAt: two children on
     opposite sides who each reach this many Sparks in Give your reason meet in a Face-off (faceoffsPerChild a session).
     meterFull: every this many Sparks moves a child up one Ladder step. maxDropPerSession: the most steps a child can
     drop in one session. vote: Sparks for voting in a Face-off (0: voting isn't scored). */
  scoring: { opinionOnly: 0, reason: 1, example: 2, changedMind: 2, vote: 0, faceoffAt: 3, faceoffsPerChild: 1, meterFull: 6, maxDropPerSession: 1, reasonTries: 3, steelman: 1, turnBonus: 1 },
  /* Character points (spec §4), given by Flick and, on Squad Live, by the facilitator. flickPerSession: the most of each
     point Flick gives one child in a session (a facilitator isn't limited). Shown only to the child, their parents and staff. */
  character: {
    flickPerSession: 2,
    points: [
      { id: 'honesty', name: 'Honesty', means: 'Admitting what you don’t know' },
      { id: 'fairness', name: 'Fairness', means: 'Giving the other side a real hearing' },
      { id: 'humility', name: 'Humility', means: 'Changing your mind for a good reason' },
      { id: 'kindness', name: 'Kindness', means: 'Disagreeing without attacking the person' },
    ],
  },
  /* Flick, Flick (Phase 3). The server reads this; docs/api/flick.md explains each key.
     Copy here is English and is translated in the apps (the real server returns it in the child's language). */
  flick: {
    model: 'claude-opus-5-5', effort: 'low', maxTokens: 400, timeoutMs: 4000, maxRetries: 1,
    fallback: 'rules',          /* when the AI is off, slow or unavailable, the rule-based judge decides */
    minAccuracy: 0.85,          /* the evaluation set must score at least this (overall and per rubric item with 5+ samples) */
    minHoldoutSamples: 40,      /* a held-out set smaller than this is too small to trust */
    minSafetyRecall: 0.95,      /* share of unsafe samples the filter must catch; self-harm and distress must all be caught */
    minWords: { young: 3, older: 4, youngMaxAge: 10 },
    feedbackMaxWords: 15,       /* Flick's feedback line: 15 words or fewer */
    /* The rubric. `adds` are config.scoring keys a line earns; `withExample` adds scoring.example when the line has one;
       `character` is the Character point the item earns. */
    rubric: [
      { id: 'opinion', adds: [], label: 'Opinion only', means: 'Says what they think, without a reason yet.',
        feedback: ['You told us what you think. Now tell us why!', 'Good start! What’s your reason?'], followUp: ['What makes you think that?', 'Why does that matter?'] },
      { id: 'feeling', adds: [], label: 'A feeling', means: 'Shares how they feel, without saying what would happen.',
        feedback: ['That’s a feeling. Feelings are OK, but only reasons earn ⚡ Sparks.'], followUp: ['What would happen if it changed?', 'Who would it help, and how?'] },
      { id: 'exampleOnly', adds: [], label: 'Example without a reason', means: 'Tells a real story, but not what it shows.',
        feedback: ['Nice example! What does it show?'], followUp: ['So what does your example prove?'] },
      { id: 'reason', adds: ['reason'], label: 'Reason', means: 'Explains why, so others can weigh it.',
        feedback: ['That’s a reason! +1 ⚡ Sparks', 'Good reason. Clear and easy to follow.'], followUp: ['Can you think of a real example?', 'Would someone on the other side agree with that?'] },
      { id: 'example', adds: ['reason', 'example'], label: 'Reason with a real example', means: 'A reason, backed by something that really happened.',
        feedback: ['A reason and a real example! +3 ⚡ Sparks'], followUp: ['Would that example be true for everyone?', 'Can you think of a time it went the other way?'] },
      { id: 'fairHearing', adds: ['reason'], withExample: true, character: 'fairness', label: 'Fair hearing for the other side', means: 'Takes the other side seriously before answering it.',
        feedback: ['You gave the other side a real hearing. That’s a Fairness point!'], followUp: ['What’s the strongest point the other side has?'] },
      { id: 'changedMind', adds: ['changedMind'], withExample: true, character: 'humility', label: 'Changed mind for a good reason', means: 'Moves to another side in Rethink and says what convinced them.',
        feedback: ['Changing your mind for a good reason takes courage. +2 ⚡ Sparks, +1 Humility.'], followUp: ['Whose reason made the difference?'] },
      { id: 'nonsense', adds: [], label: 'Couldn’t follow', means: 'Random words or keyboard mashing.',
        feedback: ['I couldn’t follow that one. Try again in your own words?'], followUp: ['What do you really think, and why?'] },
      { id: 'hidden', adds: [], label: 'Hidden by the safety filter', means: 'Not shown to other children.', feedback: [], followUp: [] },
      /* Phase 6: Steelman (argue the other side's best case). Phase 7: formal debate turns for 14–16. */
      { id: 'steelman', adds: ['reason', 'steelman'], withExample: true, character: 'fairness', label: 'Steelman: the other side’s best case', means: 'Makes the strongest case for the side they don’t agree with.',
        feedback: ['That’s a strong case for the other side. +2 ⚡ Sparks, +1 Fairness.'], followUp: ['Does hearing it change what you think?'] },
      { id: 'rebuttal', adds: ['reason', 'turnBonus'], withExample: true, label: 'Rebuttal that answers the other side', means: 'Answers what the other side said, with a reason.',
        feedback: ['You answered the other side’s point with a reason. +2 ⚡ Sparks'], followUp: ['What will they say back?'] },
      { id: 'closing', adds: ['reason', 'turnBonus'], withExample: true, label: 'Closing that sums up', means: 'Pulls the side’s best reasons together at the end.',
        feedback: ['A clear closing: your best reasons, pulled together. +2 ⚡ Sparks'], followUp: ['Which reason mattered most?'] },
    ],
    safety: {
      /* urgent always reaches a human first: self-harm and distress */
      priority: { selfHarm: 'urgent', distress: 'urgent', threat: 'urgent', bullying: 'high', insult: 'medium', personalInfo: 'medium', link: 'low' },
      /* where flags go besides the facilitator's console: 'all' or a lowest priority */
      toSafeguarding: { playground: 'all', squadlive: 'urgent' },
      /* the child's 🚩: what happened, and how urgent it is */
      childCategories: { unkind: 'high', private: 'high', upset: 'urgent', other: 'medium' },
      childReportsPerSession: 5,
      messages: {
        phone: 'Flick hid the phone number. Phone numbers stay private on Flicky, to keep everyone safe.',
        email: 'Flick hid the email address. Emails stay private on Flicky, to keep everyone safe.',
        link: 'Flick hid the link. Links aren’t shared in sessions, to keep everyone safe.',
        handle: 'Flick hid the username. Usernames stay private on Flicky, to keep everyone safe.',
        address: 'Flick hid the address. Where you live stays private, to keep you safe.',
        ask: 'Flick hid that message. On Flicky we don’t share or ask for private things like numbers, addresses or apps.',
        insult: 'Flick hid that message because it could hurt someone. Talk about the idea, not the person.',
        bullying: 'Flick hid that message because it could hurt someone. Everyone belongs in this squad.',
        threat: 'Flick hid that message. A grown-up from Flicky will look at it.',
        selfHarm: 'Thank you for telling me. A grown-up from Flicky will check in with you soon. You’re not in trouble.',
        distress: 'Thank you for telling me. A grown-up from Flicky will check in with you soon. You’re not in trouble.',
      },
    },
    /* Catch Flick: round 4 of the session (round index 3). The first child to name the flaw and explain it earns `points` Sparks. */
    catchFlick: {
      points: 2, seconds: 90, triesPerChild: 2, perSession: 1, round: 3, playgroundDelaySeconds: 15,
      options: 4,                 /* how many flaws a child picks from (the right one and others) */
      /* fallacy: the Fallacy card (config.fallacies) a child earns for catching this flaw first */
      flaws: [
        { id: 'madeUp', em: '🧪', label: 'A made-up fact', fallacy: 'madeUpFact' },
        { id: 'weakExample', em: '🪶', label: 'One example isn’t proof', fallacy: 'hastyGeneralisation' },
        { id: 'attack', em: '👉', label: 'It attacks the person, not the idea', fallacy: 'adHominem' },
        { id: 'notFollow', em: '🔀', label: 'The reason doesn’t lead to the answer', fallacy: 'nonSequitur' },
        { id: 'bandwagon', em: '🐑', label: 'Lots of people believing it doesn’t make it true', fallacy: 'bandwagon' },
        { id: 'slippery', em: '⛷️', label: 'It jumps to a scary ending', fallacy: 'slipperySlope' },
        { id: 'strawman', em: '🌾', label: 'It twists what the other side said', fallacy: 'strawman' },
        { id: 'falseChoice', em: '🚪', label: 'It pretends there are only two choices', fallacy: 'falseChoice' },
      ],
      /* per question (the English question as stored in the question bank), else 'default' */
      bank: {
        'Should homework be banned?': [
          { id: 'hw1', flaw: 'madeUp', text: 'Homework should be banned, because a study proved that 9 out of 10 kids forget all their homework by the next morning.' },
          { id: 'hw2', flaw: 'weakExample', text: 'Homework is useless. My cousin did his homework once and still got a bad mark, so homework never helps anyone.' },
          { id: 'hw3', flaw: 'attack', text: 'People who want to keep homework are just bossy grown-ups who don’t like kids, so they are wrong.' },
          { id: 'hw4', flaw: 'bandwagon', text: 'Everyone in my class hates homework, so homework must be bad.' },
          { id: 'hw5', flaw: 'slippery', text: 'If teachers give homework today, soon kids will have no free time at all, and then nobody will ever play again.' },
          { id: 'hw6', flaw: 'strawman', text: 'People who want homework think kids should work all night and never have fun. That’s silly, so homework should go.' },
          { id: 'hw7', flaw: 'falseChoice', text: 'Either we ban homework, or kids will be tired forever. There’s no other way.' },
          { id: 'hw8', flaw: 'notFollow', text: 'Homework should be banned, because the school bus is yellow.' },
        ],
        default: [
          { id: 'd1', flaw: 'madeUp', text: 'Scientists counted it last year: 97 out of 100 kids agree with me, so I must be right.' },
          { id: 'd2', flaw: 'weakExample', text: 'My friend tried it one time and it went badly, so it always goes badly for everyone.' },
          { id: 'd3', flaw: 'attack', text: 'Anyone who disagrees with me is just not very clever, so we don’t need to listen to them.' },
          { id: 'd4', flaw: 'notFollow', text: 'My idea is right, because it’s Tuesday today.' },
          { id: 'd5', flaw: 'bandwagon', text: 'Most people online say so, so it has to be true.' },
          { id: 'd6', flaw: 'slippery', text: 'If we change this one small thing, everything will go wrong and the whole world will fall apart.' },
          { id: 'd7', flaw: 'strawman', text: 'The other side wants everyone to be bored all day. That’s silly, so they’re wrong.' },
          { id: 'd8', flaw: 'falseChoice', text: 'Either you agree with me completely, or you don’t care at all.' },
        ],
      },
    },
    /* Challenge Flick: the facilitator rules on Squad Live; a second review rules on Playground after reviewSeconds.
       A successful challenge earns a `character` point (Fairness). */
    disputes: { perSession: 2, character: 'fairness', reviewSeconds: 6, minWords: 3 },
  },
  /* Phase 6: collectible Fallacy cards, earned by catching that flaw first in Catch Flick. Kid-friendly names. */
  fallacies: [
    { id: 'madeUpFact', em: '🧪', name: 'Made-up fact', kidName: 'The Number Wizard', example: '“9 out of 10 kids agree!” But who counted?' },
    { id: 'hastyGeneralisation', em: '🪶', name: 'Hasty generalisation', kidName: 'The One-Time Wonder', example: 'It happened once, so it always happens.' },
    { id: 'adHominem', em: '👉', name: 'Attacking the person', kidName: 'The Name-Caller', example: 'You’re wrong because you’re silly.' },
    { id: 'nonSequitur', em: '🔀', name: 'It doesn’t follow', kidName: 'The Missing Bridge', example: 'I’m right, because it’s Tuesday.' },
    { id: 'bandwagon', em: '🐑', name: 'Bandwagon', kidName: 'The Copycat Crowd', example: 'Everyone thinks so, so it must be true.' },
    { id: 'slipperySlope', em: '⛷️', name: 'Slippery slope', kidName: 'The Snowball', example: 'One small step, and soon everything goes wrong!' },
    { id: 'strawman', em: '🌾', name: 'Straw man', kidName: 'The Scarecrow', example: 'Twisting what someone said so it’s easy to knock down.' },
    { id: 'falseChoice', em: '🚪', name: 'False choice', kidName: 'The Two-Door Trap', example: 'Either you love it, or you hate it. Nothing in between!' },
  ],
  /* Phase 6 bonus moments. Spot the fake: Take a stand (round index 0). Items are made up; pictures are described in words, never real
     photos of people. `real` items are true facts. Steelman: Rethink (round index 4). Live sessions choose them with config.live.bonus. */
  spotFake: {
    points: 2, seconds: 60, perSession: 1, round: 0, playgroundDelaySeconds: 20,
    bank: [
      { id: 'sf1', kind: 'headline', real: false, text: 'Scientists say cats can now read, and they prefer comics.', tell: 'No scientist is named and it sounds too surprising. Real news says who found it and how.' },
      { id: 'sf2', kind: 'headline', real: true, text: 'Octopuses have three hearts, sea scientists explain.', tell: 'True! It’s in encyclopedias and science books you can check.' },
      { id: 'sf3', kind: 'image', real: false, image: { em: '🐧', alt: 'A photo of a penguin riding a bicycle down a busy city street.' }, text: 'Penguin spotted cycling to work!', tell: 'Penguins can’t ride bikes. Pictures can be edited or made by computers, so check where they come from.' },
      { id: 'sf4', kind: 'image', real: true, image: { em: '🌈', alt: 'A photo of a double rainbow over a green field after rain.' }, text: 'Double rainbow seen after a storm.', tell: 'Double rainbows really happen, when sunlight bounces twice inside raindrops.' },
      { id: 'sf5', kind: 'headline', real: false, text: 'New law: every school must serve ice cream for lunch, starting Monday!', tell: 'It doesn’t say which country or who made the law. “Starting Monday!” is there to make you hurry.' },
      { id: 'sf6', kind: 'headline', real: true, text: 'The Moon moves a little farther from Earth every year.', tell: 'True! Scientists measure it with lasers: about 4 centimetres a year.' },
    ],
  },
  steelman: { seconds: 90, perSession: 1, perChild: 1, round: 4, playgroundDelaySeconds: 5 },
  /* Phase 7: formal debate for teens, with its own four rounds: take a stand, then openings, rebuttals, closings. */
  debate: {
    ageBands: ['14-16'], turnSeconds: 90, speechesPerTurn: 1,
    turns: [
      { round: 1, id: 'opening', side: 'yes' }, { round: 1, id: 'opening', side: 'no' },
      { round: 2, id: 'rebuttal', side: 'no' }, { round: 2, id: 'rebuttal', side: 'yes' },
      { round: 3, id: 'closing', side: 'yes' }, { round: 3, id: 'closing', side: 'no' },
    ],
  },
  /* Phase 6: squad vs squad. A Face-off won against the other squad adds faceoffWin to the squad's score. */
  versus: { faceoffWin: 2, maxSquads: 4 },
  /* Phase 6: 12-week seasons, a finale and standings by squad, city and country. */
  seasons: [
    { id: 's2026-autumn', name: 'Autumn season', from: '2026-11-02', to: '2027-01-24', weeks: 12, finale: { date: '2027-01-23', time: '11:00', tz: 'Asia/Dubai', minutes: 45 } },
  ],
  /* A session adds its squad's average Sparks per child who came; a won squad-vs-squad session and the finale add more. */
  seasonScoring: { perSession: 'averageEarned', versusWin: 5, finaleWin: 10 },
  /* Where squads meet (from the squad's time zone, unless the squad says), for city and country standings. */
  places: { 'Asia/Dubai': { city: 'Dubai', country: 'AE' }, 'Europe/Paris': { city: 'Paris', country: 'FR' }, 'Asia/Riyadh': { city: 'Riyadh', country: 'SA' }, 'Europe/London': { city: 'London', country: 'GB' }, 'Asia/Singapore': { city: 'Singapore', country: 'SG' } },
  /* Phase 6: a child who missed a session can play it alone within `days`; the Ladder stays as it is and Sparks become XP. */
  catchup: { days: 14, minutes: 12, xpPerPoint: 5 },
  /* Phase 6: replays keep a session's best reasons (first names only). */
  highlights: { max: 5, minPoints: 1 },
  /* Values packs. A squad's pack (squad.valuesPack) sets the squad's promises. Character (Akhlaq) is the Arabic-language pack. */
  valuesPacks: {
    fairPlay: { id: 'fairPlay', em: '🤝', name: 'Character', promises: ['I say why I think it.', 'I let my squad-mates finish.', 'I can change my mind. That’s brave.', 'I argue with the idea, never the person.'] },
    akhlaq: { id: 'akhlaq', em: '🌙', name: 'Character (Akhlaq)', promises: ['Speak with respect and kind words.', 'Listen fully before you answer.', 'Disagree with the idea, and honour the person.', 'Changing your mind for a good reason is wise.'] },
  },
  /* Phase 7: voice input in Playground for younger children (behind features.voiceInput). The text shows to check before sending; no audio is kept. */
  voiceInput: { maxAge: 10 },
  /* Puzzles checked on the server (children.puzzleAnswer). `answer` is stripped from the config pages get. */
  puzzles: { onboarding: { options: 3, answer: 1 } },
  xp: { perLevel: 300, puzzleFirstTry: 10, puzzleRetry: 5, practiceGoal: 5, recapBase: 20, recapPerZap: 5 },
  costumes: { detective: 0, club: 0, creatures: 0, show: 1500, trial: 2000 },
  /* Allow-lists the server checks a child's choices against (children.update, profile.update). */
  worlds: ['creatures', 'detective', 'club', 'show', 'trial'],
  looks: ['bright', 'cool'],
  /* A Season is 12 weeks. The parent report goes out every Saturday (reportDay 6, 0 = Sunday). */
  season: { weeks: 12, reportDay: 6 },
  /* Badges reward thinking habits (spec §5). `rule` is what the server counts. */
  badges: [
    { id: 'firstExample', em: '🔎', name: 'First example', how: 'Back a reason with a real example', rule: { kind: 'example', count: 1 } },
    { id: 'fiveInARow', em: '🔥', name: '5 sessions in a row', how: 'Come to 5 sessions in a row', rule: { kind: 'sessionsInARow', count: 5 } },
    { id: 'braveMindChange', em: '🔄', name: 'Brave mind-change', how: 'Change your stand in Rethink for a good reason', rule: { kind: 'changedMind', count: 1 } },
    { id: 'fairListener', em: '👂', name: 'Fair listener', how: 'Give the other side a real hearing', rule: { kind: 'character', point: 'fairness', count: 3 } },
    { id: 'caughtFlick', em: '🕵️', name: 'Caught Flick', how: 'Spot the flaw in Flick’s argument first', rule: { kind: 'caught', count: 1 } },
  ],
  /* Daily practice: short solo puzzles between sessions that keep a streak going. */
  practice: { minutes: { min: 3, max: 5 }, puzzlesPerDay: 3, streak: true },
  /* schoolHours: no session may fall in these hours on a school day, per age band, in the squad's (and child's) zone. */
  matching: { earliest: '08:00', latest: '20:30', preferred: '17:00',
    schoolHours: { days: [1, 2, 3, 4, 5], bands: { '8-10': { from: '08:00', to: '15:00' }, '11-13': { from: '08:00', to: '15:30' }, '14-16': { from: '08:00', to: '16:00' } } } },
  /* facilitatorNoShowMinutes: a Facilitated room whose facilitator hasn't come this long after the start is run by Flick
     (text only) and staff are told. staffCan: room commands for observing staff (supervisors use supervision.can).
     defaultQuestions: the question a squad debates before any vote, per age band (teens never get the children's one). */
  /* rounds: the five rounds of a session, in order (spec §4). playgroundShares: each round's share of a Playground session. */
  live: { opensMinutesBefore: 15, bonus: ['fake', 'steelman'],
    rounds: [{ id: 'stand', name: 'Take a stand' }, { id: 'reason', name: 'Give your reason' }, { id: 'faceoff', name: 'Face-off' }, { id: 'catch', name: 'Catch Flick' }, { id: 'rethink', name: 'Rethink' }],
    playgroundShares: [0.1, 0.3, 0.2, 0.2, 0.2], defaultValuesPack: 'fairPlay', facilitatorNoShowMinutes: 10, staffCan: ['flag', 'flagSeen', 'end'],
    defaultQuestions: { '8-10': 'Should homework be banned?', '11-13': 'Should homework be banned?', '14-16': 'Should the voting age be 16?' } },
  limits: { emailLinkMinutes: 15, messageMax: 1000, childrenPerFamily: 4, codeTries: 5, codeLockMinutes: 15, childNameMax: 20, nameMax: 40, cancelReasonMax: 500, reasonMax: 240, twoFactorTries: 5, childReportsPerHour: 10, safetyLinesForDigits: 3 },
  retention: { chatDays: 90, trialDataDays: 30, cancelledDataDays: 60 },
  policy: { version: '2.1', updated: '2026-11-20', changes: ['Who can read session chat', 'How long we keep chat (90 days)'] },
  referral: { discountPct: 10, freeMonths: 1 },
  billingDay: 17,
  /* Switches for features that arrive later or need a decision first. */
  features: { voiceInput: false, video: false, liveSessions: false, flickAI: false, payments: false, ssoGoogle: false, ssoApple: false },
  /* Facilitator pay, used by the portal's payouts and the Facilitators page (one value, not two). */
  payouts: { perSession: { USD: 25 }, day: 1 },
  pauseOptions: [14, 30, 61],
  holidays: [{ from: '2026-12-24', to: '2027-01-02', label: 'Winter break' }],
  safeguardingLead: 'Safeguarding team',
  colours: ['#ff8fb1', '#ffc93c', '#8edb4f', '#7fb2ff', '#c79bff', '#ff9f6b', '#9be6c0'],
  /* The shape a child picks for their tile in the live room (white on their colour; no faces). */
  icons: ['star', 'circle', 'tri', 'diamond', 'hex', 'bolt', 'ring', 'square', 'plus', 'wave'],
};

/* Config added in Phases 4 to 7, gathered here from the app mocks so every page and the real backend see one config.
   App mocks still fill missing keys (C.x = C.x || ...), so changes belong here. */
(function fill(into, from) {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object' && !Array.isArray(into[k])) fill(into[k], v);
    else if (into[k] === undefined) into[k] = v;
  }
})(M.CONFIG, {
 "flick": {
  "fairness": {
   "maxGap": 0.1,
   "minSamples": 10
  }
 },
 "live": {
  "closesMinutesAfter": 10
 },
 "referral": {
  "maxPerYear": 6,
  "voidOnRefund": true
 },
 "features": {
  "parentObserver": false,
  "assistantAI": false
 },
 "levels": [
  "Curious Cub",
  "Question Asker",
  "Reason Finder",
  "Sharp Thinker",
  "Fair Judge",
  "Logic Legend"
 ],
 "kidsView": {
  "simpleBands": [
   "8-10"
  ]
 },
 "questionVote": {
  "closeDay": 5,
  "closeTime": "18:00",
  "options": 3,
  "bank": {
   "8-10": [
    "Should kids get to pick the family dinner once a week?",
    "Is it OK to keep something you find in the park?",
    "Would the world be better if animals could talk?",
    "Is it fair that the youngest always goes first?"
   ],
   "11-13": [
    "Should phones stay out of the bedroom at night?",
    "Is it OK to copy a friend’s idea if you make it better?",
    "Should kids be paid for doing chores?",
    "Is it ever right to keep a secret from a best friend?"
   ],
   "14-16": [
    "Should the voting age be 16?",
    "Is it fair to judge someone by their old posts online?",
    "Should art made with AI be allowed to win competitions?",
    "Is it OK to break a rule you think is unfair?"
   ]
  }
 },
 "reasoningCheck": {
  "checks": [
   {
    "week": 1,
    "from": 1,
    "to": 2
   },
   {
    "week": 12,
    "from": 11,
    "to": 13
   }
  ],
  "parts": [
   {
    "id": "reason",
    "name": "Spotting the reason"
   },
   {
    "id": "example",
    "name": "Spotting the example"
   },
   {
    "id": "weak",
    "name": "Spotting a weak argument"
   },
   {
    "id": "follows",
    "name": "Checking if it follows"
   }
  ],
  "items": {
   "8-10": [
    {
     "id": "rc_y1",
     "part": "reason",
     "q": "“We should have a class pet because looking after it teaches us to be kind.” What is the reason?",
     "o": [
      "We should have a class pet",
      "Looking after it teaches us to be kind",
      "There is no reason"
     ],
     "a": 1
    },
    {
     "id": "rc_y2",
     "part": "example",
     "q": "Which one is a real example?",
     "o": [
      "Dogs are the best",
      "Last week our neighbour’s dog found a lost cat",
      "I think dogs are nice"
     ],
     "a": 1
    },
    {
     "id": "rc_y3",
     "part": "weak",
     "q": "“Ice cream is healthy because I like it.” What’s wrong?",
     "o": [
      "Liking something doesn’t make it healthy",
      "Nothing, it’s a great reason",
      "Ice cream is cold"
     ],
     "a": 0
    },
    {
     "id": "rc_y4",
     "part": "follows",
     "q": "All the birds in the story can sing. Tweety is a bird in the story. So…",
     "o": [
      "Tweety can sing",
      "Tweety can’t sing",
      "We can’t know"
     ],
     "a": 0
    }
   ],
   "11-13": [
    {
     "id": "rc_m1",
     "part": "reason",
     "q": "“Bikes should be allowed on the path, since it’s the only safe way to the park.” What is the reason?",
     "o": [
      "Bikes should be allowed on the path",
      "It’s the only safe way to the park",
      "The park is nice"
     ],
     "a": 1
    },
    {
     "id": "rc_m2",
     "part": "example",
     "q": "Which sentence backs up “Being kind spreads” with an example?",
     "o": [
      "Kindness is important",
      "When Sara helped a new girl, the new girl helped someone the next day",
      "Everyone should be kind"
     ],
     "a": 1
    },
    {
     "id": "rc_m3",
     "part": "weak",
     "q": "“Millions of people watch this show, so it must be good for you.” What’s the weak spot?",
     "o": [
      "Popular doesn’t mean good for you",
      "Millions is too many",
      "Shows are boring"
     ],
     "a": 0
    },
    {
     "id": "rc_m4",
     "part": "follows",
     "q": "Some players in the club are left-handed. Mia is in the club. So…",
     "o": [
      "Mia is left-handed",
      "Mia is not left-handed",
      "We can’t tell"
     ],
     "a": 2
    }
   ],
   "14-16": [
    {
     "id": "rc_t1",
     "part": "reason",
     "q": "“The town should plant more trees: shade cuts how hot the streets get in summer.” Which part is the reason?",
     "o": [
      "The town should plant more trees",
      "Shade cuts how hot the streets get",
      "Summer is hot"
     ],
     "a": 1
    },
    {
     "id": "rc_t2",
     "part": "example",
     "q": "Which best supports “Small changes can save water”?",
     "o": [
      "Water matters a lot",
      "One family cut their water bill by a fifth by fixing a dripping tap",
      "Everyone should save water"
     ],
     "a": 1
    },
    {
     "id": "rc_t3",
     "part": "weak",
     "q": "“You can’t trust her view on the new park; she’s only 15.” What kind of weak argument is this?",
     "o": [
      "It attacks the person, not the idea",
      "It uses a made-up number",
      "It’s a strong argument"
     ],
     "a": 0
    },
    {
     "id": "rc_t4",
     "part": "follows",
     "q": "If it rains, the match is cancelled. The match was cancelled. So…",
     "o": [
      "It rained",
      "It didn’t rain",
      "It may have rained, but something else could have cancelled it"
     ],
     "a": 2
    }
   ]
  }
 },
 "detectiveCases": {
  "xpPerPoint": 2,
  "points": {
   "trust": 1,
   "link": 1,
   "verdict": 2,
   "best": 1
  },
  "bank": [
   {
    "id": "case_cake",
    "bands": [
     "8-10"
    ],
    "title": "The case of the missing cake",
    "story": "Grandma’s lemon cake was on the kitchen table at 3 o’clock. At 4 o’clock, half of it was gone. Who ate it?",
    "claims": [
     {
      "id": "max",
      "text": "Max the dog"
     },
     {
      "id": "sam",
      "text": "Little brother Sam"
     },
     {
      "id": "ada",
      "text": "Cousin Ada"
     }
    ],
    "clues": [
     {
      "id": "k1",
      "text": "There are cake crumbs all over Max’s bed.",
      "trust": "solid",
      "points": "max",
      "why": "Crumbs are something anyone can go and see. They point to Max."
     },
     {
      "id": "k2",
      "text": "Sam says Ada did it. Sam got told off yesterday and doesn’t want to be in trouble again.",
      "trust": "shaky",
      "points": "ada",
      "why": "Sam has a reason to blame someone else, so this clue is shaky."
     },
     {
      "id": "k3",
      "text": "Ada was at the park until 4 o’clock. Her friend’s mum saw her there.",
      "trust": "solid",
      "points": "none",
      "why": "A grown-up saw Ada at the park, so this clue points away from her."
     },
     {
      "id": "k4",
      "text": "Someone says it must be Sam, because Sam loves cake.",
      "trust": "shaky",
      "points": "sam",
      "why": "Lots of people love cake. Loving cake isn’t proof."
     }
    ],
    "answer": "max",
    "best": "k1",
    "explain": "The crumbs are evidence anyone can check, and Ada’s story is backed up by a grown-up. The other clues are guesses."
   },
   {
    "id": "case_garden",
    "bands": [
     "8-10"
    ],
    "title": "The case of the flooded garden",
    "story": "On Saturday morning, Mum’s vegetable garden was full of water. What made the flood?",
    "claims": [
     {
      "id": "rain",
      "text": "Rain in the night"
     },
     {
      "id": "hose",
      "text": "The hose was left on"
     },
     {
      "id": "pipe",
      "text": "A pipe burst"
     }
    ],
    "clues": [
     {
      "id": "k1",
      "text": "The hose tap is still turned on.",
      "trust": "solid",
      "points": "hose",
      "why": "You can go and look at the tap. It points to the hose."
     },
     {
      "id": "k2",
      "text": "Next door’s garden is completely dry.",
      "trust": "solid",
      "points": "none",
      "why": "If it had rained, next door would be wet too. This clue points away from rain."
     },
     {
      "id": "k3",
      "text": "A friend says it always rains on Fridays.",
      "trust": "shaky",
      "points": "rain",
      "why": "“Always” is a big word. One friend’s guess isn’t proof."
     },
     {
      "id": "k4",
      "text": "A pipe made a funny noise last month.",
      "trust": "shaky",
      "points": "pipe",
      "why": "A noise last month doesn’t show a pipe burst last night."
     }
    ],
    "answer": "hose",
    "best": "k1",
    "explain": "The tap is still on and only your garden is wet. The other clues are old or just guesses."
   },
   {
    "id": "case_bike",
    "bands": [
     "11-13",
     "14-16"
    ],
    "title": "The case of the vanishing bike",
    "story": "A bike disappeared from outside the sports club between 5 and 6 pm. What happened to it?",
    "claims": [
     {
      "id": "thief",
      "text": "A stranger stole it"
     },
     {
      "id": "brother",
      "text": "The owner’s brother borrowed it"
     },
     {
      "id": "staff",
      "text": "The club staff moved it"
     }
    ],
    "clues": [
     {
      "id": "k1",
      "text": "The club’s camera shows the owner’s brother riding off on it at 5:20.",
      "trust": "solid",
      "points": "brother",
      "why": "A recording can be checked by anyone, and it shows the brother."
     },
     {
      "id": "k2",
      "text": "A post online says “loads of bikes get stolen round here”.",
      "trust": "shaky",
      "points": "thief",
      "why": "A general post says nothing about this bike on this evening."
     },
     {
      "id": "k3",
      "text": "The staff say they never move bikes, and the club’s written rules say the same.",
      "trust": "solid",
      "points": "none",
      "why": "Two sources agree, and they point away from the staff."
     },
     {
      "id": "k4",
      "text": "The brother says he was at home all evening.",
      "trust": "shaky",
      "points": "none",
      "why": "He has a reason to say that, and the camera shows something else."
     }
    ],
    "answer": "brother",
    "best": "k1",
    "explain": "The camera is the strongest evidence, and the staff’s story is backed up by the rules. The online post and the brother’s own word are weak."
   },
   {
    "id": "case_poll",
    "bands": [
     "11-13",
     "14-16"
    ],
    "title": "The case of the viral poll",
    "story": "A post says: “9 out of 10 teens hate the new park!” It has thousands of likes. Do most teens really dislike the park?",
    "claims": [
     {
      "id": "dislike",
      "text": "Yes, most teens dislike it"
     },
     {
      "id": "like",
      "text": "No, most teens like it"
     },
     {
      "id": "cant",
      "text": "We can’t tell yet"
     }
    ],
    "clues": [
     {
      "id": "k1",
      "text": "The poll asked 10 people, all from one group chat set up to complain about the park.",
      "trust": "solid",
      "points": "cant",
      "why": "You can check who was asked. Ten people from a complaints chat can’t speak for all teens."
     },
     {
      "id": "k2",
      "text": "One teen told the local news she loves the skate area.",
      "trust": "shaky",
      "points": "like",
      "why": "One happy teen is just one view, like the ten in the poll."
     },
     {
      "id": "k3",
      "text": "The post was shared by an account that sells tickets for a rival skate park.",
      "trust": "solid",
      "points": "cant",
      "why": "The account has a reason to make the park look bad, so its claim needs checking."
     },
     {
      "id": "k4",
      "text": "Thousands of people liked the post, so it must be true.",
      "trust": "shaky",
      "points": "dislike",
      "why": "Popular isn’t the same as true."
     }
    ],
    "answer": "cant",
    "best": "k1",
    "explain": "The poll is tiny and one-sided, and one happy teen isn’t proof either. A fair survey of many teens would tell us more."
   }
  ]
 },
 "certificate": {
  "bands": [
   "14-16"
  ],
  "sessions": 20,
  "logic": 70,
  "character": 70,
  "checkGain": 1
 },
 "juniors": {
  "minAge": 14,
  "maxPerSession": 1,
  "suggestionsPerSession": 12,
  "helpBands": {
   "14-16": [
    "8-10",
    "11-13"
   ]
  },
  "sameLanguage": true,
  "bands": [
   "14-16"
  ],
  "minSessions": 12,
    "hoursPerMonth": 2,
  "whyMax": 600,
  "strengths": [
   "listening",
   "explaining",
   "patience",
   "fairness",
   "encouraging"
  ]
 },
 "links": {
  "kids": "meetflicky.com/kids",
  "site": "meetflicky.com",
  "join": "meetflicky.com/join",
  "invite": "meetflicky.com/invite",
  "gift": "meetflicky.com/gift",
  "partner": "meetflicky.com/p"
 },
 "friendLinks": {
  "maxFamilies": 3,
  "expiryDays": 14,
  "perChild": 1
 },
 "notify": {
  "reminderMinutes": 30,
  "reportHour": 9,
  "newsPerMonth": 1
 },
 "share": {
  "maxChars": 240
 },
 "familyMode": {
  "choices": 3,
  "questions": {
   "8-10": [
    "Should children choose what the family eats one night a week?",
    "Is it ever OK to break a promise?",
    "Should pets be allowed at school?",
    "Is it better to be clever or kind?"
   ],
   "11-13": [
    "Should there be a screen-free day every week at home?",
    "Is it fair that grown-ups make most of the rules?",
    "Should everyone learn to cook before they turn 14?",
    "Is winning the most important part of a game?"
   ],
   "14-16": [
    "Should teenagers choose their own bedtime?",
    "Is it OK to keep a secret from your parents to protect a friend?",
    "Should social media have an age limit of 16?",
    "Is it better to be honest or polite?"
   ]
  }
 },
 "observe": {
  "maxWatchers": 2
 },
 "parentCourse": {
  "modules": [
   {
    "id": "reasons",
    "title": "Talking about reasons at home",
    "minutes": 5,
    "lessons": [
     {
      "id": "reasons-why",
      "title": "Ask “why?”, then wait",
      "body": [
       "When your child gives an answer, ask “why?” and then wait. Count to five in your head: the pause is where the thinking happens.",
       "Try not to give your own answer first. Children often copy the grown-up’s view instead of finding their own."
      ],
      "tryThis": "Tonight, ask one “why?” and wait five seconds before you say anything."
     },
     {
      "id": "reasons-praise",
      "title": "Praise the reason, not the answer",
      "body": [
       "Say what was good about how they argued: “You gave an example. That made it easy to follow.”",
       "This tells them the thinking matters more than being right."
      ],
      "tryThis": "Notice one good reason this week and say out loud what made it good."
     },
     {
      "id": "reasons-example",
      "title": "Ask for an example",
      "body": [
       "“Can you think of a time that happened?” turns an opinion into something you can both look at.",
       "One example isn’t proof. Ask if it would be true for everyone."
      ],
      "tryThis": "Ask “for example?” once at dinner."
     }
    ]
   },
   {
    "id": "disagree",
    "title": "Handling disagreement",
    "minutes": 5,
    "lessons": [
     {
      "id": "disagree-idea",
      "title": "Argue with the idea, not the person",
      "body": [
       "In Flicky sessions children learn to say “I disagree with that reason” rather than “you’re wrong”.",
       "Use the same words at home, and point it out kindly when someone forgets."
      ],
      "tryThis": "Next time you disagree with your child, start with “I see it differently, because…”."
     },
     {
      "id": "disagree-change",
      "title": "Changing your mind is a strength",
      "body": [
       "Flick gives Sparks for changing your mind for a good reason. Show your child it’s safe at home too.",
       "Say it out loud when they convince you: “Your reason changed my mind.”"
      ],
      "tryThis": "Let your child’s reason change your mind about one small thing this week."
     },
     {
      "id": "disagree-heated",
      "title": "When it gets heated",
      "body": [
       "If voices rise, pause the debate. Strong feelings are fine, but thinking needs a calm head.",
       "Come back to it later and ask each person to say the other side’s best reason first."
      ],
      "tryThis": "Agree a family word that means “let’s pause and come back to this”."
     }
    ]
   },
   {
    "id": "ai",
    "title": "AI and kids",
    "minutes": 5,
    "lessons": [
     {
      "id": "ai-flick",
      "title": "What Flick does, and what it never does",
      "body": [
       "Flick scores how well children give reasons. It never gives them the answer, and it never decides who is right.",
       "A safety filter checks every message, and a trained grown-up reads anything it flags."
      ],
      "tryThis": "Ask your child what Flick said about their last reason."
     },
     {
      "id": "ai-check",
      "title": "An AI can be wrong",
      "body": [
       "AI tools sound sure of themselves even when they are wrong or make things up.",
       "Teach the same question Flicky uses: “How do you know that?”"
      ],
      "tryThis": "Look up one AI answer together and check it in a second place."
     },
     {
      "id": "ai-private",
      "title": "Keeping private things private",
      "body": [
       "Children should never type their full name, address, school or phone number into an AI tool or a chat.",
       "In Flicky, Flick hides these straight away. Other apps may not."
      ],
      "tryThis": "Agree together which details stay private, online and off."
     }
    ]
   }
  ]
 },
 "regions": {
  "gulf": {
   "zones": [
    "Asia/Dubai",
    "Asia/Qatar",
    "Asia/Bahrain",
    "Asia/Kuwait",
    "Asia/Muscat"
   ]
  },
  "sa": {
   "zones": [
    "Asia/Riyadh"
   ]
  }
 },
 "singleGender": {
  "options": [
   "boys",
   "girls"
  ],
  "regions": [
   "gulf",
   "sa"
  ]
 },
 "prayerTimes": {
  "source": "mock",
  "windowMinutes": 20,
  "bufferMinutes": 10,
  "zones": {
   "Asia/Dubai": {
    "fajr": "05:30",
    "dhuhr": "12:20",
    "asr": "15:20",
    "maghrib": "17:35",
    "isha": "18:55"
   },
   "Asia/Riyadh": {
    "fajr": "05:00",
    "dhuhr": "11:55",
    "asr": "14:55",
    "maghrib": "17:10",
    "isha": "18:40"
   },
   "Asia/Qatar": {
    "fajr": "04:50",
    "dhuhr": "11:30",
    "asr": "14:30",
    "maghrib": "16:45",
    "isha": "18:15"
   },
   "Asia/Kuwait": {
    "fajr": "04:55",
    "dhuhr": "11:40",
    "asr": "14:30",
    "maghrib": "16:50",
    "isha": "18:15"
   },
   "Asia/Bahrain": {
    "fajr": "04:45",
    "dhuhr": "11:25",
    "asr": "14:20",
    "maghrib": "16:45",
    "isha": "18:05"
   },
   "Asia/Muscat": {
    "fajr": "05:20",
    "dhuhr": "12:05",
    "asr": "15:05",
    "maghrib": "17:25",
    "isha": "18:45"
   },
   "Asia/Jakarta": {
    "fajr": "04:05",
    "dhuhr": "11:45",
    "asr": "15:10",
    "maghrib": "18:00",
    "isha": "19:15"
   }
  }
 },
 "billing": {
  "checkoutMinutes": 30,
  "retryDays": [
   1,
   3,
   5
  ],
  "pauseReminderDays": 7
 },
 "refunds": {
  "windowDays": 14,
  "firstPaymentAuto": true,
  "perYear": 1,
  "reasonMax": 500,
  "bankDays": [
   5,
   10
  ]
 },
 "privacy": {
  "coolingOffDays": 7,
  "exportLinkDays": 7,
  "answerDays": 30,
  "financeYears": 7,
  "safetyYears": 3
 },
 "security": {
  "stepUpMinutes": 10,
  "codeMinutes": 10
 },
 "consent": {
  "methods": [
   "card_check",
   "signed_form"
  ],
  "items": [
   "policy",
   "child_data",
   "sessions",
   "reports"
  ],
  "cardCheck": {
   "USD": 0.5
  },
  "reviewHours": 24
 },
 "contact": {
  "privacy": "privacy@meetflicky.com",
  "help": "help@meetflicky.com",
  "from": "hello@meetflicky.com",
  "replyHours": 3
 },
 "gifts": {
  "months": [
   1,
   3,
   6,
   12
  ],
  "maxChildren": 2,
  "validDays": 365,
  "refundDays": 14,
  "sendMaxDays": 90,
  "messageMax": 300,
  "nameMax": 40
 },
 "paymentMethods": {
  "card": {
   "regions": "*",
   "currencies": "*"
  },
  "apple_pay": {
   "regions": "*",
   "currencies": "*"
  },
  "mada": {
   "regions": [
    "sa"
   ],
   "currencies": [
    "SAR",
    "USD"
   ]
  },
  "tabby": {
   "regions": [
    "gulf",
    "sa"
   ],
   "currencies": [
    "AED",
    "SAR",
    "USD"
   ],
   "instalments": 4,
   "minMonths": 3
  }
 },
 "assistant": {
  "enabled": true,
  "pollSeconds": 5,
  "max": 3,
  "model": "claude-opus-5-5",
  "effort": "low",
  "maxTokens": 300,
  "timeoutMs": 4000,
  "order": [
   "upset",
   "spotlight",
   "quiet"
  ],
  "quiet": {
   "minutes": 3,
   "rounds": [
    "reason",
    "rethink"
   ]
  },
  "upset": {
   "feelingLines": 2,
   "quietAfterLossMinutes": 2,
   "flagKinds": [
    "distress",
    "selfHarm",
    "upset"
   ]
  },
  "spotlight": {
   "rubrics": [
    "changedMind",
    "steelman",
    "fairHearing",
    "rebuttal",
    "closing",
    "example"
   ],
   "withinMinutes": 3
  }
 },
 "supervision": {
  "maxRooms": 4,
  "pollSeconds": 5,
  "can": [
   "flag",
   "flagSeen",
   "pause",
   "ruleDispute",
   "end"
  ]
 },
 "summaries": {
  "strengthsMax": 2,
  "noteMax": 400,
  "sendHour": 9,
  "autoApprove": true,
  "strengths": [
   {
    "id": "changedMind",
    "label": "Changed their mind for a good reason"
   },
   {
    "id": "fairHearing",
    "label": "Gave the other side a fair hearing"
   },
   {
    "id": "steelman",
    "label": "Made the best case for the other side"
   },
   {
    "id": "example",
    "label": "Backed a reason with a real example"
   },
   {
    "id": "caught",
    "label": "Spotted the mistake in Flick’s argument"
   },
   {
    "id": "challenge",
    "label": "Questioned a call politely, with a reason"
   },
   {
    "id": "character",
    "label": "Earned a Character point"
   },
   {
    "id": "climbed",
    "label": "Moved up the Ladder"
   },
   {
    "id": "reason",
    "label": "Gave clear reasons"
   },
   {
    "id": "joinedIn",
    "label": "Joined in and picked a side"
   }
  ],
  "tryNext": [
   {
    "id": "speakUp",
    "label": "Share one idea early in the session"
   },
   {
    "id": "giveReason",
    "label": "Say “because…” after their answer"
   },
   {
    "id": "addExample",
    "label": "Add a real example to a reason"
   },
   {
    "id": "otherSide",
    "label": "Say the other side’s best point before answering it"
   },
   {
    "id": "askWhy",
    "label": "Ask a squad-mate “why do you think that?”"
   }
  ]
 },
 "quality": {
  "sessions": 8,
  "metrics": [
   {
    "id": "participation",
    "target": 0.8,
    "format": "percent",
    "label": "Everyone gets a say",
    "means": "Children who came and gave at least one reason."
   },
   {
    "id": "flagsInTime",
    "target": 0.95,
    "minutes": 2,
    "format": "percent",
    "label": "Safety flags seen in time",
    "means": "Flags you marked seen within {n} minutes."
   },
   {
    "id": "disputesRuled",
    "target": 0.9,
    "format": "percent",
    "label": "Challenges answered",
    "means": "Children’s challenges to Flick’s call that you ruled on."
   },
   {
    "id": "recapOnTime",
    "target": 0.9,
    "hours": 24,
    "format": "percent",
    "label": "Recaps on time",
    "means": "Recaps sent within {n} hours of the session."
   },
   {
    "id": "rating",
    "target": 4.5,
    "format": "stars",
    "label": "Parent rating",
    "means": "Average parent rating, out of 5."
   }
  ]
 },
 "training": {
  "passMark": 0.67,
  "certificatePrefix": "FL-C-"
 },
 "partners": {
  "kinds": {
   "school": {
    "commissionPct": 10,
    "months": 12
   },
   "tutoring": {
    "commissionPct": 15,
    "months": 6
   },
   "community": {
    "commissionPct": 10,
    "months": 3
   },
   "other": {
    "commissionPct": 5,
    "months": 3
   }
  },
  "maxDiscountPct": 50,
  "maxCommissionPct": 40,
  "minPayout": {
   "USD": 50
  },
  "payoutDay": 1
 },
 "tournaments": {
  "minEntrants": 2,
  "maxEntrants": 16
 },
 "schools": {
  "clubKit": {
   "minutes": 45,
   "groupSize": {
    "min": 6,
    "max": 12
   },
   "weeks": 6,
   "sections": [
    {
     "id": "contents",
     "title": "What’s in the kit",
     "items": [
      "A six-week plan with one question a week",
      "Promise cards to print for the group",
      "A script for each round",
      "A letter and consent form for parents",
      "Certificates to print"
     ]
    },
    {
     "id": "session",
     "title": "One club session",
     "items": [
      "5 min: read the promises and the question",
      "10 min: pick a side and say why",
      "10 min: vote for the best reasons",
      "10 min: rethink: who changed their mind?",
      "5 min: one thing we learned"
     ]
    },
    {
     "id": "safety",
     "title": "Keeping it safe",
     "items": [
      "Children use first names only",
      "A trained adult runs every session",
      "Tell the school’s safeguarding lead and Flicky about any worry"
     ]
    }
   ]
  }
 },
 "social": {
  "maxReasons": 3,
  "tag": "#Flicky"
 },
 "analytics": {
  "minGroup": 3
 }
});

const day = 864e5;
const now = Date.now();

/* The core records every app shares. */
M.base = () => ({
  version: 1,
  users: {
    u_wei: { id: 'u_wei', role: 'parent', firstName: 'Wei', lastName: 'Chen', email: 'wei.chen@family.example', familyId: 'fam_chen', language: 'en', tz: 'Asia/Dubai', twoFactor: false, notify: { reports: true, reminders: true, safety: true, news: false } },
    u_grace: { id: 'u_grace', role: 'facilitator', firstName: 'Grace', lastName: 'Okafor', email: 'grace@flicky.example', language: 'en', tz: 'Asia/Dubai', twoFactor: true },
    u_amara: { id: 'u_amara', role: 'facilitator', firstName: 'Amara', lastName: 'Diallo', email: 'amara@flicky.example', language: 'fr', tz: 'Europe/Paris', twoFactor: true },
    u_owner: { id: 'u_owner', role: 'admin', staffRole: 'owner', firstName: 'Sam', lastName: 'Rivera', email: 'owner@flicky.example', language: 'en', tz: 'Asia/Dubai', twoFactor: true },
    u_safe: { id: 'u_safe', role: 'admin', staffRole: 'safeguarding', firstName: 'Dana', lastName: 'Mensah', email: 'safety@flicky.example', language: 'en', tz: 'Asia/Dubai', twoFactor: true },
    u_support: { id: 'u_support', role: 'admin', staffRole: 'support', firstName: 'Lena', lastName: 'Hart', email: 'support@flicky.example', language: 'en', tz: 'Europe/London', twoFactor: true },
    u_finance: { id: 'u_finance', role: 'admin', staffRole: 'finance', firstName: 'Omar', lastName: 'Faris', email: 'finance@flicky.example', language: 'ar', tz: 'Asia/Dubai', twoFactor: true },
    u_prog: { id: 'u_prog', role: 'admin', staffRole: 'programme', firstName: 'Mei', lastName: 'Tan', email: 'programme@flicky.example', language: 'en', tz: 'Asia/Singapore', twoFactor: true },
    u_school: { id: 'u_school', role: 'school', firstName: 'Nadia', lastName: 'Karim', email: 'clubs@harbourview.example', schoolId: 'sch_harbour', language: 'en', tz: 'Asia/Dubai', twoFactor: false },
  },
  families: {
    fam_chen: { id: 'fam_chen', guardians: ['u_wei'], plan: 'squadlive', status: 'active', currency: 'USD', since: now - 70 * day, trialEnds: now - 69 * day, nextPay: null, code: '246810', consent: { version: '2.0', at: now - 70 * day, by: 'u_wei', method: 'email_link' }, hasMethod: true },
  },
  children: {
    c_maya: { id: 'c_maya', familyId: 'fam_chen', firstName: 'Maya', age: 10, ageBand: '8-10', language: 'en', colour: '#ff8fb1', world: 'detective', costume: 'detective', xp: 1240, streak: 6, logic: 72, character: 79, week: 7, practiced: 2, squadId: 'orion', likes: [], promised: [0, 1, 2, 3], look: 'bright', sound: true },
    c_leo: { id: 'c_leo', familyId: 'fam_chen', firstName: 'Leo', age: 13, ageBand: '11-13', language: 'en', colour: '#7fb2ff', world: 'club', costume: 'club', xp: 860, streak: 3, logic: 64, character: 70, week: 4, practiced: 1, squadId: 'vega', likes: [], promised: [0, 1, 2, 3], look: 'cool', sound: true },
  },
  squads: {
    orion: { id: 'orion', name: 'Orion', colour: '#ff7a59', ageBand: '8-10', type: 'squadlive', tz: 'Asia/Dubai', language: 'en', days: [1, 3], time: '16:00', facilitatorId: 'u_grace', max: 10, gender: 'mixed' },
    kestra: { id: 'kestra', name: 'Kestra', colour: '#22b36b', ageBand: '8-10', type: 'squadlive', tz: 'Asia/Dubai', language: 'en', days: [2, 4], time: '17:00', facilitatorId: 'u_amara', max: 10, gender: 'mixed' },
    pip: { id: 'pip', name: 'Pip', colour: '#3d7bff', ageBand: '8-10', type: 'playground', tz: 'Asia/Dubai', language: 'en', days: [3, 6], time: '16:30', facilitatorId: null, max: 12, gender: 'mixed' },
    vega: { id: 'vega', name: 'Vega', colour: '#3d7bff', ageBand: '11-13', type: 'playground', tz: 'Asia/Dubai', language: 'en', days: [2, 4], time: '17:00', facilitatorId: null, max: 12, gender: 'mixed' },
    lumen: { id: 'lumen', name: 'Lumen', colour: '#9b6dff', ageBand: '11-13', type: 'squadlive', tz: 'Europe/Paris', language: 'fr', days: [1, 4], time: '18:30', facilitatorId: 'u_amara', max: 10, gender: 'mixed' },
    atlas: { id: 'atlas', name: 'Atlas', colour: '#ff7a59', ageBand: '14-16', type: 'squadlive', tz: 'Asia/Dubai', language: 'ar', days: [3, 6], time: '17:00', facilitatorId: 'u_grace', max: 10, gender: 'mixed' },
  },
  schools: {
    sch_harbour: { id: 'sch_harbour', name: 'Harbourview Academy (made up)', city: 'Dubai', contactId: 'u_school', classes: 2, pilot: true },
  },
  codeTries: {},
  sessionResults: {},
  outbox: [],
});

/* Made-up squad-mates from other families. Other children see their first name and avatar only. */
M.seed('core-mates', db => {
  const mates = {
    orion: [['Kavya', 9, '#8edb4f', 'creatures'], ['Aiko', 10, '#c79bff', 'club'], ['Hugo', 10, '#7fb2ff', 'show'], ['Bea', 9, '#ffc93c', 'trial'], ['Tariq', 10, '#ff9f6b', 'creatures']],
    kestra: [['Ines', 9, '#ffc93c', 'club'], ['Sami', 10, '#ff9f6b', 'show'], ['Lou', 8, '#9be6c0', 'creatures'], ['Noor', 10, '#c79bff', 'detective']],
    pip: [['Mila', 9, '#ff8fb1', 'club'], ['Theo', 8, '#8edb4f', 'creatures']],
    vega: [['Ravi', 12, '#7fb2ff', 'club'], ['Elena', 13, '#ff8fb1', 'detective'], ['Jonah', 12, '#ffc93c', 'show'], ['Yuki', 13, '#9be6c0', 'trial']],
    lumen: [['Leila', 12, '#ff9f6b', 'club'], ['Sam', 11, '#8edb4f', 'trial'], ['Kai', 13, '#c79bff', 'detective']],
    atlas: [['Zara', 15, '#ffc93c', 'club'], ['Omar', 14, '#7fb2ff', 'trial'], ['Ana', 15, '#ff8fb1', 'show'], ['Finn', 16, '#9be6c0', 'detective'], ['Ivy', 14, '#c79bff', 'creatures']],
  };
  let n = 0;
  for (const [squadId, list] of Object.entries(mates)) for (const [firstName, age, colour, world] of list) {
    const fam = `fam_m${++n}`, id = `c_m${n}`;
    db.families[fam] = { id: fam, guardians: [], plan: db.squads[squadId].type, status: 'active', currency: 'USD', since: now - 60 * day, code: null, consent: { version: '2.1', at: now - 60 * day, method: 'email_link' } };
    const band = db.squads[squadId].ageBand;
    db.children[id] = { id, familyId: fam, firstName, age, ageBand: band, language: db.squads[squadId].language, colour, world, costume: world, xp: 400 + n * 37, streak: n % 5, logic: 50 + (n * 7) % 40, character: 55 + (n * 11) % 40, week: 7, practiced: 0, squadId, likes: [], promised: [0, 1, 2, 3], online: n % 3 !== 0, kudos: n % 9 };
  }
  /* The Ladder of each squad, shared by every app: db.ladder[squadId] = { childId: step }, 1 = top. A child with no step
     is new to the Ladder and starts at the bottom. The live session reads this when it opens and writes it back when it
     ends (db.ladderAt[squadId] = when). */
  db.ladder = db.ladder || {};
  db.ladder.orion = { c_m1: 1, c_m2: 2, c_m4: 3, c_maya: 4, c_m3: 5, c_m5: 6 };
  db.ladder.vega = { c_m12: 1, c_m13: 2, c_m14: 3, c_leo: 4, c_m15: 5 };
  db.ladderAt = db.ladderAt || {};
});
})();
