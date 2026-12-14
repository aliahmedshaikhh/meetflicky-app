# Parent app API (`parent/`)

Functions the parent app calls on top of the core API (`js/flicky/api.js`, `API-CONTRACT.md`). The mock versions live in
`mock/parent.js`. Every function returns a Promise and fails with a `Flicky.ApiError` code: `signed_out`, `forbidden`,
`not_found`, `invalid` (with `field`), `unavailable`.

"Own child" below means a child whose `familyId` is the caller's family. The backend must check this in the database
(row-level security), never trust the IDs the browser sends.

The parent app also uses these core functions: `profile.get`, `profile.update({ notify, twoFactor })`, `family.get`,
`children.correct(childId, { firstName })`,
`squads.get`, `auth.signOut`, and in the prototype only `auth.mockAs(childId)`.
Billing (`billing.summary`, `invoices`, `invoiceText`) is read here and documented in `docs/api/account.md` (mock in
`mock/account.js`). Every change (plan, pause, cancel, refund, card), consent renewal, export and deletion happens in the
account app behind the emailed code; the parent app links there (`../account/#plans`, `#billing`, `#data`). Status words
come from `Flicky.acct.billing` (`account/shared.js`) so the parent and account apps always say the same thing.

## Config the app reads

`plans.*` (name, price, minutes, perWeek, ledBy), `policy.version` and `policy.changes`, `retention.chatDays`,
`referral.discountPct`, `pauseOptions`, `holidays`, `limits.childNameMax`, `limits.cancelReasonMax`, `trial.autoRenew`,
`trial.cardRequired`, `currency`.

**Needed in core config (the mock adds a default until then):**
- `season.weeks` (12): length of the Season (Logic and Character scores). Sessions shown = `season.weeks × plan.perWeek`.
- `limits.messageMax` (1000): longest message or concern a parent can send.
- Phases 5–7 (added by `mock/parent.js` with `C.x = C.x || …`): `links.join`, `links.invite`, `friendLinks { maxFamilies,
  expiryDays, perChild }`, `notify { reminderMinutes, reportHour }`, `live.closesMinutesAfter`, `share.maxChars`,
  `familyMode { choices, questions{band:[…]} }`, `observe.maxWatchers`, `features.parentObserver` (false until the live
  engine supports the role), `parentCourse.modules[{ id, title, minutes, lessons[{ id, title, body[], tryThis }] }]`.
- Also read: `season.reportDay` (6 = Saturday; weekday of the weekly report), `live.opensMinutesBefore`, `reasoningCheck.checks`,
  `juniors.hoursPerMonth`, `flick.rubric`, `scoring`, `flick.disputes`, `flick.safety.messages`.
- All times show in the family's saved time zone through one formatter (`parent/logic.js` `clock(tz)`).

---

## reports.list(childId)

- **Returns** weekly reports for one child, newest first:
  `[{ id, childId, week, date, question, attended, logicDelta, characterDelta, step: { from, to } | null, stepWhy,
  character: { honesty, fairness, humility, kindness } | null, characterHighlight: { point, text } | null, workedOn,
  bestReason, flickNote, facilitatorId, facilitator: { firstName, lastName } | null, facilitatorNote, dinner, fromRecap? }]`.
  `step.from` / `step.to` are Ladder steps (1 = top). `bestReason` is the child's own words, word for word. Reports come
  every `season.reportDay` (Saturday). Scores per session come from `db.sessionScores[childId]` (`logic`, `character`,
  `characterPoints`). The reasoning check (`reasoningCheck.checks`, weeks 1 and 12) shows with the report of those weeks.
  Parents see reasons, scores and reports, never full chats (except a safety incident involving their child).
- `db.reports` holds two kinds of row: the weekly report, and facilitator recaps (`source: 'facilitator'`, written by
  `reports.sendRecap`). A recap fills the facilitator note of that week's report; if there is no weekly report for that week yet
  it is returned as a short report with `fromRecap: true` and `null` for the fields only the weekly report has.
- **Who:** the child's own parent; also the child themself, the child's facilitator, staff.
- **Backend must:** check own child; never include other children's words (the "best reason" is the child's own).
- **Errors:** `not_found` (no such child), `forbidden`.

## reports.text(reportId)

- **Returns** the report as plain text (string), for the Download button.
- **Who / checks:** as `reports.list` for the report's child.
- **Later:** the backend renders it in the parent's language (the mock uses the page's language), and may return a PDF link instead.
- **Errors:** `not_found`, `forbidden`.

## reports.progress(childId)

- **Returns** `{ childId, week, weeks, plan, logic: number[], character: number[], attendance: (0|1)[], streak, badges: [{ emoji,
  colour, name }], skills: [{ status: 'ok'|'grow', text, since?, stage?: 'working'|'next' }] }`.
  `logic[i]` / `character[i]` are the scores at the end of week i+1. A child with no sessions yet gets `week: 0` and empty lists.
- Badge names and skill texts are catalogue strings; the app translates them with `L()`.
- **Who / checks:** as `reports.list`.
- **Errors:** `not_found`, `forbidden`.

## sessions.upcoming(childId, n = 6) (core, `mock/live.js`)

- One shared function since Phase 2 (owned by the core). **Returns**
  `[{ id, childId, squadId, date, at, minutes, tz, mode, facilitator, holiday, skipped, week, first, question, demo }]`.
  `id` is the live session id `<squadId>_<YYYY-MM-DD>` (squad's local date) or `<squadId>_demo` in the prototype.
  Skip / unskip use `date`, never `id`.
- The app shows `at` in the parent's `profile.tz`, and adds the squad's own time ("(4:00 pm in Paris)") when the squad's
  `tz` gives a different clock time. Holidays and skipped sessions stay in the list.

## sessions.past(childId, n = 8)  (Phase 2)

- A child's past sessions, newest first:
  `[{ id, squadId, date, at, minutes (session length), attended, late, minutesIn, skipped: { reason } | null, demo }]`.
- Only that child's own attendance row; nothing about other children (no names, no counts).
- **Who:** the child's family, the child, their facilitator, staff (as `reports.list`).
- **Backend must:** read the attendance the live session wrote (`attendance` table: session id, child id, attended, minutes,
  late), only for sessions that have ended, and only rows for this child.
- Prototype note: the mock also holds SAMPLE attendance for Orion and Vega (`db.sampleAttendance` lists those ids).
- Why not `live.attendance(sessionId)` per session? It works for a parent (own children only) but the core mock only
  resolves sessions from the last 3 days; history needs weeks.

## sessions.liveStatus(sessionId)  (Phase 2)

- Whether the room is open or running: `{ id, status: 'none'|'waiting'|'live'|'ended', round, roundName, startedAt,
  endedAt, mine: [{ childId, online, late }] }`. `mine` lists only the caller's own children in that squad.
- No feed, no other children, no seating.
- **Who:** a parent with a child in the squad, or the child. Otherwise `forbidden`; unknown squad `not_found`.
- **Backend must:** answer from the session row and presence of the realtime channel; never return other children.
  The app polls it every 5 s while a session is within its window (`live.opensMinutesBefore` before, until
  `live.closesMinutesAfter` after; both from config, in the family's saved time zone); a
  realtime subscription limited to the family's own children would be better.
- The app shows "Live now: Maya is in the session" (or "hasn't joined yet", "The room is open", "Session finished")
  on the Home card and the Schedule.

## sessions.skip(childId, date, reason)

- Marks one session as "can't make it". `reason`: `'unwell' | 'family' | 'school' | 'other'` (the app translates the labels).
- **Returns** `{ skipped: true, date, reason }`. Idempotent.
- **Who:** the child's own parent only.
- **Backend must:** check own child, that `date` is a real upcoming session of the child's squad, and tell the facilitator
  (or the squad, for Flick-led squads). A skip does not break the child's streak.
- **Errors:** `invalid` (`field: 'reason'` or `'date'`), `forbidden`, `not_found`.

## sessions.unskip(childId, date)

- Undoes a skip. **Returns** `{ skipped: false, date }`. Same checks as `sessions.skip`.

## safety.forFamily()

- **Returns** safety items that involve one of the caller's children, newest first:
  `[{ id, ref: 'FL-S-1234', at, squadId, category, source, status: 'open'|'handled'|'escalated', note, outcome, actions,
  childIds (own children only), others: [firstName], quotes: [{ childId, text }] (own children only), withheldQuotes: number,
  handledBy: { firstName, lastName } | null, mine }]`.
- **Policy:** a parent sees what their own child said in an incident involving them (policy v2.1). Words of other
  children are never sent; other children appear by first name only (`others`), and `withheldQuotes` says how many quotes
  the safeguarding team holds.
- **Who:** parents.
- **Backend must:** filter on the server; never send other children's IDs, names or words. `note` and `outcome` are written
  by staff for parents: staff must not put other children's names in them (the portal should warn).
- **Errors:** `signed_out`, `forbidden`.

## safety.raiseConcern({ childId, text })

- A parent raises a concern about their own child. Adds to `db.safety`: `{ source: 'parent', status: 'open', category:
  'parent_concern', childIds: [childId], note: text, quotes: [] }`, and an audit entry.
- **Returns** `{ id, ref, status }`.
- **Who:** the child's own parent.
- **Backend must:** check own child; text 1..`limits.messageMax` characters; alert the safeguarding lead the same day.
- **Errors:** `invalid` (`field: 'text'`), `forbidden`, `not_found`.

## messages.threads()

- **Returns** the family's conversations, most recent activity first:
  `[{ id, subject, with: { id, firstName, lastName, role: 'facilitator'|'support', children: [first names of own children
  this facilitator teaches] }, unread, messages: [{ at, text, mine, by: { firstName, lastName } | null }] }]`.
- Threads are `db.threads` rows (`familyId`, `withUserId`, `messages`, plus `read: { userId: at }` for read state).
- **Who:** parents. **Backend must:** only the caller's family's threads.

## messages.reply(threadId, text)

- Adds the parent's message. **Returns** the updated thread (as in `messages.threads`).
- **Backend must:** own family's thread; text 1..`limits.messageMax`; notify the other side.
- **Errors:** `invalid` (`field: 'text'`), `forbidden`, `not_found`.

## messages.markRead(threadId)

- Marks the thread read for the caller. **Returns** the updated thread. Same checks.

## messages.support()

- **Returns** the family's thread with Flicky support, creating an empty one if there is none (the app then shows the reply box).
- **Who:** parents.

## family.juniorHelpers() / family.setJuniorHelpers(childId, on)
- Parent only, own children. `juniorHelpers()` → `[{ childId, on, at }]` for each child who isn't suspended.
  `setJuniorHelpers(childId, on:boolean)` → `{ childId, on, at }`; `forbidden` for another family's child, `invalid`
  (field `on`) when `on` isn't a boolean. Stored as `juniorOptIns[familyId][childId] = { on, at }`; audited
  (`juniors.optIn` / `juniors.optOut`).
- **Off by default** (no record counts as no) and can be withdrawn at any time. Words on Settings: "Junior helpers
  (trained teens aged 14–16) may support my child's sessions. An adult always leads."
- A junior helper may join a session only when every child in that squad is opted in (see `juniors.*` in
  facilitator.md). Withdrawing during a session closes the helper's console.

## Family code (children's sign-in)
- `family.get()` never carries `code`. Settings shows "Show the family code", which calls `family.revealCode()` behind
  the emailed code for purpose `code` (account.md); the code is hidden again on leaving the page.

## family.inviteCode()

- **Returns** `{ code: 'FL-XXXXXX', discountPct }` (discount from `config.referral`).
- This is a referral code for friends. It is **not** the children's sign-in code (`family.code`), which must never be shared
  outside the family.
- **Who:** parents. **Later:** Phase 4 ties it to the payment provider's coupon.

---

# Phases 5–7

Full contract draft with errors and backend rules: `contract-p567-parent.md` (H4 scratch, to be merged here).

## friendLinks.create({ childId }) / friendLinks.mine() / friendLinks.revoke(id)
- An invite link that puts a friend's child in the same squad. One open link per child (create is idempotent).
- View: `{ id, code, link, childId, squadId, status: 'open'|'full'|'expired'|'revoked', joinedCount, max, seatsLeft,
  createdAt, expiresAt }`. Never which families joined. `invalid` with reason `no_squad` or `suspended`.
- Joining (`friendLinks.peek/join`) and the data shapes belong to the onboarding/account side.

## referrals.mine()
- `{ code, link, discountPct, freeMonths, maxPerYear, joined, waiting, capped, earned, used, available, history[] }`.
  Read-only, from `familyReferrals` and `referralCredits[familyId]` (array shape). Counts only.

## reasoning.results(childId) (student mock, also loaded on the parent page)
- The report shows week 1 vs week 12 from `.checks` and `.compare`.

## reports.sessionSummaries(childId, n = 4)
- `[{ sessionId, at, question, text, forChild }]`: the facilitator console's `forParents` text and this child's own note,
  other children by first name only (never a surname), sessions the child missed skipped.

## reports.highlights(childId, n = 6)
- `[{ sessionId, feedId, at, text, rubric }]`: only this child's own lines (`db.highlights[sid][].childId`).

## share.bestReasonCard({ childId, reportId | sessionId+feedId, showName, consent: true, idempotencyKey }) / share.consents()
- Text-only card. `consent` must be `true` on every call (`invalid` otherwise). The server takes the text from the report
  or highlight; the browser never sends it. Each card is a consent record (`policyVersion`, who, when, showName).

## familyMode.questions(childId) / familyMode.judge({ childId, questionKey, side, text, who, changedFrom })
- Pass-the-device debate at home. The server judges with the same Flick judge as live rounds and returns The judge uses the **child's profile language** (`child.language`), never the browser's.
  `{ rubric, points, reason, example, feedback, followUp, hidden }`. Nothing is stored or shared with the squad.

## observe.status(childId) / observe.setOptIn({ childId, watch, voice })
- Per-family, per-squad opt-in to parents watching. `allowed` only when every family in the squad has opted in;
  `voice` only when every family agreed to sound (facilitated squads). Counts only. `ready` = `features.parentObserver`.
- Watching uses `live.join(sessionId, { as: 'parent-observer' })` (live engine, not built yet): watch only, first names,
  no recording, a "watching" badge for the facilitator and squad.

## course.progress() / course.complete(lessonId)
- Parent course from `config.parentCourse`; progress per parent user. `complete` is idempotent; unknown ids `invalid`.

## juniors.list() / juniors.parentDecide(id, approve) (student mock)
- The Home page shows a card for each application in `pending_parent`.
