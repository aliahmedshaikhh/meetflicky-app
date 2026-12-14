# Facilitator app API (`facilitator/`)

Functions the facilitator app calls beyond the core (`auth.*`, `config.get`, `profile.get`, `children.get`).
Mock implementation: `mock/facilitator.js`. Every function returns a Promise and throws `Flicky.ApiError`
(`signed_out`, `forbidden`, `not_found`, `invalid` with `field`, `unavailable`).

**Who may call:** unless stated otherwise, only `role: 'facilitator'`, and only for squads where
`squad.facilitatorId === caller.userId`. The backend must enforce this on every call (row-level security), not trust ids
from the client. Children of the caller's own squads may be returned with first names; other squads are refused
(`forbidden`). Nothing returned here is visible to other families.

Times are epoch milliseconds (UTC). The app formats them in the facilitator's `profile.tz`.
Session ids are `<squadId>_<YYYY-MM-DD>` (date in the squad's own time zone), the same ids `live.join()` takes
(`M.sessionId(squadId, startsAt)` in `mock/live.js`). The prototype adds `<squadId>_demo` for a demo session.

Content (case questions, training module titles, notes, transcript lines) is returned as data, not translated by the
app. The backend should serve the question bank in the squad's language and training in the facilitator's language.

## Sign-in (core functions, as used here)

`auth.emailLink(email)` → `auth.verifyLink(token)` → `{ needs2fa, challenge }` → `auth.verify2fa(challenge, code)` (the one-time challenge from the link, never a user id).
Facilitators always have two-step sign-in on. The app signs out any session whose role is not `facilitator`.
Prototype only: `auth.mockAs('facilitator')`, and the mock returns `mockToken` so the prototype can "open" the email.
SSO buttons show only when `config.features.ssoGoogle` / `ssoApple` are true.

## facilitator.*

| Function | Input | Output | Backend must check / notes |
| --- | --- | --- | --- |
| `today()` | – | `{ next: Session\|null, sessions: Session[] (yesterday-noon … +8 days), attention: Attention[], stats: { sessions, children, rating, ratings }, pendingRecaps }` | `rating` = mean of parent ratings for this facilitator (1 decimal), `null` if none. `children` = members of the caller's squads. |
| `squads()` | – | `Squad[]` with `next`, `attendancePct`, `members: [{ id, firstName, colour }]` | Own squads only. |
| `squad(squadId)` | squad id | `Squad` with `past: [{ id, start, demo }]` and `members: [{ id, firstName, colour, step, charge, att: (0\|1\|null)[], hist: [{ reason, ex, ch }] }]` (`step`: Ladder step, 1 = top; `ch`: Character points that week) | `forbidden` for other squads. `row` is the shared seating (`db.rows`, the same the children see). `past` = the squad's last finished sessions (up to 8, oldest first); `att[i]` is the attendance on record for `past[i]` before live sessions (`null` = none). The app asks `live.attendance(past[i].id)` and uses it where it exists. `hist` one entry per week so far. |
| `child(childId)` | child id | `{ id, firstName, age, colour, squad: Squad, step, charge, hist, att, past, steps: [{ w, step }], parentNotes: string[], notes: [{ id, at, text, byName }] }` | Only the child's own facilitator (and safeguarding staff). `parentNotes` = what the parent chose to share. Never return `likes`, religion or family details. |
| `saveNote(childId, text)` | text 1–2000 chars | `{ id, at, text, byName }` | Private note: facilitators of that squad and the safety team only; never shown to parents. `invalid` (field `text`) when empty or too long. |
| `schedule({ from, days })` | from (ms), days (default 7) | `{ sessions: Session[], requests: Request[], availability: number[] }` | |
| `setAvailability(days)` | weekday numbers 0 (Sun) – 6 | `number[]` | `invalid` (field `days`) for anything else. |
| `requestCover({ sessionId, kind, reason })` | `kind: 'cover'\|'swap'`, `reason: 'unwell'\|'family'\|'training'\|'other'` | `{ id, squadId, start, kind, status: 'waiting' }` | Upcoming (not open, not demo) sessions of own squads only; one request per session. The reason is visible to the scheduling team only. Audited. |
| `training()` | – | `{ level, target, since, safetyRenews, modules: [{ id, title, minutes, renewYearly?, withCoach?, status: 'done'\|'now'\|'todo', progress }], practice: { at, minutes, coach, others, joinOpensMinutes } }` | |
| `completeModule(moduleId)` | module id | same as `training()` | The real backend marks a module done from the course player (and the coach for the live assessment), not from a button. |

`Session`: `{ id, squadId, squad: { name, colour, ageBand }, start, opensAt, minutes, mode: 'video'\|'text', question, children, status: 'upcoming'\|'open'\|'done', demo, request: { id, kind, status }\|null }` — `minutes`/`mode` come from `config.plans[squad.type]`. `open` = the room is open (from `opensAt`, 15 minutes before the start, until the session ends); `done` = ended (a recap exists) or past. Sessions come from the shared schedule (`M.slots`), so holidays are skipped. `today().next` is the first open session (a demo first), else the next upcoming one.

`Squad`: `{ id, name, colour, ageBand, type, tz, language, days, time, max, minutes, mode, week, weeks, slots: number[] }`.
Every child has one Ladder step (`step`, 1 = top) from `db.ladder[squadId]`; a child not on it yet is one below the
bottom. `slots` = starts of the next 7 days' sessions.

`Attention` items: `{ type: 'absent', childId, firstName, colour, squadId, squadName, missed }` (missed the last 2+ and no
message sent in 7 days), `{ type: 'followUp', safetyId, ref, squadName, at, childNames, childId, childName }`,
`{ type: 'recap', recapId, squadName, date }`, `{ type: 'reportSent', ref, at }` (open reports from the last 24 h).

## Live console (Phase 2): the shared room

The old `sessions.start/live/current/act/recentLines` mock is gone. The console is a view of the session's room, the same
room the children join (API-CONTRACT.md, "Live sessions"; `mock/live-engine.js`, `mock/live.js`). The app calls:

| Call | Used for |
| --- | --- |
| `live.join(sessionId)` → Room | "Open room" (Today, Live). Allowed from `opensAt`. The facilitator's view has every child's first name, `online`, `late`, `mic`, `muted`, `paused`, `hand`, `charge`, `step`, `startStep`, `side`, `roundSparks`, `character {honesty, fairness, humility, kindness}`, `tries`, `changedMind`, `faceoffQueue`, the full `feed` (reasons with Flick's `rubric`, `judge`, `points` (Sparks), and `original` when the safety filter hid or trimmed a line), `catch`, `disputes`, `faceoff` (with `votes`), `spotlight`, `flags`, `maxDrop`. |
| `room.send({ type: 'start' })` | "Start session" (waiting room). |
| `room.send({ type: 'nextRound' })` | "Next round" (disabled while a Face-off runs). On the last round the button ends the session instead (with a confirm). |
| `room.send({ type: 'end' })` | "End" (with a confirm). |
| `room.send({ type: 'spotlight', feedId })` | Spotlight a reason in the feed (again to turn it off). |
| `room.send({ type: 'character', childId, point })` | Character point (`point` ∈ `config.character.points[].id`: honesty, fairness, humility, kindness). One tap from the child card, then a picker of the four with what each means. Feed `{ kind: 'character', childId, point, by }`. |
| `room.send({ type: 'remove', childId })` | Remove a child from the session (with a confirm). **Needs Core:** the engine has no `remove` yet; until it does the console mutes and pauses the child and says so. |
| `room.send({ type: 'mute' \| 'pause', childId, on })` | Mute / pause a child (a paused child can watch but every command is refused with `locked`). |
| `room.send({ type: 'giveFloor', childId })` | "Give the floor" (raised hands queue, child card, Flick's suggestions). |
| `room.send({ type: 'startFaceoff', challenger, defender })` | Face-off. The room queues pairs in round 1 (`faceoffQueue`, two children on opposite sides who each reached `config.scoring.faceoffAt` Sparks, event `queued`); the console offers them in round 2 (`faceoff`), the only round where the command works. |
| `room.send({ type: 'closeVote' })` | "Close the vote". |
| `room.send({ type: 'flag', childId, reportRef })` | After `safety.report` from the console: one flag per child in the report. |
| `room.on('state' \| 'event' \| 'status')` | Redraws; toasts for `moved` (up only), `queued`, `faceoffResult`, `character` from Flick; the hands queue from `hand` / `floor`; `ended` → recap screen. `status: 'reconnecting'` shows a banner and disables every room control until `online`. |
| `media.connect(sessionId)` | The facilitator's own tile: mic toggle (`setMic`), camera toggle (`setCam`, only when `available`, i.e. `config.features.video`). Children's tiles show the room's `mic` / `muted` and their colour; their cameras are off. |
| `live.attendance(sessionId)` | Attendance dots on the squad and child screens for finished sessions (`past`). |

Flick's suggestions are worked out in the browser from the room state, one at a time (a queued Face-off in round 2; a Humility point
for a child who changed their mind in Rethink; a feeling with no reason yet; a child with no reason 45 s into a round). Phase 3
adds Catch Flick, safety flags and challenges above them (below).

**Times** are shown in the facilitator's own zone (`profile.tz`, labelled on Today and Schedule) with the shared
`Flicky.i18n.fmt.clock`. **Session end while writing a safety report:** the console never navigates away from an unsent
report; the draft is kept (also when the room has gone) and the done screen offers "Write recaps". **Assistant:** never
suggests the floor or a spotlight for a child with an open flag or a hidden line in this session. **Plans:** the
facilitated plan's mode reads "voice (video coming)" while `config.features.video` is off.

**One-tap safety.** "⚑" on a child or on a feed line opens the safety wizard with that child picked and the quoted
line(s) ticked, from the room feed's last 2 minutes (children's reasons). The report goes through `safety.report` as
before (with `sessionId`); then the console sends `flag` to the room. Never send the feed anywhere else.

**When the room ends** the host runs `M.liveHooks`. This app's hook (`mock/facilitator.js`) writes the recap draft from
the room's results: one row per child `{ childId, attended, late, minutes, reasons, earned, quality, example,
changedMind, stepBefore, stepAfter, logic, character: { honesty, fairness, humility, kindness }, note: null, checked: false }`
(`quality`: strong with an example, good with a reason, else getting there; `character` from the room's
`characterPoints`), plus the Ladder history (`facProgress.steps`) for the child's chart. The recap has `sessionId`, `date` (the start), `endedAt`, `question`. The real backend does this on the server
when a session ends. Prototype only: when a child's tab hosted the room (this file isn't loaded there), the facilitator
mock picks the ended room up from `localStorage 'flicky-live:<id>'` before it reads recaps.

The Ladder: steps are read from the shared `db.ladder[squadId]` (`1` = top), which the room writes when a session ends.
`facProgress.step` is history only.

Prototype: the Today screen has "Start a demo session now" (`Flicky.mock.demoSession('orion', { inMinutes: 1, minutes: 8 })`),
which adds `orion_demo` (status `open`) to Today and the schedule.

## Flick in the console (Phase 3)

See `docs/api/flick.md` for how Flick judges and filters.

- **Flick's call on every line:** the feed shows `rubric` as "Flick: <label>" (label and `means` from
  `config.flick.rubric`), a 🔒 pill when private details were trimmed, and the challenge status. A hidden line shows its
  `original`, marked "Hidden from children". Spotlight is off for hidden lines. Safety reports quote `original`.
- **Safety flags** (`state.flags`, top of the control column): Flick's flags and children's 🚩, open ones, most urgent
  first (`urgent` → `low`). Each has the child, the kinds, who it's about, the quote, and buttons: **Seen**
  (`room.send({ type: 'flagSeen', flagId })`), **Write a safety report** (the existing wizard, child picked), **Pause**.
  Toasts on the `flag` event. Urgent flags also go to the safeguarding queue at once.
- **Challenges to Flick's call** (`state.disputes`, open ones): the child, Flick's call, their line and their reason.
  **They're right** → `ruleDispute { disputeId, uphold: true }`: the line gets the next better call (`opinion`,
  `feeling`, `nonsense` → `reason`; `exampleOnly`, `reason` → `example`), the ⚡ difference, and
  a `config.flick.disputes.character` (fairness) Character point. **Keep Flick's call** → `uphold: false`.
- **Catch Flick** (round 4, `catch`): a "Start Catch Flick" suggestion (`startCatch`), then a panel with the argument, the
  mistake (only staff see it while it is open), the countdown, how many have tried, and **Close and show the answer**
  (`closeCatch`). It closes by itself after `config.flick.catchFlick.seconds` or at the first right answer.
- **Recap:** Character points from Flick and the facilitator arrive in `character`; the facilitator can add or remove points before sending.
- **Who sees flags:** the facilitator, and owner and safeguarding staff. Programme observers get no flags and no
  originals.

## reports.* (recaps)

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `recaps()` | – | `[{ id, squadId, sessionId, squad, date, sent }]` newest first | Own squads. |
| `recap(recapId)` | recap id | `{ id, squadId, squad, sessionId, date, question, week, sent, sentAt, kids: [{ childId, firstName, colour, attended, late, minutes, reasons, earned, quality, example, changedMind, stepBefore, stepAfter, character: { honesty, fairness, humility, kindness }, note\|null, checked }], scale, characterPoints }` | `quality` ∈ `scale` (`getting_there`, `good`, `strong`); `character` keys ⊆ `characterPoints`, counts 0–9. `note: null` = not written; the app drafts one (Flick drafts it in Phase 3). |
| `saveRecap(squadId, { id?, kids: [{ childId, quality?, example?, changedMind?, character?, note?, checked? }] })` | partial edits | `{ id, saved }` | Unsent recaps of own squads only; validate ids, quality and note length (≤ 1500). |
| `sendRecap(squadId, recapId?)` | | `{ id, sent, families }` | `invalid` (field `note`) if a child has no note. Pushes one `db.reports` entry per child `{ id, childId, week, date, squadId, sessionId, source: 'facilitator', attended, question, quality, example, changedMind, stepBefore, stepAfter, character, note, by, byName, at }` — the parent's weekly report reads these. Notifies each family. Never includes session chat. Audited. |

## safety.*

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `report({ squadId, sessionId?, childIds, category, quotes: [{ childId\|null, text }], actions, note })` | `category` ∈ unkind, worry, personal, content, adult, other; `actions` ⊆ muted, camera, removed, paused, spoke, nothing (at least one) | `{ id, ref: 'FL-S-####', status: 'open' }` | Writes `db.safety` with `source: 'facilitator'`, `by`, `at`. All children must be in the caller's squad. Must reach a human on the safety team immediately (alert). A quote with `childId: null` is the facilitator's own wording: the safety team must review it before any parent sees it, because it may name other children. Parents see only quotes by their own child. Audited. |
| `followUp(id, note)` | report id, text | `{ id, saved }` | Own squads' reports. Appends `{ by, at, note }` to `followUps` and clears `followUp.due`. |

## messages.*

| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `send({ childId \| familyId, text, subject? })` | text 1–2000 chars | `{ threadId, sent }` | Facilitator side only (the parent side is defined by the parent app). The family must have a child in the caller's squads. Adds to the `db.threads` thread `{ familyId, withUserId: caller }` (creates it if needed) and notifies the family. No messages to children, ever. |

## Data the mock seeds (made up)

Grace (`u_grace`) runs Orion and Atlas; `mock/facilitator.js` adds 2 Orion and 3 Atlas children so each has 8, plus
weekly scores, attendance history, parent-shared notes, facilitator notes, a handled safety report with a follow-up due,
a pending Atlas recap, a cover request, availability and parent ratings. It fills in the shared Ladder (`db.ladder`) for Atlas
and for the added Orion children (at the bottom). Use "Start a demo session now" to try a live session straight away.

## Phase 6 and 7 (facilitator/parts/*.js, mock/facilitator.js)

The console code is split: `facilitator/facilitator.js` runs each part in `Flicky.facParts` with its helpers (`X`) before it starts. The parts fill hooks (`X.hooks.sugCard`, `X.html.rounds`, …). Every part cleans up its timers and rooms when you leave its screen.

### The assistant (Phase 6): `facilitator.assist`

| Function | Who | Returns |
|---|---|---|
| `facilitator.assist(sessionId)` | the squad's facilitator; the supervisor of an Playground squad | `{ suggestions: [{ id, type: 'upset'\|'spotlight'\|'quiet', why, childId, feedId?, minutes?, at }], junior: [{ id, kind: 'spotlight'\|'character', feedId?, childId?, at, by: { childId, firstName } }], helpers: [{ childId, firstName, online }], ai }` |
| `facilitator.assistDismiss(sessionId, suggestionId)` | same | `{ dismissed: true }`. The server keeps it for the session, so the same suggestion does not come back. |

- The console polls every `config.assistant.pollSeconds` while a room is open. It shows **one** suggestion at a time: upset first, then a ready Face-off, then the junior helper's ideas, then spotlights, then Flick's own room tips, then quiet children. **Nothing happens until the facilitator taps.** "Not now" dismisses it.
- `why` codes:
  - upset: `reported` (the child tapped 🚩), `distress` (a safety flag of a kind in `config.assistant.upset.flagKinds`), `feelings` (`upset.feelingLines` lines judged as feelings), `afterLoss` (silent for `upset.quietAfterLossMinutes` after losing a Face-off)
  - spotlight: a rubric in `config.assistant.spotlight.rubrics` (changedMind, steelman, fairHearing, rebuttal, closing, example) from the last `withinMinutes`
  - quiet: no line for `config.assistant.quiet.minutes` in the rounds `quiet.rounds`
- The "upset" card is marked "Only you see this". **It is never sent to a room, a child or a parent.** It is not shown to junior helpers.
- **Server version.** The rules above are the floor; the mock runs them (`Flicky.mock.fac.assistFor`). When `config.features.assistantAI` is on, the server may also send the room's last lines, with first names only and no flags, to the Anthropic API (model `config.assistant.model`, `effort`, `maxTokens`, timeout `timeoutMs`). It can add or reorder at most `config.assistant.max` suggestions of the same three types and codes. The server checks every id it returns against the room. On a timeout or error, the rule-based list is used. The browser never calls the API.

### Supervising Playground rooms (Phase 6): `facilitator.supervision`

`facilitator.supervision()` → `{ max, can, squads: [{ id, name, colour, ageBand, next }], rooms: [{ sessionId, squad, start, minutes, demo, opensAt, status: 'live'|'waiting'|'notStarted'|'upcoming'|'ended', round, roundEndsAt, online, total, flags: { urgent, high, medium, low }, disputes, summary: { status }|null }] }`

- A facilitator supervises the squads where `squad.supervisorId` is their id. The scheduling team assigns this in the portal, up to `config.supervision.maxRooms`.
- Rooms are sorted urgent flags first, then high, then open challenges.
- The screen (`#supervise`) joins each open room with `live.join(sessionId)` as **supervisor**: actor `{ role: 'admin', staffRole: 'supervisor', userId }`. It is an observer, so it doesn't mark a facilitator online.
- It may send only `config.supervision.can`: `flag`, `flagSeen`, `pause`, `ruleDispute`, `end`. Anything else is `forbidden`.
- It leaves every room when you leave the screen.
- **This needs the live.js change in "Core changes" (actorFor and the host's command list).** Until then the mock refuses the join, and each card says so.

### Session summaries (Phase 6): `summaries.*`

When a room ends, the server writes `sessionSummaries[sessionId]` once (`M.liveHooks`; rooms that ended in a tab without this mock are picked up by `catchUpRooms` on the next facilitator call). Practice rooms are skipped.

```
{ sessionId, squadId, plan, date, endedAt, week, question, questionKey,
  status: 'draft'|'approved'|'sent', by: 'flick', sendAt, editedBy, editedAt, approvedBy, approvedAt, sentAt,
  squad: { attended, total, reasons, examples, changedMinds, fairHearings, caught, faceoffs, strengths: [id], note },
  kids: { [childId]: { attended, late, strengths: [id] (≤ strengthsMax), tryNext: id|null, note } } }
```

- Strength and "try next" values are **ids** from `config.summaries.strengths` and `config.summaries.tryNext`. Each app shows `L(label)`, in parent-friendly words.
- Playground summaries start `approved` (by Flick). Facilitated ones start as a `draft`.
- `sendAt` is the next `config.season.reportDay` at `config.summaries.sendHour` in the squad's time zone.
- With `config.summaries.autoApprove`, a draft still goes out at `sendAt`.
- Sending the recaps (`reports.sendRecap`) approves the summary.

| Function | Notes |
|---|---|
| `summaries.list()` | the caller's squads and supervised squads: `[{ sessionId, squadId, squadName, colour, plan, date, status, sendAt }]` |
| `summaries.get(sessionId)` | the record plus `squadName`, `colour`, `kids` as a list (with `firstName`, `colour`) and `editable` |
| `summaries.save(sessionId, { squad?: { strengths?, note? }, kids?: [{ childId, strengths?, tryNext?, note? }] })` | ids checked against config, at most `strengthsMax`, notes at most `noteMax`. A child's note may name only that child. The squad note may name nobody: `invalid` with `{ field: 'note', reason: 'names' }`. After `sendAt` or once sent: `invalid` `{ field: 'status' }`. |
| `summaries.approve(sessionId)` | draft → approved. Safe to repeat. |

The facilitator edits it on the recap screen (facilitated squads) or at `#summary/<sessionId>` (supervised Playground rooms).

**Parent app (Saturday report):** read your own child's `kids[childId]` and the `squad` part. Show it when `status !== 'draft'`, or when `autoApprove` is on and `now ≥ sendAt`.

### Training, certification and quality (Phase 7)

| Function | Returns |
|---|---|
| `facilitator.training()` | as before, plus each module's `quiz` (true/false), `best` and `passMark`, and `allDone`, `certificate` |
| `facilitator.trainingModule(id)` | `{ id, title, minutes, renewYearly, withCoach, sections: [{ h, p }], quiz: [{ id, q, options }], passMark, done, best }`. **Never the answers.** |
| `facilitator.submitQuiz(moduleId, answers, key)` | `{ moduleId, score, passed, right: [questionId], total, tries }`. Passing marks the module done. Safe to retry with `key`. |
| `facilitator.completeModule(id)` | now refuses quiz modules (`invalid`). The coach marks the live practice module done (staff API; the mock allows it). |
| `facilitator.certificate()` | `{ ref, name, level, modules, issuedAt }` once every module is done. The same ref every time. Otherwise `invalid`. |
| `facilitator.quality()` | `{ sessions, window, metrics: [{ id, value, n, target, status: 'good'\|'watch'\|'none' }] }` |

- Modules come from content (`trainingContent`, in the facilitator's language). The mock's content is English only.
- The pass mark is `config.training.passMark`, unless a module sets its own (the safety module needs 100% and renews yearly).
- **Quality metric definitions** live in `config.quality.metrics`, and the facilitator sees the same words:
  - `participation`: children who came and gave a reason
  - `flagsInTime`: flags seen within `minutes`
  - `disputesRuled`: challenges ruled
  - `recapOnTime`: recap sent within `hours`
  - `rating`: average parent rating
- They are worked out per session when it ends (`facQuality[sessionId]`), over the last `config.quality.sessions` sessions.
- **Staff view (portal, later):** `admin.facilitatorQuality(facilitatorId)` → the same shape, plus `admin.facilitatorTraining(facilitatorId)`. The rules are in `Flicky.mock.fac.qualityFor`.

### Junior facilitators (Phase 7): `juniors.*`

An approved teen (`juniorApplications`: always an array of `{ id, ref, childId, familyId, squadId, at, why, strengths, languages, parentApproval:{status,at,by}, staff:{status,at,by,note}, status }`, status `approved`) of at least `config.juniors.minAge` may help a younger squad. Which bands they can help is set in `config.juniors.helpBands`, and with `sameLanguage` the squad must use one of their languages. The lead facilitator invites them for **one session** (`maxPerSession`).

| Function | Who | Notes |
|---|---|---|
| `juniors.eligible(sessionId)` | lead | `[{ childId, firstName, ageBand, invited, blocked: null\|'parent'\|'staff'\|'opt_in', optIn: { on, of } }]` (facilitated squads only). Teens who applied (not declined or withdrawn) for an older band in the squad's language; `blocked` says why one can't be invited yet, and the console shows it on a disabled row. `optIn` is counts only, never which families. |
| `juniors.invite(sessionId, childId)` / `juniors.remove(sessionId, childId)` | lead | Invite needs **all three**: (1) the teen's parent approved (`parentApproval.status`), (2) staff approved (`staff.status`, portal `decideJunior`), (3) every child in the squad being helped is opted in (`juniorOptIns`, parent.md). Otherwise `forbidden` with `extra.reason`: `'parent'` \| `'staff'` \| `'opt_in'`. Safe to retry. Remove closes the junior's console at once and closes their open suggestions. |
| `juniors.sessions()` | junior | `[{ sessionId, squad: { name, colour, ageBand }, start, minutes, opensAt, lead: { firstName }, status: 'open'\|'upcoming' }]` |
| `juniors.join(sessionId)` | junior | Checks the same three again (`forbidden` + `reason`; a family may have withdrawn since the invite). A room: `{ id, state, on('state'\|'event'), send({ type: 'suggest', kind, feedId?, childId?, key }), leave() }`. The `removed` event closes it, also when a family withdraws its opt-in during the session. |
| `juniors.suggest(sessionId, { kind: 'spotlight'\|'character', feedId?, childId?, key })` | junior | at most `suggestionsPerSession`. Safe to retry. |
| `juniors.resolve(sessionId, suggestionId, accept)` | lead | the console then sends the spotlight itself, or opens the Character point picker for the lead to choose |

**The junior's view** (`Flicky.mock.fac.juniorView`) contains:
- `players: { id: { id, firstName, colour, step, side, online, hand } }`, with **first names only** (never a surname)
- a feed with only visible `reason`, `move`, `character`, `faceoff` and `round` items (no rubric, judge or original text)
- `leadOnline`, `mine` (their suggestions with status), and `left`

They never see first names, flags, disputes, mute, pause or safety data, and they cannot send any other command.

The junior signs in as a child (family code) and opens the facilitator app, which runs in helper mode (`#junior`, `#helper/<sessionId>`). **Server version:** `live.join(sessionId)` with actor `{ role: 'junior', childId }`; the engine gives the view above and accepts only `suggest`.

### New moments in the console (Phase 6 and 7), from the room's state

Each control shows only when the room offers it:

| State | Control | Command |
|---|---|---|
| `st.bonus` has `'fake'`, `st.round === config.spotFake.round`, `st.fakes < perSession`, nothing else open | "Start Spot the fake" | `startFake` |
| `st.fake.open` | the answer and the clue (staff only), answers so far | `closeFake` |
| `st.bonus` has `'steelman'`, `st.round === config.steelman.round`, `st.steels < perSession` | "Start Steelman" | `startSteelman` |
| `st.steel.open` | how many have made their case | `closeSteelman` |
| `st.format === 'debate'` and `st.turn` | the turn (opening, rebuttal, closing) and side, who has spoken | `nextTurn` |
| `st.teams` | the score of each squad (squad vs squad, finale) | none |
| `st.valuesPack` | the pack's badge (Character points are the same four in every pack) | none |
| `st.kind === 'finale'` | the "Season finale" badge | none |

- The rounds list uses the four debate rounds when `st.format === 'debate'`.
- The feed also shows `card` (Fallacy card earned), `fakeReveal`, `steelman`, `turn`, `debateResult` and `teamResult`.
- **Session plan.** On the Today screen, the next session card (facilitated, not yet open) has "Session plan". It reads `live.plan(sessionId)` and saves `live.configure({ sessionId, bonus, format })`. The choices are the bonus moments, and the format when `canDebate`. A debate has no bonus moments. The room reads the plan when it is created.
- **Squad vs squad.** The room sends the other squad's children by first name only, marked `otherSquad: true`. Co-facilitators (`st.coFacilitators`) can run the same commands.
- **No recap or summary** for rooms whose `kind` is `versus`, `finale` or `catchup`. Ending one goes back to Today. Practice rooms are skipped too.
- The debate turn is read from `st.turn` (staff) or `view.debate.turn`. Steelman progress is read from `steel.done` (staff) or `steel.sent`.
- `st.watching` (parents watching, watch-only): the case card shows a small "👀 n grown-ups watching" badge.
