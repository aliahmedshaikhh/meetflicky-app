# Student app API (`student/`, mock in `mock/student.js`)

The student app is for a signed-in **child** (`F.boot({ app: 'student', roles: ['child'] })`, sign-in at
`../onboarding/#signin-kid`). It also uses core functions: `profile.get`, `profile.update` (`colour`, `world`, `costume`,
`look`, `sound`, `language`), `squads.get`, `squads.members`, `children.update` (see "Stopgap" below), `auth.signOut`,
and the core session-result functions `sessions.lastResult(childId)` and `sessions.claimResult(childId)` (the result is
saved by the Ladder, see `docs/api/ladder.md`).

All functions return Promises and throw `Flicky.ApiError` codes: `signed_out`, `forbidden`, `not_found`, `invalid`
(with `field`). Content (puzzle text, badge names, sticker names, goals, questions) comes back **already in the child's
language**, as the real server will send it; the mock does that with `F.L`, so the page loads `i18n/<lang>/student.js`.

Privacy rule for every function here: other children appear as `M.childView` (id, firstName, colour, world,
kudos): the first name only (first word, trimmed, never a surname) and the avatar. The app shows them with `F.mateName(m)`.
The old made-up names were retired on 11 Dec 2026 (DECISIONS.md).

## Practice

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `practice.modes()` | child | – | `{ modes: [{ id, em, colour, name, desc, count }], practiced, goal, streak }` | Daily practice (`config.practice`): `practiced` = puzzles solved today (server day in the family's time zone), capped at `goal` = `config.practice.puzzlesPerDay`. `streak` = days in a row with at least one solved puzzle (0 after a missed day). |
| `practice.puzzles(mode)` | child | mode id | `{ mode, em, name, puzzles: [{ id, q, options[] }] }` | **No answers, hints or explanations in the output.** `invalid` (field `mode`) for unknown modes. Later: pick puzzles by age and history. |
| `practice.answer(puzzleId, choice)` | child | puzzle id, option index | wrong: `{ right:false, hint }`; right: `{ right:true, why, xp, xpTotal, practiced, goal, streak }` | Checks the answer server-side. XP from `config.xp`: `puzzleFirstTry` when right first time today, `puzzleRetry` after a wrong try, 0 when already solved today. Adds to the child's XP, today's count and the practice streak. `not_found` for unknown puzzles; `invalid` (field `choice`) for a bad index. Rate-limit per child. |
| `practice.badges()` | child | – | `[{ id, em, colour, name, how, have, need }]` | Badges are thinking habits from `config.badges` (First example, 5 sessions in a row, Brave mind-change, Fair listener, Caught Flick); `need` = `rule.count`. Progress counts a claimed, non-practice live result once, by `rule.kind`: `example`, `sessionsInARow`, `changedMind`, `character` (`characterPoints[rule.point]`), `caught`. |
| `practice.stickers()` | child | – | `{ kinds: [{ id, em, name }], received: [{ id, sticker, at, from: { id, firstName, colour, world } }] }` | Only stickers sent **to** this child, newest first, max 20. Senders by first name only. |
| `practice.sendSticker(toChildId, stickerId)` | child | squad-mate id, sticker kind | `{ sent:true }` or `{ sent:true, again:true }` (already sent today) | `forbidden` unless both children are in the same squad and it is not yourself. `invalid` (field `sticker`) for unknown kinds. One of each kind per mate per day. Later: facilitator can see/mute stickers. |
| `practice.goals()` | child | – | `{ mine: { text, done, target } \| null, squad: { text, done, target, reward, trend[] } \| null, promises[] }` | Squad goal and Character trend are squad-wide numbers, no names. Set by the facilitator (Phase 2). |

## Sessions

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `sessions.upcoming(childId?)` (core, `mock/live.js`) | child (self) or parent (own child) | optional child id | `[{ id, at, minutes, squadId, week, first, question \| null, holiday, skipped, demo }]` | Built from the squad's `days`/`time`/`tz`, skipping `config.holidays`. `id` is the live session id to pass to `live.join()`. `question` only on the next session and never on the first. `[]` with no squad. Prototype: a demo session (`Flicky.mock.demoSession`) comes first. |
| `sessions.ladder(squadId)` | child in that squad, parent with a child in it, facilitator, admin | squad id | `[{ ...childView, step: 1\|2\|…\|null }]` | `forbidden` otherwise. One step per child (1 = top; `null` before their first session). The backend writes `db.ladder` when a live session ends; the mock also takes the newest counted live result (`ladder`, after `db.ladderAt`). Practice results never move the Ladder. Replaces `sessions.rows`. |
| `sessions.history(childId?)` | child (self) or parent (own child) | optional child id | `{ weeks: [{ week, question, logic, character, step }], best: [{ week, text, votes }], attended: [{ at, came }] }` | Own child only. `best` is the child's own words, only ever shown to that child and their family. |

## The home page and live sessions

- The next session card reads `sessions.upcoming()`. The room opens 15 minutes before the start
  (`config.live.opensMinutesBefore`, default 15). When it is open the card shows **Join**, which opens
  `ladder/?session=<id>&from=student`. Before that it shows when the room opens, in the child's own time zone, and
  "Practise while you wait" (`ladder/?practice=1&from=student`). The page re-checks every minute, so Join appears on time.
- The recap (`#recap`) reads `sessions.lastResult()`. A live result (`live: true`) shows the step moved
  (`stepFrom` → `stepTo`), Sparks earned, Face-offs (mates by first name only), the child's own Character points, whether
  they changed their mind, and the squad's Ladder now (`ladder`, first names). A practice result says the Ladder doesn't
  count. Then it calls `sessions.claimRecap()` once.
- Badge progress counts a claimed live result once (see `practice.badges`); practice results never count.
- Pages: Home, My Season (`#progress`, was `#journey`: XP level, the 12-week Season path from `config.season.weeks`, my
  step each week, Logic and Character), Practice (daily practice and streak), Squad (the Ladder, promises, stickers),
  Badges, Me.

## Safety

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `safety.childReport({ category, text, sessionId?, aboutId?, key? })` | child | category `unkind`\|`private`\|`upset`\|`other` (keys of `config.flick.safety.childCategories`), optional text ≤ 400 chars; from the live 🚩 also `sessionId`, `aboutId` (a squad-mate's id: same squad, not yourself) and `key` (idempotency: the same key returns the same `ref`) | `{ ref: 'FL-S-1234', received:true }` | Adds a record to the safety queue (`source:'child'`, `status:'open'`, `childIds:[self]`, `squadId`, `quotes` = the child's text) seen by the safeguarding team and the squad's facilitator, never by other children or other families. Phase 3 adds `priority` (from `config.flick.safety.childCategories`; `upset` is urgent), `severity` (`high` for urgent and high), `sessionId`, `aboutIds`, and the squad-mate in `childIds`. `invalid` (field `category`) when none picked. Audit-logged. Must alert a human the same day; rate-limit but never silently drop. |

## Recap claiming (review fix: XP was awarded twice)

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `sessions.claimRecap(childId?)` | child (self only) | – | `{ claimed:true, xp, again, xpTotal }` or `null` (no result) | Marks the last result claimed and awards `config.xp.recapBase + earned × config.xp.recapPerZap` **once** (practice: 0). A second call returns `again:true` and awards nothing. A result already `claimed` by the old `claimResult` is treated as awarded. The app no longer sends XP with `children.update`; the backend should drop `xp` from the fields a child may update. |

## Phases 5–7: the children's side (student app)

Mock: `mock/student.js`. All functions return Promises and throw `Flicky.ApiError` (`signed_out`, `forbidden`,
`not_found`, `invalid` with `field`). Text content comes back in the child's language. Other children appear by
first name and avatar only. **The server decides every score and XP; the browser never sends one** (extra fields such as `score`
or `xp` are ignored).

### Config keys (new)

| Key | Shape | Notes |
| --- | --- | --- |
| `levels` | `[name]` | Level names in order, one level per `xp.perLevel` XP. |
| `kidsView.simpleBands` | `['8-10']` | Age bands that see one currency (⭐ = XP) and no Logic / Character numbers. |
| `questionVote` | `{ closeDay, closeTime, options, bank: { <ageBand>: [questionKey] } }` | Weekly close: `closeDay` (0 = Sunday) at `closeTime` in the squad's time zone. `bank` seeds shortlists (keys are the English question text, the question-bank key used by `db.squadQuestion`). |
| `reasoningCheck` | `{ checks: [{ week, from, to }], parts: [{ id, name }], items: { <ageBand>: [{ id, part, q, o[], a }] } }` | `items[].a` is **server-only**. |
| `detectiveCases` | `{ xpPerPoint, points: { trust, link, verdict, best }, bank: [{ id, bands[], title, story, claims[{id,text}], clues[{id,text,trust,points,why}], answer, best, explain }] }` | `trust`, `points`, `why`, `answer`, `best`, `explain` are **server-only** until the child submits. |
| `certificate` | `{ bands, sessions, logic, character, checkGain }` | All must be met. `checkGain` = week-12 check score − week-1 score. |
| `juniors` | `{ bands, minSessions, helpsBands, hoursPerMonth, whyMax, strengths[] }` | Junior facilitator programme. |

Reads H1's keys: `seasons`, `places`, `fallacies`, `catchup.days`. **`config.get` must strip server-only keys**
(`reasoningCheck.items[].a`, `detectiveCases.bank[]` answers; today the mock sends all config to the browser).

### Data

- `questionShortlist[squadId] = { week, options: [key], closesAt, closed, winner?, closedAt? }`
- `questionVotes[squadId][childId] = key` (never returned to any child)
- `squadQuestion[squadId] = { key, text, week, at }` (written when a vote closes; `text` = the English key)
- `reasoningChecks[childId] = [{ week, score, outOf, parts: { <partId>: { got, of } }, at }]`
- `caseResults[childId]['<caseId>@<weekNo>'] = { points, max, xp, marks, verdictRight, bestRight, at }`
- `certificates[childId] = { ref: 'FL-C-1234', at }`
- `juniorApplications = [{ id, ref: 'FL-J-1234', key, childId, familyId, squadId, at, why, strengths[], status, parentApproval: { status, at, by }, staff: { status, at, by, note } }]`;
  `status`: `pending_parent` → `pending_staff` → `approved` | `declined` (or `withdrawn`).
- Read, written by H1: `seasonStandings[seasonId] = { squads, cities, countries }` (each `{ id: points }` or `[{ id, points }]`),
  `fallacyCards[childId] = [{ id, at, sessionId }]`, `highlights[sessionId] = [{ feedId, firstName, text, rubric, … }]`,
  `attendance[sessionId][childId] = { attended }`, and (proposed) `catchups[childId][sessionId] = { at }` and
  `debateTurns[childId] = [{ sessionId, at, kind: 'opening'|'rebuttal'|'closing', question, text }]`.

### Functions

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `questions.shortlist(squadId)` | child in that squad | squad id | `{ squadId, week, options: [{ key, text }], closesAt, closed, tz, myVote, winner }` or `null` | `forbidden` for another squad. Closes the vote if `closesAt` has passed (real backend: a scheduled job). |
| `questions.vote(key)` | child | a key on the shortlist | `{ myVote, changed }` | One vote per child, replaced on a second vote, until close. `invalid` (field `key`) off the list; `invalid` (field `closed`) after close. |
| `questions.result(squadId)` | child in that squad | squad id | open: `{ closed:false, total, closesAt }`; closed: `{ closed:true, total, options: [{ key, text, votes }], winner }` | **Counts only, never who voted what.** Winner: most votes; a tie goes to the earlier option; no votes → the first. Closing writes `db.squadQuestion[squadId]`, which the live room reads. |
| `reasoning.status()` | child | – | `{ due: { week, items: [{ id, q, options }] } \| null, done: [{ week, at }] }` | Due when the child's week is inside a `checks[]` window and that week isn't done. Items by age band, **no answers**. |
| `reasoning.submit({ week, answers: { itemId: optionIndex } })` | child | | `{ week, score, outOf, at, parts: [{ id, name, got, of }], compare, again? }` | Scored on the server. `invalid` (field `week`) when not open, (field `answers`) unless every item is answered. One per week: a repeat returns the first result with `again:true`. Audit-logged. The app shows strengths and growth in words, no marks. |
| `reasoning.results(childId?)` | child (self), parent (own child) | | `{ checks: [{ week, score, outOf, at, parts[] }], compare: { from: { week, score, outOf }, to: {…}, change, parts: [{ id, name, from, to, of }] } \| null }` | **For the parent report (H4):** `compare` is null until both the week-1 and week-12 checks exist. |
| `seasons.mine(childId?)` | child, parent (own child) | | `{ id, name, started, from, to, weeks, week, finale: { at, timed } \| null, tz, squad: { id, name, rank, of, points } \| null, top: [{ rank, name, points, mine }], places: [{ kind:'city'\|'country', name, rank, of, points }] }` or `null` | The season running now, else the next one. Squad names only, no children. City/country from the squad, else `config.places[squad.tz]`. |
| `fallacies.collection()` | child | | `[{ id, have:true, em, kidName, name, example, count, at }` or `{ id, have:false, em, hint }]` | Locked cards never include the name or example; `hint` = config `hint`, else the grown-up name. `[]` when `config.fallacies` is absent. |
| `highlights.recent(childId?)` | child, parent (own child) | | `[{ sessionId, at, items: [{ firstName, mine, text, rubric }] }]` (max 2 sessions, 5 items) | Own squad, sessions in the last 7 days. Only first name, `mine`, text and rubric leave the server. |
| `sessions.missed()` | child | | `[{ id, at, done }]` newest first | Sessions in the last `config.catchup.days` the child missed (room attendance first, then history). The app links `../ladder/?catchup=<id>&from=student`. `done` from `db.catchups`. |
| `sessions.history()` (changed) | child, parent | | `attended: [{ id, at, came }]` | Adds the session `id`; the room's attendance record wins over the history. |
| `sessions.claimRecap(childId?)` | child (self) | | `{ claimed, xp, again, xpTotal }` | Awards recap XP once (see above). |
| `cases.current()` | child | | `{ id, week, title, story, claims: [{ id, text }], clues: [{ id, text }], done: result \| null }` or `null` | One case per week for the child's age band, rotating through the bank. No answers until solved. |
| `cases.submit({ caseId, trust: { clueId: 'solid'\|'shaky' }, links: { clueId: claimId\|'none' }, verdict, best })` | child | | `{ points, max, xp, xpTotal, verdict: { right, answer, text }, best: { right, id }, explain, clues: [{ id, trust, points, why, rightTrust, rightLink }], again? }` | Every clue weighed and linked, one verdict, one strongest clue (`invalid` with field otherwise). Points from config; XP = points × `xpPerPoint`, added once. One go per case per week. |
| `teens.certificate()` | child aged 14–16 | | `{ requirements: [{ id: 'sessions'\|'logic'\|'character'\|'check', need, have, met }], earned, ref, at, firstName }` | `forbidden` outside `certificate.bands`. When every requirement is met the server records it once (`FL-C-` ref, audit-logged). `check.have` is null until both checks exist. |
| `teens.portfolio()` | child aged 14–16 | | `{ firstName, squad, best: [{ week, text, votes }], turns: [{ at, kind, question, text }], check, certificate }` | **The teen's own words only**: never other children's words or names. The app builds the downloadable HTML in the browser, escaping every value. |
| `juniors.apply({ why, strengths[], agree, key })` | child aged 14–16 | | application (`status:'pending_parent'`) | `forbidden` outside `juniors.bands`; `invalid` fields: `sessions` (fewer than `minSessions`), `why` (under 5 words; trimmed to `whyMax`), `strengths` (none from the config list), `agree`. One open application per child: a repeat returns it with `again:true`. Audit-logged. |
| `juniors.list()` | child (own), parent (family's) | | `[application]` | |
| `juniors.parentDecide(applicationId, approve)` | parent of that child | | application | `forbidden` for other families. Yes → `pending_staff` (the portal decides); no → `declined`. Only from `pending_parent`; a repeat returns it with `again:true`. Audit-logged. |

Prototype only (not API): `Flicky.mock.closeVote(squadId)`, `Flicky.mock.openCheck(childId, week)`.

### Screens (student app)

- Home shows one "next thing" card, most useful first: thinking check due → question vote not yet cast → a missed
  session to catch up → this week's case. Then a small season tile.
- `#vote`, `#check`, `#season` (from Squad), `#cards` (from Badges), `#case` (from Practice), `#teens` and `#juniors`
  (from Me, ages 14–16 only). Squad also shows "Best reasons this week" and "Missed a session?" with catch-up links.
- Ages 8–10 (`config.kidsView.simpleBands`): XP is shown as ⭐ (the one currency); the ⚡ numbers stay inside the live
  room only; Logic and Character show a word ("Growing ↑" / "Steady") and the trend line, no numbers; season points hidden.

## Prototype-only (not API)

The Me page's `.proto-bar` (shown only when `Flicky.mock` exists) switches between the demo children with
`auth.mockAs`, resets the mock with `Flicky.mock.reset()`, and has **Start a demo session now**
(`Flicky.mock.demoSession(squadId, { inMinutes: 1, minutes: 8 })`, then reload) so the Join button can be tried. It also has **Play as a demo teen (15)** (`c_m19`, squad Atlas), **Open the week-12 thinking check** and **Close the question vote now**.

## Later phases

- Flick AI picks practice puzzles. (Live scoring by Flick is in docs/api/flick.md.)
- Voice input stays off (`config.features.voiceInput`) until a safe speech service is chosen.
