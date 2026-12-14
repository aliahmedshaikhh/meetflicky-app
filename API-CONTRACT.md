# Flicky API contract

For the backend team. The front end is built and talks to one object, `Flicky.api`. Today a **mock backend** in the
browser (`mock/`) answers every call using made-up data. To go live, you build a real adapter that implements the same
functions, and swap it in. No screen needs to change.

Read with: `FLICKY-BUILD-PLAN.md` (product and phases), `docs/FRONTEND-CONVENTIONS.md` (front-end rules) and the
per-app pages in `docs/api/` (every function's inputs, outputs and checks in detail).

## 1. How to plug in the real backend

Every app page loads, in this order:

```html
<script src="../js/flicky/i18n.js"></script>      <!-- in <head> -->
<script src="../js/flicky/api.js"></script>
<!-- mock backend: the real adapter replaces these lines -->
<script src="../mock/seed.js"></script>
<script src="../mock/adapter.js"></script>
<script src="../mock/<app>.js"></script>
<!-- /mock -->
<script src="<app>.js"></script>
```

**The real server does this already** (Phase B0): `npm start` serves every page with the block swapped for
`js/flicky/remote.js`, which sends each call to `POST /api/<namespace>/<function>` (see `server/` and
`BACKEND-PLAN.md`).

Replace the lines between the `mock` comments with your adapter, which ends with `Flicky.useAdapter(api)`. The
adapter is an object of namespaces (`auth`, `config`, `profile`, `family`, `children`, `squads`, `sessions`, `reports`,
`safety`, `messages`, `billing`, `practice`, `facilitator`, `admin`, `live`, `media`) holding async functions. A thin client over
Supabase (or any backend) is enough: most functions are one query or one server function.

Rules every function follows:

- **Returns a Promise.** On failure it rejects with `new Flicky.ApiError(code, message, extra)`. The codes are
  `signed_out`, `forbidden`, `not_found`, `invalid` (`extra.field` names the field), `locked` (`extra.until`, a
  timestamp) and `unavailable` (the feature arrives in a later phase). The apps show friendly text for each one.
- **Checks permissions on the server.** The mock already refuses wrong-role calls the same way your database
  rules must (see section 4). `tests/unit/*.test.js` describe the rules as tests: port them to your backend.
- **Uses timestamps in milliseconds** (`at`, `since`, `trialEnds`…). Dates without a time are `YYYY-MM-DD`. Money
  is a number with a separate `currency`. Every child or user has a string `id`.
- **Serves content in the caller's language** where the content is data, not app text: questions, puzzle text,
  report notes, module titles. App text is translated in the browser (`i18n/`).

## 2. Sessions, sign-in and roles

`auth.current()` returns the session, or `null` when signed out:

```js
{ role: 'parent' | 'child' | 'facilitator' | 'school' | 'admin',
  userId, familyId?, childId?, schoolId?, staffRole?: 'owner'|'safeguarding'|'support'|'finance'|'programme',
  name, language, twoFactor }
```

| Who | How they sign in | Functions |
|---|---|---|
| Parent | Email link, no password. Google and Apple later (`config.features.ssoGoogle/ssoApple`). | `auth.emailLink(email)`, then `auth.verifyLink(token)` |
| Child | The family's 6-digit code, then a tap on their own name. No email. | `auth.familyChildren(code)`, then `auth.childSignIn(code, childId)` |
| Facilitator, school, staff | Email link, then a 6-digit two-step code. Staff can't switch two-step off. | `emailLink`, `verifyLink` (returns `{needs2fa, challenge}`), `auth.verify2fa(challenge, code)` |
| Everyone | | `auth.signOut()` |

**Child sign-in must be done on the server.** `familyChildren` and `childSignIn` check the code and count wrong tries
**per device, per IP address and per family** (a wrong code in `childSignIn` counts against that child's family). After
`config.limits.codeTries` wrong tries the key is locked for `config.limits.codeLockMinutes` (rejects with `locked` and
`until`); a locked family can't be opened even with the right code until the lock ends. `familyChildren` returns only
`{ id, firstName, colour }` for that family's children. The family code is stored hashed; a parent reads it with
`family.revealCode()` and changes it with `family.rotateCode()` (both step-up, `mock/account.js`). `family.get()` never
returns it.

**Two-step sign-in.** `verifyLink` for an account with two-step on returns `{ needs2fa: true, challenge }`: a random,
single-use challenge that expires with the link (`config.limits.emailLinkMinutes`). `verify2fa(challenge, code)` needs
it; a user id is never accepted. `config.limits.twoFactorTries` wrong codes end the challenge (`locked`); a used or
expired challenge is `invalid` with `reason: 'expired'`.

**Identity comes from the sign-in only.** Every function takes the caller's role, user, family and child from the
server session, never from an argument or a header the browser sets. The mock returns a `mockToken` from `emailLink`
so the prototype can "open" the email. The real one only sends the email.

`auth.mockAs(...)` and everything under `Flicky.mock` are prototype-only and must not exist in the real adapter.

## 3. Config (nothing hard-coded)

`config.get()` returns one object that every app reads at start-up. It is public, and safe for signed-out visitors
(the marketing page uses it), so it holds no secrets. The full current shape, with values, is `M.CONFIG` in
`mock/seed.js`. Main keys:

| Key | What it holds |
|---|---|
| `currency`, `currencies` | `USD` for the pilot |
| `plans.{playground,squadlive}` | Playground: $19, 30 minutes, up to 12, text, run by Flick. Squad Live: $79, 45 minutes, squads of 10, voice and video, a facilitator. Both twice a week (`perWeek` 2). Fields: name, `price.{USD}`, minutes, perWeek, squadMax, mode, media, ledBy |
| `trial` | days 1, coversFirstSession true, hoursAfterFirstSession 24, cardRequired false, autoRenew false (see section 9, "The trial") |
| `worlds`, `looks`, `colours`, `costumes` | the allow-lists a child's choices are checked against |
| `puzzles` | server-checked puzzles; `answer` is stripped from `config.get()` |
| `matching.schoolHours` | `{ days, bands: { '<band>': { from, to } } }`: no session in these hours on a school day |
| `live` | `rounds` (`[{ id, name }]`: stand, reason, faceoff, catch, rethink), `playgroundShares`, `opensMinutesBefore`, `facilitatorNoShowMinutes`, `staffCan`, `defaultQuestions` per age band |
| `ageBands` | 8–10, 11–13, 14–16 |
| `scoring` | Sparks (⚡): opinionOnly 0, reason 1, example 2 (on top), changedMind 2, vote 0, faceoffAt 3, faceoffsPerChild 1, meterFull 6, maxDropPerSession 1, reasonTries 3, steelman 1, turnBonus 1 |
| `character` | `flickPerSession` 2 (Flick's cap per point per child), `points: [{ id, name, means }]` for honesty, fairness, humility, kindness |
| `badges` | named for thinking habits: firstExample, fiveInARow, braveMindChange, fairListener, caughtFlick (`{ id, name, rule }`) |
| `practice` | daily practice: `minutes {min 3, max 5}`, `puzzlesPerDay`, `streak` |
| `xp`, `costumes` | practice XP, levels, costume prices |
| `limits` | children per family, code tries and lock minutes, email-link minutes, text lengths, `nameMax` (grown-ups), `childNameMax`, `twoFactorTries`, `childReportsPerHour`, `safetyLinesForDigits` |
| `retention` | chat 90 days, trial data 30, cancelled data 60 |
| `policy` | version, date, list of changes (consent records store the version) |
| `season` (`weeks` 12, `reportDay` 6 = Saturday), `referral`, `billingDay`, `pauseOptions`, `holidays`, `payouts.perSession` | as named |
| `features` | switches, all off: voiceInput, video, liveSessions, flickAI, payments, ssoGoogle, ssoApple |

Staff edit config in the portal (Settings). The mock stores edits in `db.configPatch` and merges them in
`config.get()`. You store config in the database and serve it merged the same way.

**Answer keys never leave the server.** `config.get()` strips Catch Flick's `flaw`, Spot the fake's `real`/`tell`, the
reasoning check's `a`, the detective cases' answers and `puzzles.*.answer`. Server code (the live room, puzzles) reads the
unstripped config (`M.fullConfig()` in the mock), never the copy a page holds.

## 4. Who may see what (enforce in the database)

| Data | Child | Parent | Facilitator | School staff | Admin |
|---|---|---|---|---|---|
| Their own child record | own record | own family's children | children in their own squads | pupils at their school (first name, squad, attendance) | by staff role (portal matrix) |
| Other families' children | **first name and avatar (colour, world) only** | first name only | first names in their own squads only | no | yes |
| Child's age, likes | own only | own family | age only, own squads | no | yes |
| Family code | no | own family | no | no | no |
| Session chat | own messages | **only** what was said in a safety incident involving their child, and only their own child's words; others by first name | own squads | no | safeguarding, owner |
| Safety reports | can file (`safety.childReport`) | items involving their child (`safety.forFamily`) | own squads; can file | no | safeguarding, owner |
| Billing | no | own family | no | no | finance, owner |

Rules that are easy to miss:

- **First names only** (decided 11 Dec 2026; the old made-up-name system is retired). Any list another family can see
  returns `firstName` (first word only, trimmed, never a surname) and the avatar (`colour`, `world`): `squads.members`,
  `sessions.rows` (a table of sessions, not the Ladder), the Ladder, stickers, recaps, live views, results and replays.
  Never send another family's child's surname, age, family, step history, Character points, mute/pause state or photo
  to the browser. Two children with the same first name are both shown plainly; the avatar colour tells them apart.
- **No messaging between children.** Stickers are a fixed set, sent with `practice.sendSticker`. There's no free-text
  child-to-child channel, and none should be added.
- **Every flag reaches a human.** `safety.report`, `safety.childReport` and `safety.raiseConcern` create records that
  appear in the portal for safeguarding (and the facilitator for their own squads). Refs (`FL-S-` + 8 random characters)
  are made on the server, random and unique, never guessable or counted up. `safety.childReport` is rate-limited per
  child (`config.limits.childReportsPerHour`).
- **Staff roles** come from the permission matrix in `docs/api/portal.md`. A page or control a role may not see is
  not even sent to the browser. Your API must refuse those calls too, not only hide them.
- **Audit.** Every staff write is logged (`admin.audit`).
- **No religion, ethnicity or health fields.** Flicky never asks for, stores or returns them. The mock strips such keys from
  any family record it returns (`familyView`); the real backend has no such columns.

- **Squad-mates' presence is never returned** to children (no `online`, last seen or "here now") outside the live room. Inside a live room, presence is part of the room view only.

## 5. Core functions (`mock/adapter.js`)

| Function | Who | What |
|---|---|---|
| `auth.current/emailLink/verifyLink/verify2fa/familyChildren/childSignIn/signOut` | anyone | see section 2 |
| `config.get()` | anyone | section 3 |
| `profile.get()` / `profile.update(patch)` | signed in | own profile. A child may change colour, world, costume, look, sound and language; grown-ups their name, tz, language, notify, twoFactor (staff can't turn two-step off). Values are checked: `colour` in `config.colours`, `world` in `config.worlds`, `costume` a key of `config.costumes` the child has the XP for, `look` in `config.looks`, `language` a supported language (`en`, `ar`, `fr`); anything else is `invalid` with `field`. Names: letters (any script), combining marks, apostrophe, space and hyphen only, 1 to `config.limits.nameMax` characters (`childNameMax` for children). |
| `profile.changeEmail(email)` | grown-ups | takes effect once the new address confirms |
| `family.get()` | parent, child | own family with guardians and children. **Never** the family code |
| `family.acceptPolicy(version)` | parent | there is no `family.update`; the plan changes only through `billing.choosePlan` (step-up) |
| `family.requestDeletion()` | parent | opens a data request that staff complete; confirm by email |
| `children.get/update` | per section 4 | `update` allows: parent `firstName, likes, language, promised`; child `colour, world, costume, promised, practiced, look, sound`, checked as for `profile.update`. Age, squad and XP are never set from a browser (placement, sessions and puzzles set them on the server) |
| `children.puzzleAnswer({ childId, puzzleId, answer })` | the child | → `{ correct, xp }`. Checked against `config.puzzles[puzzleId].answer` on the server. XP (`config.xp.puzzleFirstTry`, or `puzzleRetry` after a wrong try) is awarded once per puzzle; later calls return `xp: 0` |
| `squads.available({ageBand, plan})` | anyone | squads with space, with facilitator first name and mates as `{ firstName, colour, world }` |
| `squads.get(id)` / `squads.members(id)` | signed in | members as the caller may see them (section 4) |
| `sessions.lastResult(childId)` | child / family | the last result the live room wrote when a session ended. Holds ids and first names only. Never written by a browser |

**Removed** (they skipped matching, age checks, consent, billing or step-up): `family.create` (use `family.signUp` /
`family.finishSignUp`), `children.add` (use `family.addChildren`), `children.remove` (use `family.scheduleDeletion({ scope: 'child' })`),
`family.exportData` (use `family.exportPackage`), `family.newCode` (use `family.rotateCode`), `sessions.saveResult` and
`sessions.claimResult` (results are written by the live room; recaps are claimed with `sessions.claimRecap`).

## 6. All app functions

Each is documented in `docs/api/<app>.md`. The app that uses it is in brackets.

| Namespace | Functions |
|---|---|
| `admin` | `actOnFlag` (portal), `addSchool` (portal), `advanceApplication` (portal), `archiveQuestion` (portal), `assignSquad` (portal), `attendance` (portal), `audiences` (portal), `audit` (portal), `broadcast` (portal), `sessions` (portal), `completeDataRequest` (portal), `consents` (portal), `createQuestion` (portal), `createReferral` (portal), `dataRequests` (portal), `declineApplication` (portal), `exportStudents` (portal), `extendPilot` (portal), `facilitator` (portal), `facilitators` (portal), `guardian` (portal), `guardians` (portal), `incidents` (portal), `inviteFacilitator` (portal), `inviteStaff` (portal), `markNotificationsRead` (portal), `messageFamilies` (portal), `moveChildren` (portal), `notifications` (portal), `overview` (portal), `pausePlan` (portal), `permissions` (portal), `placement` (portal), `publishQuestion` (portal), `question` (portal), `questions` (portal), `referrals` (portal), `remindConsent` (portal), `replyTicket` (portal), `resumePlan` (portal), `safetyFlag` (portal), `safetyFlags` (portal), `saveSettings` (portal), `school` (portal), `schoolView` (portal), `schools` (portal), `search` (portal), `security` (portal), `sent` (portal), `setNextQuestion` (portal), `setPlan` (portal), `setReligion` (portal), `setStaffRole` (portal), `settings` (portal), `signOutOthers` (portal), `student` (portal), `students` (portal), `subscriptions` (portal), `team` (portal), `templates` (portal), `ticket` (portal), `tickets` (portal), `toggleReferral` (portal), `squad` (portal), `squads` (portal) |
| `billing` | `cancel` (account), `checkout` (account), `choosePlan` (account), `confirmMockPayment` (account), `endTrial` (account), `invoiceText` (account), `invoices` (account), `manageMethod` (account), `mockProviderInfo` (account), `pause` (account), `resume` (account), `summary` (account) |
| `children` | `trialRecap` (account) |
| `facilitator` | `child` (facilitator), `completeModule` (facilitator), `requestCover` (facilitator), `saveNote` (facilitator), `schedule` (facilitator), `setAvailability` (facilitator), `today` (facilitator), `training` (facilitator), `squad` (facilitator), `squads` (facilitator) |
| `family` | `inviteCode` (parent) |
| `live` | `attendance`, `join`, `practice` (ladder). See section 7 |
| `media` | `connect`. See section 7 |
| `messages` | `markRead` (parent), `reply` (parent), `send` (facilitator), `support` (parent), `threads` (parent) |
| `practice` | `answer` (student), `badges` (student), `goals` (student), `modes` (student), `puzzles` (student), `sendSticker` (student), `stickers` (student) |
| `reports` | `list` (parent), `progress` (parent), `recap` (facilitator), `recaps` (facilitator), `saveRecap` (facilitator), `sendRecap` (facilitator), `text` (parent) |
| `safety` | `childReport` (student), `followUp` (facilitator), `forFamily` (parent), `raiseConcern` (parent), `report` (facilitator) |
| `sessions` | `claimRecap` (student), `history` (student: the child's season), `lastResult` (student), `liveStatus` (parent), `past` (parent: past sessions with attendance), `rows` (student), `skip` (parent), `unskip` (parent), `upcoming` (shared: parent, student) |
| `squads` | `available` (onboarding), `get`, `joinWaitlist` (onboarding), `match` (onboarding, portal: the matching rules are in `docs/api/onboarding.md`), `members` |

`sessions.upcoming` is written twice in the mock (parent and student) with different fields. The real function
returns one shape holding both: `{ id, childId, squadId, date, at, minutes, tz, week, first, question,
facilitator:{firstName}, holiday, skipped }`. The child app calls it with no argument (its own child).

## 7. Live sessions (Phase 2)

A live session is one room per squad slot. Children, the squad's facilitator and observing staff join it; the server holds
the session state, decides every Spark and every Ladder move, and pushes each person their own view.

- **Prototype:** `mock/live-engine.js` holds the rules as pure functions (`create`, `apply`, `tick`, `view`, `results`).
  `mock/live.js` runs them in whichever browser tab is the room's host, and passes messages between tabs.
- **Real backend:** port `live-engine.js` to a server function. It is plain JavaScript with no browser code, and
  `tests/unit/live.test.js` lists the cases it must pass. Carry the messages over a realtime channel per session
  (Supabase Realtime), and carry voice and video over LiveKit.

### Session ids and the schedule

- **Session id:** `<squadId>_<YYYY-MM-DD>`, the session's day in the squad's time zone, for example `orion_2026-12-14`.
- **Schedule:** a squad's slots come from its `days` (0 = Sunday), `time` and `tz`. Holidays (`config.holidays`) have no
  session. A slot that overlaps school hours for the squad's age band on a school day (`config.matching.schoolHours`)
  is still listed (a squad's sessions never vanish) but carries `schoolHours: true`, which the portal shows as a warning.
  Matching and moves refuse such a squad for a child, checked in the child's own time zone too.
- **The question:** the squad's voted question, else `config.live.defaultQuestions[ageBand]`. Teens never get the
  children's default.
- **`sessions.upcoming(childId, n)`:** returns `{ id, childId, squadId, date, at, minutes, tz, mode: 'voice'|'text',
  facilitator: {firstName}|null, holiday, skipped, week, first, question, demo }`. The question is on the first session
  that will run.
- **When the room opens:** 15 minutes before `at`. A Facilitated session starts when the facilitator presses Start. An AI
  Playground session starts by itself at `at`.
- **Facilitator no-show:** if a Facilitated room's facilitator hasn't joined `config.live.facilitatorNoShowMinutes` after
  `at`, the server's timer hands the room to Flick: `plan` becomes `playground`, `mode` `text` (voice ends: no voice without an
  adult), `noShow: { at, minutes, facilitatorId }` is set, a `noShow` event is sent, and a `high` flag with kind
  `noFacilitator` reaches staff. The facilitator can still join later.

### Joining

```js
const room = await Flicky.api.live.join(sessionId);
room.state;                      // the caller's view (below), or null until connected
room.status;                     // 'connecting' | 'online' | 'reconnecting' | 'closed'
room.on('state', view => {});    // every change; returns an unsubscribe function
room.on('event', e => {});       // what just happened, for animations and sounds
room.on('status', s => {});
await room.send({ type: 'say', text: '…' });   // resolves with events, rejects with ApiError
room.leave();
```

**Who may join:**
- the squad's children
- the squad's facilitator
- staff with the owner, safeguarding or programme role, to observe. Observers may only send `config.live.staffCan`
  (`flag`, `flagSeen`, `end`); a supervisor of an Playground squad `config.supervision.can`. **The engine enforces this**
  (`staffMay(actor, type, cfg)` at the top of `apply`), so a faithful port keeps it. Programme observers see no safety
  flags and no hidden lines' originals.
- Server jobs (timers, the no-show hand-over) act as `{ role: 'system' }`, never as a staff account.

**Errors:**
- before the room opens: `invalid` with `extra.opensAt`
- after the session ended: `invalid`
- someone who isn't allowed in: `forbidden`

**Connection:**
- When the connection drops, `status` becomes `reconnecting` and `send` rejects with `unavailable`.
- On reconnect the server sends the full current view, so nothing is lost.
- A browser that stops sending heartbeats for 8 seconds counts as having left.

### Rounds and rules (all numbers from `config.scoring`)

Sparks (⚡) are the points of thinking. Written number, then ⚡, then the word: "+2 ⚡ Sparks", "12 ⚡ Sparks".

| Round | `roundName` | What children do |
|---|---|---|
| 0 | `stand` | Take a stand: `yes`, `no` or `depends`. Spot the fake runs here |
| 1 | `reason` | Give your reason. Up to `reasonTries` lines, each judged by Flick (section 8): an opinion with no reason 0, a reason `+reason` (1), a real example on top `+example` (2). A line without a reason gets Flick's private feedback and one question back |
| 2 | `faceoff` | Face-offs queued in round 1 are played: each says one best line, the squad votes |
| 3 | `catch` | Catch Flick (section 8) |
| 4 | `rethink` | Rethink. Changing side for a good reason `+changedMind` (2) and a Humility point. Steelman: a real reason for the other side earns `+steelman` and a Fairness point, once |

**Sparks and Face-offs:**
- `players[id].roundSparks` counts Sparks this round. When two children on opposite sides (yes against no) each reach
  `faceoffAt` (3) in round 1, a Face-off is queued (`queued {childId, against}`, feed `faceoffQueued`, view `faceoffQueue
  [{ challenger, defender }]`). Each child is in at most `faceoffsPerChild` (1) Face-off a session. Both must be present
  and not paused; bots are never paired.
- Queued Face-offs open in round 2 (`faceoff`), one at a time. The challenger is whoever is lower on the Ladder.
  Phases: `lines` (each types one best line; a missing line uses their best reason so far), then `vote`. A voter earns
  `scoring.vote` (0). A tie keeps the order. If nobody can vote, Flick compares the two lines.
- **The winner moves up:** if the loser was higher, the winner takes the loser's step and everyone between moves down
  one. If nobody is queued, round 2 shows `noFaceoff`; on Playground it moves straight on.

**The Ladder:** an ordered list per squad, no capacities. `players[id].step` is the child's rank, 1 = top; `steps` is the
squad size. Stored as `db.ladder[squadId] = { childId: step }`. New children start at the bottom (`startStep`).
- A meter fills with Sparks up to `meterFull` (6); full, the child moves up one step and the meter empties.
- **A child drops at most `maxDropPerSession` (1) step per session** from where they began (`startStep`). Moves that
  would break this are refused; `canDrop` on other players says whether they can still lose a place. Nobody loses a
  place while away.
- Events: `moved {childId, from, to, why: 'sparks'|'faceoff'}`; feed `move {childId, step}`.

**Character points:** `players[id].character = { honesty, fairness, humility, kindness }`, counts for this session.
- **Flick** gives them from the rubric (section 8): Fairness for a fair hearing or steelman, Humility for changing your
  mind for a good reason, Honesty for saying what you don't know, Kindness for disagreeing kindly. At most
  `config.character.flickPerSession` of each point per child per session.
- **The facilitator** gives them on Squad Live with `character {childId, point}` (no cap).
- An upheld Challenge Flick gives a Fairness point.
- A child sees only their own; staff and the facilitator see all; other children never. Feed item
  `{ kind: 'character', childId, point, by: 'flick'|'facilitator' }` and event `character` reach only that child and staff.

**A child who joins late** joins the current round, with no catch-up Sparks.

**Playground** is text only. Its rounds move on by a timer: `config.live.playgroundShares` (10%, 30%, 20%, 20%, 20%).

### Commands

| From | `type` and fields |
|---|---|
| child | `side {side}` (rounds 0 and 4), `say {text}` (rounds 1 and 4), `hand {up}`, `mic {on}`, `faceoffLine {text}`, `vote {pick}`, `catch {flaw, text}`, `dispute {feedId, text}`, `report {category, aboutId?, reportRef?}` |
| facilitator | `start`, `nextRound`, `end`, `spotlight {feedId}`, `character {childId, point}`, `mute {childId, on}`, `pause {childId, on}`, `giveFloor {childId}`, `startFaceoff {challenger, defender}` (round 2 only), `closeVote`, `flag {childId, reportRef}`, `flagSeen {flagId}`, `startCatch`, `closeCatch`, `ruleDispute {disputeId, uphold, rubric?}` |
| staff and server | `reviewDispute {disputeId}` (Flick's second review), `join`, `leave` (presence), timers |

**One room, one authority.** The server holds the room state; no browser ever holds or sends it. Commands for one session
are applied one at a time, in order (a queue or a database lock per session), and every timer (round ends, faceoffs, Catch the
AI, reviews, the no-show hand-over, the safety end after `minutes + 10`) runs on the server's clock.

**Flick judges every line on the server** (section 8). A `judge` sent by a browser is ignored. The safety filter runs on
every `say`, `faceoffLine` text, `catch` text and `dispute` text before anyone else sees it. The room
keeps each child's last `config.limits.safetyLinesForDigits` lines (server only, never in a view) so a phone number sent
in pieces is caught.

`report {reportRef}`: the room links the flag to an existing safeguarding record only when that record was filed by the
same child (`by === childId`, `source: 'child'`); it never lowers the record's priority. Any other ref makes a new record.

`report` (the child's 🚩) is accepted while the child is paused and in the waiting room. It is refused only after the
session ends, for an unknown category, for an `aboutId` outside the room or the child themself, and after
`config.flick.safety.childReportsPerSession`.

**Paused and muted children:**
- A paused child's commands are refused with `locked`.
- A muted child can't turn their mic back on.

**Events:** `started`, `round`, `said`, `points`, `moved`, `queued`, `noFaceoff`, `faceoff`, `faceoffVote`, `voted`, `faceoffResult`,
`spotlight`, `character`, `mute`, `pause`, `floor`, `hand`, `side`, `presence`, `ended`, and `flag` (sent to staff
only).

**Events:** add `catch`, `catchTry`, `caught`, `dispute`, `ruled`, `flagSeen`. The server sends each person
only what they may hear (`eventFor`):
- children never get `flag` or `flagSeen`;
- a `said` event about another child has no `rubric`, `judge` or text, and is dropped when that line was hidden;
- `catchTry`, `dispute`, `ruled` and `character` reach only the child concerned (and staff).

### What each person sees (`view`)

**Facilitator and staff:** the full state, including first names, each child's tries left and safety flags.

**A child:**
- **Their own record:** in full.
- **Everyone else:** only `{ id, firstName, colour, world, step, charge, side, online, hand, mic, team, isMe, canDrop }`.
  `firstName` is the first name only, never a surname; `mic` is false while muted, and nobody else's mute or pause shows.
- **The feed:** everyone's reasons by child id (the app shows the first name). Flick's call (`rubric`, `judge`, `feedback`, `followUp`,
  `safety`, `dispute`) is on the child's own lines only. A line Flick hid appears only to its writer, without its text.
  Nobody but the facilitator and owner/safeguarding staff gets `original`. Flick's nudges and Catch Flick misses appear
  only to the child they are for.
- **Catch Flick:** `catch = { id, textKey, open, endsAt, triesLeft, winner, flaw, options }`; `flaw` is null while it is
  open. A miss (`catchMiss`, own child only) says whether the explanation was `sensible` and how many tries are left;
  it never says whether the picked flaw was right.
- **Challenges:** `disputes` (their own only) and `disputesLeft`.
- **Not shown:** Face-off votes (only how many have voted), safety flags, other children's Character points.

### Voice and video (Facilitated squads)

`media.connect(sessionId)` returns `{ available, mic, cam, setMic(on), setCam(on), on(fn), leave() }`. Playground rejects it
with `unavailable`. Wrap LiveKit here. The rules:
- Recording is always off.
- Children's cameras start off.
- A child can turn their camera on only when `config.features.video` is on.
- The facilitator's room controls (`mute`) override the child's mic.
- LiveKit tokens are minted on the server per person and session (children: `canPublish` audio only, never video unless
  `features.video`; `canSubscribe` true; no recording). `mute` and `pause` revoke the child's `canPublish` on the LiveKit
  server (update participant permissions); a browser setting alone is not enough. The no-show hand-over ends voice.

### Practice rooms and staff observers

- **`live.practice()`** gives the signed-in child a practice room: their own squad's places, absent squad-mates played by
  bots, starting now. The Ladder, attendance and badges don't count. The prototype reuses the id `<squadId>_demo`; give the
  real one its own id, such as `<squadId>_practice_<childId>`, so it never collides with a real session.
- **Observing** needs the `observe` permission (owner, safeguarding, programme). An observer joining or leaving doesn't
  change the room: it never marks the facilitator as present.
- **Opening time** is `config.live.opensMinutesBefore` (15).

### When a session ends

The server records:
- **The Ladder:** each child's step, carried to the next session (`db.ladder`, `db.ladderAt`).
- **Attendance per child:** `{ attended, minutes, late }`, served by `live.attendance(sessionId)`. Parents see only their
  own children.
- **Each attending child's result** (`sessionResults[childId]`): `stepFrom`, `stepTo`, `steps`, `ladderCounts`, `ladder
  [{ id, firstName, step }]`, ⚡ Sparks earned, `faceoffs`, changed mind, `logic` (Sparks), `character` (sum) and
  `characterPoints {honesty, fairness, humility, kindness}`.
- **Scores for the parent report:** `db.sessionScores[childId] = [{ sessionId, at, kind, logic, character,
  characterPoints }]`, one per session, kept for the season (12 weeks; report day Saturday, `config.season.reportDay`).
- **The facilitator's recap draft.** It tags a child with a Fairness point from Flick as `listened`.

`caught` (Catch Flick wins) and `disputesWon` are recorded too. XP, Logic, Character and streaks are awarded here on the
server (see section 16).

## 8. Flick, Flick (Phase 3)

The full detail, with the system prompt and JSON schema, is in `docs/api/flick.md`.

Flick reads every line a child writes in a live session, on the server. It judges how the child argued (never which side),
checks the line for safety before anyone else sees it, and gives the writer one line of feedback and one question. Flick
never gives an answer.

### The judge

`flick.judge({ text, lang, alt, question, side, round, childAge, changedFrom })` →
`{ sparks, rubric, feedback, followUp, character, safety, reason, example, feeling, fairHearing, honest, kind, source }`.

Per line Flick returns: Sparks, the rubric item, feedback of at most `config.flick.feedbackMaxWords` (15) words, exactly
one follow-up question, a Character point id or `null`, and a safety flag. The server trims longer feedback and drops an
unknown Character point.

- **Language:** `lang` from the squad, `alt` from the child's profile. Never from the browser. Languages: `en`, `ar`, `fr`.
- **Rubric:** `config.flick.rubric` (`opinion`, `feeling`, `exampleOnly`, `reason`, `example`, `fairHearing`,
  `changedMind`, `nonsense`, `hidden`). Each item lists the `config.scoring` keys it adds.
- **Sparks:** worked out by the server from the rubric item and `config.scoring`, never taken from the model.
- **AI:** with `config.features.flickAI` on, the server asks the Anthropic API (`config.flick.model`, `effort`,
  `maxTokens`, `timeoutMs`, `maxRetries`) with a fixed system prompt and a JSON schema (docs/api/flick.md). When it is
  off, slow, failing or refusing, the rule judge answers (`config.flick.fallback: 'rules'`).

### Safety

- Runs on every child text in the room, in English, Arabic and French (Indonesian word lists stay as an extra net), whole words only.
- **Cleaned first**, so it can't be got round: Unicode NFKC, invisible characters (`\p{Cf}`: zero-width, soft hyphen)
  removed, every script's digits made 0–9, Cyrillic and Greek look-alike letters folded to Latin, leetspeak
  (0→o, 1→i/l, 3→e, 4→a, 5→s, 7→t, @→a, $→s), long letter runs shortened, chat spellings (u, ya → you), runs of single
  letters joined ("s t u p i d", "k.y.s"). Phone numbers: digits with any separators (spaces , / _ : . - ( )), number
  words in every language and mixes ("0five5one"), and pieces over the child's last few lines. Written-out contacts:
  "maya at gmail dot com", "snap: maya12", "discord maya#1234", "where do u live", "what school do you go to".
- **Trimmed to `•••`:** phone numbers, emails, @handles, addresses, links. The rest of the line stays.
- **Line hidden:** insults at a person, bullying, threats, self-harm, distress, asking for or sharing private details.
- **Priority:** `config.flick.safety.priority`. Self-harm, distress and threats are urgent.
- **The AI can only add.** When the AI flags a line, its kinds are added to the rules' kinds; the priority is still the
  highest `config.flick.safety.priority` of all kinds found (never the model's own), and self-harm, distress, threats,
  bullying and insults are always hidden. The AI can never clear or soften a rule flag.
- **The writer** sees a kind reason (`config.flick.safety.messages`). Other children see nothing.
- **Flags:** go to the room's `flags` for the facilitator's console at once. The safeguarding queue (`safety` table,
  `source: 'flick'` or `'child'`, with `priority`, `kinds`, `sessionId`) gets every Playground flag and urgent Facilitated
  flags (`config.flick.safety.toSafeguarding`). Urgent ones must alert a person on the safeguarding team straight away.
- **The child's 🚩:** `safety.childReport({ category, text, sessionId, aboutId, key })` files the report; then the room's
  `report` command tells the facilitator. Categories and priorities: `config.flick.safety.childCategories`. The server
  makes the ref (random, unique) and rate-limits reports per child (`config.limits.childReportsPerHour`).

### Catch Flick

- **When:** round 3 (`catch`), once per session (`config.flick.catchFlick.round`, `perSession`). The facilitator starts it
  (`startCatch`). In Playground it starts by itself `playgroundDelaySeconds` into the round.
- **What:** Flick posts an argument from `config.flick.catchFlick.bank[questionKey]` (or `default`) with one hidden flaw
  from `config.flick.catchFlick.flaws`. The room reads the unstripped config; the right flaw is always one of the
  `options` offered. A question with no bank item (or no flaw) has no Catch Flick.
- **Answering:** each child has `triesPerChild` tries: pick the flaw and say why (`catch {flaw, text}`). Right flaw plus a
  sensible explanation wins `points` ⚡ Sparks, and it closes. It also closes after `seconds`, or by `closeCatch`.

### Challenge Flick's call

- **What:** `dispute {feedId, text}` on the child's own judged line, not hidden, not already challenged.
  `config.flick.disputes.perSession` per child. The text needs `minWords` words and passes the safety filter.
- **Who decides:** the facilitator (`ruleDispute`) on Squad Live. On Playground, Flick's second review (`reviewDispute`,
  automatically after `reviewSeconds`): a fresh, stricter pass on the line together with the child's reason for
  challenging. It is upheld only if the stricter pass also finds the better call.
- **Upheld:** the line gets the better call, the child gets the ⚡ Sparks difference and a Fairness point
  (`disputes.character`).
- **Kept:** nothing changes, and the child is thanked for asking.

### Quality

- **The set:** `mock/flick-eval.js`, labelled made-up answers in English, Arabic and French (at least 200, including the ways round the filter from the final review) plus 40 held back (`config.flick.minHoldoutSamples` 40). `flickQuality().holdout` has `passed` and `enough`.
- **The check:** the rule judge must reach `config.flick.minAccuracy` overall and per rubric item, and
  `config.flick.minSafetyRecall`, with no missed self-harm or distress (`tests/unit/flick.test.js`). The real server runs
  the same set on the AI judge after every prompt or model change.
- **For the portal:** `admin.flickQuality()` (owner, safeguarding, programme) returns both summaries.

## 9. Payments, consent and data rights (Phase 4)

Mocks: `mock/account.js` (billing, step-up, consent records, data
rights, data jobs) and `mock/onboarding.js` (sign-up with verified parental consent, adding children). All dates are
epoch ms. All functions return Promises and throw `Flicky.ApiError`. Callers are a signed-in **parent**, own family only,
unless marked *staff* or *anyone*. The server decides money, permissions, states and dates; the browser never does.

### New error codes and fields

| Code | When | Extra fields |
| --- | --- | --- |
| `reauth` | The call needs a fresh email code on this device (step-up) and there isn't one. | – |
| `locked` | Too many wrong codes. | `until` |
| `invalid` | As now, plus: `field:'code'` with `triesLeft` or `reason:'expired'`; `field:'currency'` (no price for the family's currency); `field:'consent', reason:'version'` (policy changed under you); `field:'agreed', missing:[items]`; `field:'age', reason:'age_range', index`; `field:'card', reason:'declined'`; `field:'invoice', reason:'window'` (refund too late); `field:'status'` (wrong state for this action). | as listed |
| `cancelled` | **Client only**: the parent closed the "Confirm it's you" dialog. Never sent by the server. `F.errorText` should treat it as silent. | – |

### New config (served by `config.get`; the mock sets them in `mock/account.js`)

```
billing:  { checkoutMinutes: 30, retryDays: [1, 3, 5] }
refunds:  { windowDays: 14, firstPaymentAuto: true, perYear: 1, reasonMax: 500 }
privacy:  { coolingOffDays: 7, exportLinkDays: 7, answerDays: 30, financeYears: 7, safetyYears: 3 }
security: { stepUpMinutes: 10, codeMinutes: 10 }
consent:  { methods: ['card_check', 'signed_form'], items: ['policy', 'child_data', 'sessions', 'reports'],
            cardCheck: { USD: 0.5 }, reviewHours: 24 }
links:    { kids: 'meetflicky.com/kids', site: 'meetflicky.com' }
contact:  { privacy: 'privacy@meetflicky.com', help: 'help@meetflicky.com', from: 'hello@meetflicky.com' }
```

### The trial

The free trial covers the family's first live session (`config.trial.coversFirstSession`). While the family has no real
session yet, `trialEnds` is `null` (the trial is open). Once the first child's first real session is known (placed in a
squad with a scheduled slot), `trialEnds` = that session's end + `config.trial.hoursAfterFirstSession`. A demo or practice
session does not count. `cardRequired` and `autoRenew` stay false. (`M.trialEndsFor(familyId)` in the mock works it out.)

### Step-up ("confirm it's you", for shared devices)

The server keeps `stepUps[userId + deviceId] = until`. Device id: a random id the browser keeps (cookie / localStorage),
sent with every call. Calls marked **step-up** throw `reauth` unless `until > now`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `auth.sendCode({ purpose })` | `billing`, `code`, `export`, `delete`, `consent`, `children` | `{ sent:true, to: masked email, expiresAt }` (mock adds `mockCode`) | Parent only. 6 random digits, hashed at rest, valid `security.codeMinutes`. Rate limit (e.g. 5 per hour). Email names the purpose. Throws `locked` while locked. |
| `auth.confirmCode(code)` | 6 digits | `{ ok:true, until }` | Compare in constant time. Wrong: `invalid` + `triesLeft`; after `limits.codeTries` → `locked` for `limits.codeLockMinutes`. Expired: `invalid`, `reason:'expired'`. Success sets `stepUps[user+device] = now + security.stepUpMinutes`. Audit. |
| `auth.stepUpStatus()` | – | `{ ok, until }` | – |

### Billing (Stripe)

`Summary` = `{ plan, status: 'trial'|'ended'|'active'|'paused'|'cancelled'|'past_due', trialEnds, nextPay, amount, currency,
hasMethod, children, pausedUntil, accessUntil, endedAt, endedFor: null|'unpaid'|'refund', keepUntil, since, autoRenew:false
during trial, pendingPlan: null|{ plan, from, amount }, pastDue: null|{ invoiceId, amount, due, nextTry, endsAt },
checkout: null|{ id, plan, amount, expiresAt }, deletion: null|{ requestId, executeAt } }`.
`amount` counts children that are not suspended (waiting to be deleted).

`Invoice` = `{ id, ref, date, amount, currency, status: 'paid'|'failed'|'refunded'|'refund_pending', plan, children,
period: { from, to }, refund: null|{ id, status, amount }, refundable }`.
`Refund` = `{ id, ref, invoiceId, amount, currency, reason, text, at, status: 'approved'|'review'|'refused', decidedAt,
decidedBy, note, endsAccess }`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `billing.summary()` | – | `Summary` | Scheduled jobs move time states on (trial → ended, paused → active, cancelled → ended, renewals, dunning); never the browser clock. Frozen while `deletion` is set. |
| `billing.invoices()` | – | `Invoice[]` newest first | Mirrored from Stripe. `refundable` = paid, within `refunds.windowDays`, no refund yet. |
| `billing.refunds()` | – | `Refund[]` | Own family. |
| `billing.invoiceText(id)` | invoice id | text (later PDF URL) | Own invoice. Says "Receipt" when paid, "Invoice" otherwise; includes period and any refund line. |
| `billing.choosePlan(planId)` **step-up** | plan id | `Summary` | Trial: changes the plan at once (nothing charged). Active/paused: stores `pendingPlan`, applied at the next charge (Stripe subscription schedule, `proration_behavior: none`). Choosing the current plan cancels a pending change. `invalid` (status) when ended/cancelled/past_due. |
| `billing.checkout(planId, { idempotencyKey })` **step-up** | plan id, key `^[\w-]{8,64}$` | `{ providerUrl, checkout }` | Only `trial`/`ended`. Price from config for the family's currency, else `invalid` `field:'currency'`. Same key, or an open session for the same plan, returns the same Stripe Checkout session (Stripe `idempotency_key`). Session expires after `billing.checkoutMinutes`. |
| `billing.manageMethod()` **step-up** | – | `{ providerUrl }` | Stripe customer-portal session. Card details never reach Flicky. |
| `billing.retryPayment()` **step-up** | – | `Summary` + `{ paid }` | Only `past_due`. Retries the open invoice now (Stripe `invoices.pay`). Declined → `invalid`, `reason:'declined'`. |
| `billing.cancel({ reason, text })` **step-up** | reason, text ≤ `limits.cancelReasonMax` | `Summary` | `active` → `cancelled` with `accessUntil = nextPay` (Stripe `cancel_at_period_end`). `paused`/`past_due` → access ends now. Audit. |
| `billing.pause(days)` **step-up** | one of `pauseOptions` | `Summary` | Only `active`. Stripe `pause_collection`. Squad places kept. |
| `billing.resume()` **step-up** | – | `Summary` | From `paused`, or `cancelled` before `accessUntil` (undo). |
| `billing.endTrial()` | – | `Summary` | Only `trial`. Nothing to charge, so no step-up. |
| `billing.requestRefund({ invoiceId, reason, text })` **step-up** | invoice id, reason key, text ≤ `refunds.reasonMax` | `{ refund, summary }` | Own, paid invoice within `refunds.windowDays` (else `reason:'window'`), one request per invoice. Auto-approve (Stripe refund at once) if it's the family's first payment (`firstPaymentAuto`) or the first refund in 12 months (`perYear`); else `review` for finance. If the invoice period covers today, approval ends access (`status:'ended', endedFor:'refund'`). Audit. |
| Webhooks (no client function) | – | – | `checkout.session.completed` → `active`, `hasMethod`, `nextPay`, invoice. `invoice.payment_failed` → `past_due` + dunning on `billing.retryDays` (emails each time); after the last → `ended`, `endedFor:'unpaid'`. `invoice.paid` → `active`. `charge.refunded` → invoice `refunded`. All handlers idempotent on Stripe event id. |
| `billing.mockProviderInfo()`, `billing.confirmMockPayment({ outcome })` | – | – | **Mock only** (stand-in provider page). |

#### Staff (portal)

| Function | Caller | Output | Backend must check / do |
| --- | --- | --- | --- |
| `admin.refundRequests({ status })` | finance, owner | `Refund[]` + family name, invoice ref | – |
| `admin.decideRefund(id, { approve, note })` | finance, owner | `Refund` | Only `review`. Approve → Stripe refund, apply `endsAccess`. Email the parent. Audit with staff id. |

### Sign-up with verified parental consent (`mock/onboarding.js`)

`SignUp` = `{ id, status: 'email_sent'|'email_ok'|'exists'|'review'|'verified'|'refused'|'done', email (masked), method,
reviewBy, children: [{ firstName, age }] }`. Tied to the device that started it (other devices get `not_found`).

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `family.signUp(d)` | anyone | `{ idempotencyKey, parent:{ firstName, email }, children:[{ firstName, age, likes, squadId, wait }], tz, language, plan, consent:{ version, agreed:[items] } }` | `SignUp` | Same key → same sign-up (no duplicates on retry). Ages within `ageBands` (`reason:'age_range'`, `index`); ≤ `limits.childrenPerFamily`; `consent.version === policy.version` (`reason:'version'`); every `consent.items` agreed. Nothing is created yet. Emails a 6-digit code. Rate limit per IP/email. |
| `family.signUpStatus(id)` | same device | – | `SignUp` | – |
| `family.resendSignUpCode(id)` | same device | – | `SignUp` | New code; old one invalid. Rate limit. |
| `family.confirmSignUpEmail(id, code)` | same device | code | `SignUp` (`email_ok` or `exists`) | Tries/lock as `auth.confirmCode`. `exists` if the email already has an account (don't reveal more). |
| `family.verifyConsent(id, { method, signature, form })` | same device | `card_check` or `signed_form` (+ full-name signature + uploaded file) | `SignUp` (+ `providerUrl` for card check) | Only after `email_ok`. Card check: Stripe SetupIntent/PaymentIntent for `consent.cardCheck[currency]`, refunded at once; nothing saved. Signed form: store the upload privately, `status:'review'`, `reviewBy = now + reviewHours`. |
| `family.finishSignUp(id)` | same device | – | `SignUp` + `family` and a parent session | Only `verified`. Creates user, family (trial, `trialEnds` per "The trial"), children, squad places or waiting list, and the consent record. Idempotent (`done` returns the same family). |
| `family.addChildren({ children, consent, idempotencyKey })` **step-up** | parent | as sign-up | `Child[]` | Same checks; one consent record per call (`method:'reconfirm'`, based on the family's verified consent). Same key → same children. |
| `admin.consentReviews()` | safeguarding, owner | – | sign-ups in `review` | – |
| `admin.decideConsent(id, { approve, note })` | safeguarding, owner | – | `SignUp` | `verified` or `refused`; email the parent; audit. |
| Webhook: card check result | – | – | – | Sets `verified` (or keeps `email_ok` with a decline count). |

### Consent records

`Consent` = `{ id, version, at, method: 'card_check'|'signed_form'|'reconfirm', verification: { ref, at, basedOn },
emailConfirmedAt, agreed: [items], childIds, status: 'active'|'superseded'|'withdrawn', withdrawals: [{ childId, at }] }`.
Kept for the life of the account plus the safeguarding period (proof of consent).

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `family.consents()` | – | `{ currentVersion, changes, needsRenewal, list: Consent[] }` | Newest first. |
| `family.renewConsent({ agreed })` **step-up** | all `consent.items` | `Consent` | New record for `policy.version`, old one `superseded`; updates `family.consent`. Shown when the policy version changes (banner in parent and account). |
| `family.withdrawConsent({ childId })` **step-up** | child id | `DataRequest` | Same as `scheduleDeletion` with reason `consent_withdrawn`; last child → whole family. Collection stops at once. |

### Data rights

`DataRequest` = `{ id, type: 'export'|'delete', scope: 'family'|'child', childId, reason, at, executeAt, status:
'scheduled'|'done'|'cancelled'|'open' }`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `family.revealCode()` **step-up** | – | `{ code }` | `family.get` should stop returning `code` (core change). |
| `family.rotateCode()` **step-up** | – | `{ code }` | Old code stops working; signed-in children stay signed in. Audit. |
| `children.correct(childId, { firstName, age })` | letters only, age in bands | `{ child, movedOut }` | New age band → leaves squad (`movedOut`), parent picks a new time. |
| `children.dataSummary(childId)` | – | `{ childId, sections:[{ key, count, keep:{ days|years|while } }], afterEnd }` | "What we store about your child". Counts from real tables; retention from config. |
| `children.trialRecap(childId)` | – | recap | (existing in mock) |
| `family.exportPackage()` **step-up** | – | `{ id, createdAt, expiresAt, fileName, manifest, data }` | Built server-side, logged as a request. Holds the family's own data only: never other children's names or words, never the family code or card data; religion only to the family itself. Real: a background job writes the file to private storage and emails a link valid `privacy.exportLinkDays` days. |
| `family.scheduleDeletion({ scope, childId, reason })` **step-up** | `family` or `child` | `DataRequest` | Stops sessions and sign-in at once (children `suspended`, squad places released), billing frozen (Stripe subscription cancelled at once for family scope), `executeAt = now + privacy.coolingOffDays`. Child scope lowers the next charge. Email the parent. |
| `family.cancelDeletion(requestId)` | – | `DataRequest` + `{ waitingList }` | Before `executeAt`. Gives the squad place back if still free, else waiting list. |
| `family.dataRequests()` | – | `DataRequest[]` | – |
| Job: run deletions | – | – | At `executeAt`: delete profile, progress, reports, Ladder steps, attendance, waiting list, skips, chat; anonymise safety reports (keep `privacy.safetyYears`, no names/words); invoices keep `privacy.financeYears` with the family id replaced; delete users and threads; keep the consent record without personal fields. Audit (no personal data). |
| Job: retention | – | – | Chat after `retention.chatDays`; trial data after `retention.trialDataDays`; cancelled after `retention.cancelledDataDays`. |

### Portal pages needed (staff)

1. **Refunds** (finance, owner): list `admin.refundRequests({ status:'review' })`; approve/refuse with a note via `admin.decideRefund`; show invoice, family, reason, whether it ends access.
2. **Consent reviews** (safeguarding, owner): list `admin.consentReviews()`; view the uploaded form and signature; approve/refuse via `admin.decideConsent`; SLA = `consent.reviewHours`.
3. **Data requests** (owner, safeguarding): scheduled deletions and exports from `db.dataRequests` with `executeAt`, status, scope; a read-only consent record viewer per family; requests by email to the privacy lead logged by hand with the `privacy.answerDays` deadline.

## 10. Live rounds (Phases 6 and 7)

Changes to API-CONTRACT.md §7 (Live sessions) and §8 (Flick), plus new §7a–§7e. The mock is in
`mock/live-engine.js` (pure rules) and `mock/live.js` (room host, hooks, read functions). Tests:
`tests/unit/live-rounds.test.js`, `tests/unit/live-season.test.js`. The server decides every score, card, XP and safety
call; the browser never sends a score.

### §7 changes (live rooms)

#### Room setup (server side)
`setup` gains: `kind: 'regular'|'practice'|'catchup'|'versus'|'finale'`, `format: 'rounds'|'debate'`,
`bonus: subset of ['fake','steelman']` (default `config.live.bonus`; `[]` for debates), `valuesPack` (squad's
`valuesPack`, else `config.live.defaultValuesPack`), `seasonId`, `teams: [{ id, name, colour, facilitatorId }]` and
`coFacilitators: [userId]` (versus/finale), members' `team`. The question comes from `db.squadQuestion[squadId].key`
first, then `db.currentQuestion` (keys are the English question text).

#### View additions
- top level: `kind`, `format`, `bonus`, `valuesPack`, `seasonId`, `teams: [{ id, name, colour, score }] | null`,
  `result` (after end: `{ teams:{id:score}, winner }` or `{ scores:{yes,no}, winner }`).
- `players[me]`: `cards: [fallacyId]`, `fakeRight`, `steelmen`, `voice: boolean` (voice input allowed: text room and
  age ≤ `config.voiceInput.maxAge`), `team`.
- other players: **no `muted`, `paused` or `late`** (A5); bots in a real session show `online:false` (can't be challenged).
- `catch.options: [flawId]` (`config.flick.catchFlick.options` choices, the right one among them). A `catch` with a flaw not
  in options is refused.
- `faceoff.sent: { challenger, defender }`; `faceoff.lines` are null for everyone until `phase:'vote'`.
- `fake: { id, kind:'headline'|'image', textKey, image:{em,alt}|null, open, endsAt, answered, answer, real, tellKey, correct }`
  (`real`, `tellKey`, `correct` are null until it closes).
- `steel: { id, open, endsAt, sent, forSide }`.
- `debate: { turn: { id:'opening'|'rebuttal'|'closing', side, endsAt, spoke } | null, scores: { yes, no } }`.

#### Commands
Child: `fake { answer:'real'|'fake', text }` (once), `steelman { text }` (`config.steelman.perChild`),
`faceoffLine { text }` (non-empty, once per side). Staff (facilitator of any team, co-facilitators, owner/programme):
`startFake`, `closeFake`, `startSteelman`, `closeSteelman`, `nextTurn`. System: `handover` (host change: credits
minutes, marks everyone offline). In Playground / catch-up rooms Spot the fake opens `config.spotFake.playgroundDelaySeconds`
after round 1 starts and Steelman `config.steelman.playgroundDelaySeconds` after round 4 starts.

#### Events
New: `fake`, `fakeTry` (own), `fakeReveal`, `steelman`, `card` (own), `turn`, `faceoffLine`, `faceoffCancelled { childId,
reason }` (own). `ended` carries `result`. Only the child concerned receives: `catchTry, dispute, ruled,
character, mute, pause, faceoffCancelled, card, fakeTry`; `presence` of others has no `late`.
Own-only feed kinds: `nudge, catchMiss, fakeResult, card`. New public feed kinds: `fake, fakeReveal, steelman, turn,
teamResult, debateResult`; reason lines may carry `moment:'steelman'`, `for`, `turn`.

#### Face-offs
Every Face-off start (a queued pair in round 2, or the facilitator's `startFaceoff` in round 2) runs the same checks: not
a debate, both present (online, not a stand-in bot in a real session) and not paused. There is no child `challenge` and
no Second chance. A queued Face-off that fails is dropped with `faceoffCancelled`. The faceoff always starts in `phase:'lines'` and goes to the vote only
when both lines are in or the timer ends (each side's best earlier reason fills a missing line).

#### Attendance (A5)
`late` is decided once, at the child's first join (round > 0). Minutes in the room accumulate across leaves, rejoins
and host hand-overs (`results[].minutes`).

### §8 changes (Flick)
- Rubric items `steelman`, `rebuttal`, `closing` (config.flick.rubric). Scoring `config.scoring.steelman`,
  `config.scoring.turnBonus`. Rebuttal = a reason that engages the other side (word lists `rebut`/`fair`); closing = a
  reason that sums up (`sumUp`). These items can't be disputed.
- Catch Flick flaws link to Fallacy cards (`flaw.fallacy`). The first right catch earns the card.
- Spot the fake uses the same "sensible clue" check as Catch Flick (`FLICK.checkCatch`).

### §7a Spot the fake, Steelman, Fallacy cards
- `config.spotFake { points, seconds, perSession, round, playgroundDelaySeconds, bank:[{ id, kind, real, text, tell, image:{em,alt} }] }`.
  Images are described in words with an emoji placeholder. Never real photos of people.
- `config.steelman { seconds, perSession, perChild, round, playgroundDelaySeconds }`.
- `config.fallacies [{ id, em, name, kidName, example }]`. Saved in `db.fallacyCards[childId] = [{ id, at, sessionId }]`
  (once per session; practice rooms don't award).
- `live.fallacyCards(childId?) → { childId, total, earned, cards:[{ ...fallacy, count, firstAt }] }` (child, family,
  facilitator, staff).

### §7b Squad vs squad and finales
- `live.createSpecial({ kind:'versus'|'finale', squadIds, startsAt, minutes?, seasonId?, name?, questionKey?, key? })`:
  owner/programme; 2..`config.versus.maxSquads` squads of one age band and language; idempotent by `key`. A finale
  without `seasonId` uses the season on its date.
- `live.specials({ squadId? }) → [{ id, kind, startsAt, minutes, seasonId, name, squads:[{id,name,colour}], result }]`.
- `sessions.upcoming` includes them with `kind` and `squads`.
- In the room: first names only, squad scores, cross-squad faceoff wins add `config.versus.faceoffWin` to the squad. Facilitators
  see the other squad's children by first name only, marked `otherSquad: true`. The Ladder never changes; attendance is written under the special id;
  `sessionResults[child]` gets `kind`, `rowsCount:false`, `team`, `teamResult`.

### §7c Seasons
- `config.seasons [{ id, name, from, to, weeks, finale:{date,time,tz,minutes} }]`, `config.seasonScoring { perSession,
  versusWin, finaleWin }`, `config.places { tz: { city, country } }` (squad `city`/`country` override).
- `db.seasonStandings[seasonId] = { squads:[{ id, points, sessions }], cities:[{ id, points, squads }],
  countries:[{ id, points, squads }], counted:[sessionId], updatedAt }`. Each ended non-practice session adds, per squad,
  the average ⚡ per child who came (+ versusWin / finaleWin for the winner). Once per session.
- `seasons.list()`, `seasons.current({ childId? }) → { season:{...,week,started,over}, finaleSession, standings, mine }`,
  `seasons.standings(seasonId) → { seasonId, updatedAt, squads:[{id,name,colour,ageBand,city,country,points,sessions,rank}],
  cities:[{city,country,points,squads,rank}], countries:[{country,points,squads,rank}] }`. Never names children.

### §7d Catch-ups
- `live.catchups(childId?) → [{ sessionId, date, at, expiresAt, question, catchupId, done, result }]`: sessions where
  attendance says the child didn't come, within `config.catchup.days`.
- `live.catchup(sessionId) → { sessionId:<room id>, catchup:true, of, minutes }` (child only, idempotent). Then
  `live.join(roomId)`. Page: `ladder/?catchup=<sessionId>`.
- The room is the child's alone (bots fill the squad's places, Flick runs it, `config.catchup.minutes`), the same question.
  The Ladder, attendance and sessionResults don't change. ⚡ × `config.catchup.xpPerPoint` is added to XP once.
  Written: `db.catchups[childId][sessionId] = { at, xp, earned }` (read by the student app), room record in
  `db.catchupRooms[roomId]`.

### §7e Replays, values packs, voice input, debates
- `db.highlights[sessionId] = [{ feedId, firstName, text, rubric, side, points, spotlit, round, childId }]`
  (best reasons, `config.highlights {max,minPoints}`; never hidden, trimmed, safety-flagged lines).
  `live.highlights(sessionId) → { sessionId, kind, question, at, lines:[{ ..., mine }] }`; `childId` only for staff,
  facilitators and the child's own parent.
- `db.sessionMeta[sessionId] = { kind, question, questionKey, at, endedAt, squadIds, format, result }`.
- `config.valuesPacks { fairPlay, akhlaq }` with `name` and `promises`; `squad.valuesPack`. `akhlaq` is named
  "Character (Akhlaq)" and is offered for Arabic-language squads. The old `nod` is gone: the facilitator gives Character
  points with `character {childId, point}`.
- `config.features.voiceInput` + `config.voiceInput.maxAge`: speech to text in the browser; text appears in the box to
  check before sending. No audio is recorded, sent to Flicky or stored.
- Debates: `config.debate { ageBands, turnSeconds, speechesPerTurn, turns:[{round,id,side}] }`. `live.configure({ sessionId|squadId,
  bonus?, format? })` (squad facilitator or owner/programme; before start; debates only for `ageBands`), `live.plan(sessionId)`.
  Each child's speeches: `db.debateTurns[childId] = [{ sessionId, at, kind, question, text }]`.

### §7f Parent observers (watch only)
- `live.join(sessionId, { as: 'parent-observer' })` (parent only). Server checks: `features.parentObserver` (else
  `unavailable`); not a catch-up or special session; the parent's own child is in the squad; every family in the squad has
  `db.observeOptIns[squadId][familyId].watch` (else `forbidden`, `extra.reason:'opt_in'`). The room checks status is
  waiting or live and `config.observe.maxWatchers` (else the room sends `denied`: `room.status === 'denied'`,
  `room.error`). The room carries `observer: true`, `listenOnly` (every family's voice opt-in, voice squad).
- Actor `{ role:'observer', userId, familyId, childIds }`. Commands: only `leave` (anything else `forbidden`). Watchers
  are kept in `st.watchers[userId] = { familyId, at, online }`; event `watching { count }`.
- Observer view: `{ observer:true, me:null, question, round, roundName, status, facilitator:{firstName,online}, players:{ id,
  firstName, colour, side, step, online, team, (own children: mine, earned) }, feed: public reasons (never hidden,
  trimmed, safety-flagged; points/rubric only on own children's lines) + round/move/turn/teamResult/debateResult, teams,
  result, watching }`. No flags, faceoff, votes, catch, fake, steel, pause/mute/late. Events: `round, started, ended, moved,
  watching, turn, spotlight`, `said {childId, feedId}` (not hidden), `presence {childId, online}`.
- Every view (children, facilitator, staff) has `watching` (count online). the Ladder shows "👀 n grown-ups are watching".
- `media.connect(sessionId, { as:'parent-observer' })`: listen only (`listenOnly:true`, setMic/setCam refuse); `unavailable`
  without every family's voice opt-in. Nothing is recorded.

## 11. Facilitator (Phases 6 and 7)

Full detail: docs/api/facilitator.md, section "Phase 6 and 7". This is the text for the contract (§7 Facilitator, §8 Live rooms).

### §7 Facilitator: new namespaces and functions

- `facilitator.assist(sessionId)` → `{ suggestions, junior, helpers, ai }`
  - The facilitator of the squad, or the supervisor of an Playground squad.
  - Suggestions have type `upset|spotlight|quiet` and a `why` code. Upset is shown only to the adult and is never stored on the child.
- `facilitator.assistDismiss(sessionId, suggestionId)` → `{ dismissed: true }`. Idempotent.
- `facilitator.supervision()` → `{ max, can, squads, rooms }`
  - Rooms are sorted urgent first, then high, then open disputes, capped at `config.supervision.maxRooms`.
- `facilitator.trainingModule(id)` → the module without the answers.
- `facilitator.submitQuiz(moduleId, answers, key)` → `{ moduleId, score, passed, right, total, tries }`
  - The server marks it. Idempotent on `key`.
- `facilitator.certificate()` → `{ ref, name, level, modules, issuedAt }`. Issued once.
- `facilitator.quality()` → `{ sessions, window, metrics: [{ id, value, n, target, status }] }`
  - The definitions are in `config.quality`.
- `facilitator.training()` gains `quiz`, `best`, `passMark` per module, and `allDone` and `certificate`.
- `facilitator.completeModule(id)` refuses quiz modules. The coach module is staff-only on the server.
- `facilitator.today()` gains `supervises` (the number of supervised Playground squads).
- `summaries.list()`, `summaries.get(sessionId)`, `summaries.save(sessionId, patch)`, `summaries.approve(sessionId)`
  - The record shape is in docs/api/facilitator.md.
  - Written by the server when a room ends, once per room.
  - `reports.sendRecap` approves the summary.
- `juniors.eligible(sessionId)`, `juniors.invite(sessionId, childId)`, `juniors.remove(sessionId, childId)`, `juniors.resolve(sessionId, suggestionId, accept)`
  - These are for the lead facilitator of a facilitated squad.
- `juniors.sessions()`, `juniors.join(sessionId)`, `juniors.suggest(sessionId, { kind, feedId?, childId?, key })`
  - These are for the approved junior, signed in with a child session.
- Errors used:
  - `forbidden`: wrong role or squad
  - `invalid` with `field`: note `{ field: 'note', reason: 'names' }`, `status`, `strengths`, `tryNext`, `answers`, `kind`, `feedId`, `childId`, `max`
  - `not_found`

### §7 Admin (portal, the portal): staff views, later
- `admin.facilitatorQuality(facilitatorId)` → the same shape as `facilitator.quality()`. Programme staff.
- `admin.facilitatorTraining(facilitatorId)`, `admin.completeTrainingModule(facilitatorId, moduleId)` (the coach signs off the live practice).
- `admin.setSupervisor(squadId, userId|null)`: the squad must be `playground`, and that user may supervise at most `config.supervision.maxRooms` squads.
- `admin.decideJunior(id, { approve, note, languages })`: approves or declines a junior application; writes `db.juniorApplications` `{ childId, status, languages, note, decidedBy, decidedAt }`.

### §8 Live rooms: new actors
- **supervisor**
  - Who: a facilitator whose user id is `squad.supervisorId` of an Playground squad.
  - Actor `{ role: 'admin', staffRole: 'supervisor', userId }`.
  - Gets the staff view. Joining is observer presence (it doesn't set `facilitator.online`).
  - Commands: `config.supervision.can`, by default `flag`, `flagSeen`, `pause`, `ruleDispute`, `end`.
  - Disputes are ruled `by: 'staff'`.
- **junior**
  - Who: an invited, approved junior.
  - Actor `{ role: 'junior', childId }`.
  - Gets the junior view (first names only; reasons, Ladder moves, Face-offs and rounds; no rubric, judge, flags or disputes).
  - Only command: `suggest`.
  - It is closed by a `removed` event when the lead removes them.
  - The mock serves this through `juniors.join` over the saved room, because the engine is the live engine's.
- Room-end hooks on the server: write `sessionSummaries[sessionId]` and `facQuality[sessionId]` once per room (practice rooms skipped).

### New config keys (the facilitator app's mock sets them if missing; they live in mock/seed.js)
- `features.assistantAI` (false)
- `assistant`
  - `{ enabled, pollSeconds, max, model, effort, maxTokens, timeoutMs, order }`
  - `quiet: { minutes, rounds }`
  - `upset: { feelingLines, quietAfterLossMinutes, flagKinds }`
  - `spotlight: { rubrics, withinMinutes }`
- `supervision: { maxRooms, pollSeconds, can }`
- `summaries: { strengthsMax, noteMax, sendHour, autoApprove, strengths: [{ id, label }], tryNext: [{ id, label }] }`
- `quality: { sessions, metrics: [{ id, label, means, target, minutes?, hours?, format? }] }`
- `training: { passMark, certificatePrefix }`
- `juniors: { minAge, maxPerSession, suggestionsPerSession, helpBands, sameLanguage }`

### Aligned with the live engine's engine (contract at scratchpad/h1/contract-p67.md)
- The console uses these commands: `startFake`/`closeFake` (round 1, when `bonus` has 'fake'), `startSteelman`/`closeSteelman` (round 4), and `nextTurn` (debate).
- It also uses `live.plan(id)` and `live.configure({ sessionId, bonus, format })`.
- It reads this state: `fake`, `steel`, `turn` / `debate.turn`, `teams[].score`, `kind`, `format`, `valuesPack` (name from `config.valuesPacks[pack].name`), and the feed kinds `card`, `fakeReveal`, `steelman`, `turn`, `debateResult` and `teamResult`.
- Summary and quality hooks skip `kind` ∈ practice, versus, finale, catchup.

## 12. Children's app (Phases 5 to 7)

Mock: `mock/student.js`. All functions return Promises and throw `Flicky.ApiError` (`signed_out`, `forbidden`,
`not_found`, `invalid` with `field`). Text content comes back in the child's language. Other children appear by
first name and avatar only. **The server decides every score and XP; the browser never sends one** (extra fields such as `score`
or `xp` are ignored).

#### Config keys (new)

| Key | Shape | Notes |
| --- | --- | --- |
| `levels` | `[name]` | Level names in order, one level per `xp.perLevel` XP. |
| `kidsView.simpleBands` | `['8-10']` | Age bands that see one currency (⭐ = XP) and no Logic / Character numbers. |
| `questionVote` | `{ closeDay, closeTime, options, bank: { <ageBand>: [questionKey] } }` | Weekly close: `closeDay` (0 = Sunday) at `closeTime` in the squad's time zone. `bank` seeds shortlists (keys are the English question text, the question-bank key used by `db.squadQuestion`). |
| `reasoningCheck` | `{ checks: [{ week, from, to }], parts: [{ id, name }], items: { <ageBand>: [{ id, part, q, o[], a }] } }` | `items[].a` is **server-only**. |
| `detectiveCases` | `{ xpPerPoint, points: { trust, link, verdict, best }, bank: [{ id, bands[], title, story, claims[{id,text}], clues[{id,text,trust,points,why}], answer, best, explain }] }` | `trust`, `points`, `why`, `answer`, `best`, `explain` are **server-only** until the child submits. |
| `certificate` | `{ bands, sessions, logic, character, checkGain }` | All must be met. `checkGain` = week-12 check score − week-1 score. |
| `juniors` | `{ bands, minSessions, helpBands: { '<teen band>': ['<band it helps>', …] }, hoursPerMonth, whyMax, strengths[] }` (`helpBands` is a map; `helpsBands` is gone) | Junior facilitator programme. |

Reads the live engine's keys: `seasons`, `places`, `fallacies`, `catchup.days`. **`config.get` must strip server-only keys**
(`reasoningCheck.items[].a`, `detectiveCases.bank[]` answers; today the mock sends all config to the browser).

#### Data

- `questionShortlist[squadId] = { week, options: [key], closesAt, closed, winner?, closedAt? }`
- `questionVotes[squadId][childId] = key` (never returned to any child)
- `squadQuestion[squadId] = { key, text, week, at }` (written when a vote closes; `text` = the English key)
- `reasoningChecks[childId] = [{ week, score, outOf, parts: { <partId>: { got, of } }, at }]`
- `caseResults[childId]['<caseId>@<weekNo>'] = { points, max, xp, marks, verdictRight, bestRight, at }`
- `certificates[childId] = { ref: 'FL-C-1234', at }`
- `juniorApplications = [{ id, ref: 'FL-J-1234', key, childId, familyId, squadId, at, why, strengths[], status, parentApproval: { status, at, by }, staff: { status, at, by, note } }]`;
  `status`: `pending_parent` → `pending_staff` → `approved` | `declined` (or `withdrawn`).
- Read, written by the live engine: `seasonStandings[seasonId] = { squads, cities, countries }` (each `{ id: points }` or `[{ id, points }]`),
  `fallacyCards[childId] = [{ id, at, sessionId }]`, `highlights[sessionId] = [{ feedId, firstName, text, rubric, … }]`,
  `attendance[sessionId][childId] = { attended }`, and (proposed) `catchups[childId][sessionId] = { at }` and
  `debateTurns[childId] = [{ sessionId, at, kind: 'opening'|'rebuttal'|'closing', question, text }]`.

#### Functions

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `questions.shortlist(squadId)` | child in that squad | squad id | `{ squadId, week, options: [{ key, text }], closesAt, closed, tz, myVote, winner }` or `null` | `forbidden` for another squad. Closes the vote if `closesAt` has passed (real backend: a scheduled job). |
| `questions.vote(key)` | child | a key on the shortlist | `{ myVote, changed }` | One vote per child, replaced on a second vote, until close. `invalid` (field `key`) off the list; `invalid` (field `closed`) after close. |
| `questions.result(squadId)` | child in that squad | squad id | open: `{ closed:false, total, closesAt }`; closed: `{ closed:true, total, options: [{ key, text, votes }], winner }` | **Counts only, never who voted what.** Winner: most votes; a tie goes to the earlier option; no votes → the first. Closing writes `db.squadQuestion[squadId]`, which the live room reads. |
| `reasoning.status()` | child | – | `{ due: { week, items: [{ id, q, options }] } \| null, done: [{ week, at }] }` | Due when the child's week is inside a `checks[]` window and that week isn't done. Items by age band, **no answers**. |
| `reasoning.submit({ week, answers: { itemId: optionIndex } })` | child | | `{ week, score, outOf, at, parts: [{ id, name, got, of }], compare, again? }` | Scored on the server. `invalid` (field `week`) when not open, (field `answers`) unless every item is answered. One per week: a repeat returns the first result with `again:true`. Audit-logged. The app shows strengths and growth in words, no marks. |
| `reasoning.results(childId?)` | child (self), parent (own child) | | `{ checks: [{ week, score, outOf, at, parts[] }], compare: { from: { week, score, outOf }, to: {…}, change, parts: [{ id, name, from, to, of }] } \| null }` | **For the parent report :** `compare` is null until both the week-1 and week-12 checks exist. |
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

## 13. Parent app (Phases 5 to 7)

All calls need a signed-in parent and act on the parent's own children only (`forbidden` otherwise, `not_found` for
unknown ids). Creating calls are idempotent. The server decides every score. Other children: first name only.

### Friend links (invite a friend into the same squad)
- `friendLinks.create({ childId })` -> FriendLinkView. One open link per child: a second call returns the same link.
  Errors: `invalid {reason:'no_squad'|'suspended'}`. Code `SQ` + 6 chars, expires after `friendLinks.expiryDays`.
- `friendLinks.mine()` -> FriendLinkView[] for the family. `friendLinks.revoke(id)` -> FriendLinkView (idempotent; families who joined stay).
- FriendLinkView `{ id, code, link (config.links.join + ?join=code), childId, squadId, status: open|full|expired|revoked,
  joinedCount, max, seatsLeft (free squad places), createdAt, expiresAt }`. Never returns joined family ids.
- `full` = joinedCount >= friendLinks.maxFamilies or the squad has no free places.
- Data: `db.friendLinks[id] = { id, code, familyId, childId, squadId, joined: [familyId], max, createdAt, expiresAt, revokedAt }`
  (shape shared with the sign-up and account apps's peek/join).

### Referrals (read only)
- `referrals.mine()` -> `{ code, link (config.links.invite + ?ref=code), discountPct, freeMonths, maxPerYear, joined,
  waiting, capped, earned, used, available, history: [{ at, months, kind: 'earned'|'used' }] }`.
- Reads `familyReferrals[]` (referrerFamilyId = mine, status != void) and `referralCredits[familyId][]`
  (available = sum of `left` where status 'available'). Creates `family.inviteCode` if missing.

### Report additions
- Week 1 vs week 12: `reasoning.results(childId)` .
- `reports.sessionSummaries(childId, n=4)` -> `[{ sessionId, at, question, text, forChild }]`. Source:
  `db.sessionSummaries[sessionId] = { forParents, children: { [childId]: { note } }, question|questionKey, at }` .
  Other children may appear by first name (never a surname); skip sessions the child missed.
- `reports.highlights(childId, n=6)` -> own lines only: `[{ sessionId, feedId, at, text, rubric }]`, from
  `db.highlights[sessionId][]` with `childId` (the live engine now stores it). Text capped at `share.maxChars`.

### Best-reason card
- `share.bestReasonCard({ childId, reportId } | { childId, sessionId, feedId }, showName, consent: true, idempotencyKey)`
  -> `{ id, text, question, week, firstName|null, at }`.
  - `consent !== true` -> `invalid {field:'consent'}`. Key 8–64 chars `[\w-]`. Same key -> same card.
  - Text comes from the stored report/highlight, never from the client. Only the child's first name, if chosen.
  - Stores a consent record `{ id, key, familyId, childId, by, at, source, showName, policyVersion, card }`; audited.
- `share.consents()` -> `[{ id, childId, at, showName, text }]`, newest first.

### Family mode
- `familyMode.questions(childId)` -> `[{ key, text }]` (config.familyMode.questions[band] + questionVote.bank[band]).
- `familyMode.judge({ childId, questionKey, side: yes|no|depends, text, who: child|parent, changedFrom? })`
  -> `{ rubric, points, reason, example, feedback, followUp, hidden }`. Same judge as live rounds (child age only
  for the child). Nothing stored, nothing sent to the squad, no safeguarding report (a parent is present).
  Errors: `invalid` for unknown question, side, who, empty or too long text (limits.reasonMax).

### Watching a session (watch only)
- `observe.status(childId)` -> `{ childId, squadId, mine: { watch, voice, at }, families, watchOptedIn, voiceOptedIn,
  allowed, voice, maxWatchers, ready }`. Counts only.
- `observe.setOptIn({ childId, watch, voice })` -> same view. Stored per squad per family:
  `db.observeOptIns[squadId][familyId] = { watch, voice, at, by }`. voice needs watch.
- Rules: `allowed` = every active family in the squad has watch = true. `voice` = facilitated squad and every family
  agreed to sound. `ready` = `features.parentObserver`.
- Live engine  to add: `live.join(sessionId, { as: 'parent-observer' })`. Server checks: own child in the squad,
  `allowed`, session waiting or live, fewer than `observe.maxWatchers` watchers. View: question, roundName, status,
  facilitator firstName, players `{ firstName, side }` (more only for own children), feed reasons without hidden
  lines, verdicts. No mic or camera; listen-only audio only if `voice`; never recorded. The facilitator and children
  views show a "a parent is watching" badge.

### Parent course
- `course.progress()` -> `{ done: [lessonId], total, count }`, per parent user (`db.parentCourse[userId]`).
- `course.complete(lessonId)` -> same; idempotent; unknown id `invalid`.

### Junior facilitators
- `juniors.list()` and `juniors.parentDecide(id, approve)` . Home shows a card for `pending_parent` applications.

## 14. Sign-up and account (Phases 5 to 7)

Add `friendLinks`, `referrals` and `gifts` to the adapter namespaces (js/flicky/api.js NAMESPACES).

### friendLinks (Phase 5)
| Function | Who | Returns / rules |
|---|---|---|
| `friendLinks.peek(code, { tz? })` | anyone (rate-limited) | `{ code, expiresAt, open, full, closed, squad: { id, name, colour, ageBand, plan, language, gender, valuesPack, tz, days, time, local }, discountPct }`. No names or sender. `not_found` (incl. revoked); `invalid` reason `expired`. |
| `friendLinks.join({ code, childId })` | parent of the child | Moves the child into the friendLink squad if `squads.match` says it fits; adds the family to `friendLink.joined` (not the owner's). `invalid` `field:'friendLink'` with `reason` (age_band, plan, gender, already, full, hours, prayer, expired, not_found, closed). |
| `friendLinks.create / mine / revoke` | parent | Parent app , docs/api/parent.md. |

### referrals (Phase 5)
| `referrals.peek(code)` | anyone | `{ code, discountPct }` for a family invite code; `not_found`. Never says whose. |
| `referrals.mine()` | parent | Parent app . |

Data: `db.familyReferrals = [{ id, referrerFamilyId, referredFamilyId, via: 'friendLink'|'invite', code, at, status: 'pending'|'credited'|'capped'|'void', reason }]` — one per referred family, `void/self` when the email matches the referrer's (normalised). `db.referralCredits[familyId] = [{ id, referralId, months, left, at, status: 'available'|'used'|'void', invoiceIds }]`. Credited on the referred family's first successful payment; capped by `referral.maxPerYear`; voided (if unused) when that payment is refunded and `referral.voidOnRefund`.

### gifts (Phase 7)
| Function | Who | Returns / rules |
|---|---|---|
| `gifts.buy({ idempotencyKey, plan, months, children?, recipientEmail, buyerEmail?, fromName, message?, sendAt?, tz? })` | anyone | `{ gift, providerUrl }`; idempotent per key. `invalid` fields: months, children, recipientEmail, buyerEmail, fromName, message, sendAt. |
| `gifts.confirmMockPayment(id, { outcome, method })` | buyer (mock provider page only; real: webhook) | Paid gift: `status:'scheduled'`, `code`, `expiresAt`, Tabby `instalments`. |
| `gifts.mockProviderInfo(id)` | buyer | gift + `methods` + `tabby`. |
| `gifts.peek(code)` | anyone | `{ code, plan, months, children, fromName, message, status: 'ready'|'redeemed'|'expired', expiresAt }`. |
| `gifts.redeem(code)` | parent | `{ giftId, plan, months, started, again?, summary }`. Starts a trial/ended family's plan with a $0 invoice when the gift covers its children; else credit. `invalid` reason redeemed/expired. |
| `gifts.mine()` / `gifts.refund(id)` | buyer | Refund only unredeemed, within `gifts.refundDays`. |
| scheduled job | server | Emails the code on `sendAt` (`status:'sent'`). |

### Changes to existing functions
- `squads.match` adds inputs `squadGender`, `avoidPrayer`, `valuesPack`, `friendCode`; outputs per squad `gender`, `valuesPack`, `samePack`, `friendLink`; result `friendLink: { squadId, fits, reason }`; `excluded` reason `'prayer'`. Rules in docs/api/onboarding.md.
- `family.signUp` adds `valuesPack`, `avoidPrayer`, `friendCode`, `ref`, `giftCode`, children[].`squadGender`. `finishSignUp` returns `friendJoined`, `referral`, `gift`. `family.addChildren` adds `friendCode`, children[].`squadGender`.
- `family.prefs()`, `family.updatePrefs({ valuesPack?, avoidPrayer? })` (parent).
- `children.correct(id, { squadGender })`.
- `billing.summary` adds `method`, `giftOnly`, `credits`. Invoices add `subtotal`, `credits[]`, `method`. `billing.checkout` gains a `setup` mode (gift-only family saves a method, nothing charged). `billing.confirmMockPayment({ outcome, method })` validates the method against `config.paymentMethods`.

### Data model additions
`squad.gender: 'mixed'|'boys'|'girls'` (portal sets), `squad.valuesPack` (portal sets), `child.squadGender` (only when asked; never in any other family's view), `family.prefs = { valuesPack, avoidPrayer }`, `family.method = { type }`, `family.welcomeUsed`, `db.gifts`.

### Config keys (to move into seed.js)
`regions`, `singleGender`, `prayerTimes` (MOCK values — server must use a real prayer-time source), `valuesPacks` (seed.js already has it), `paymentMethods`, `gifts`, `friendLinks`, `referral.maxPerYear`, `referral.voidOnRefund`, `notify.newsPerMonth`, `billing.pauseReminderDays`, `refunds.bankDays`, `contact.replyHours`, `links.join`, `links.invite`, `links.gift`.

## 15. Admin portal (Phases 3 to 7)

Proposed new sections for API-CONTRACT.md. Full tables are in docs/api/portal.md ("Phases 3–7").
All functions are `admin.*`, staff only (`role:'admin'`), and every rule is decided by the server.

### Permissions
- New permission key `juniors` (owner, safeguarding, programme): `admin.decideJunior`.
- New page `events` (owner, safeguarding, support, programme). Owner now has 17 pages.
- `observe` now includes `flagSeen` (live.js already allows it for admin observers).
- Unchanged keys gate the rest: `safety` (consent forms, consent records, logged data requests, social post approval),
  `billing` (gifts, partner payouts, family referrals, voidReferral, friendLinks), `programme` (shortlists, social drafts,
  squad options, supervisor, tournaments, training sign-off), `settings` (programme settings, owner only).

### Shared shapes the portal reads (written by other apps)
| Table | Writer | Portal use |
| --- | --- | --- |
| `db.safety` (+ `priority`, `kinds`, `sessionId`, `aboutIds`) | live host, parent, child report | queue sorted open → urgent → newest |
| `db.refunds`, `db.invoices` | account | refunds in `review` |
| `db.signups[].signedForm`, `reviewBy` | onboarding | consent form review |
| `db.consents`, `db.dataRequests` (`scope`, `childId`, `executeAt`, `status:'scheduled'`) | account | consent record viewer, requests |
| `db.questionShortlist`, `db.questionVotes`, `db.squadQuestion` | student | counts only |
| `db.familyReferrals`, `db.referralCredits`, `db.friendLinks` | onboarding / account | read-only, void |
| `db.reasoningChecks` | student | aggregates only |
| `db.specialSessions`, `db.seasonStandings`, `db.squadPlans` | live | events, squad plan |
| `db.highlights`, `db.shareConsents`, `db.sessionMeta` | live / parent | social post pool |
| `db.juniorApplications` (array or map) | student / facilitator | approvals |
| `db.trainingContent`, `db.facProfiles`, `M.fac.qualityFor` | facilitator | training and quality |
| `db.gifts` | account | read-only, no codes |

### New tables the portal writes
- `db.tournaments[id] = {id, key, name, kind:'school'|'squad', entrants:[id], startsAt, rounds:[[{id, a, b, winner?, bye?, at?}]], status, createdAt, by}`
- `db.socialPosts = [{id, key, question, lines:[{sessionId, feedId}], text, status:'draft'|'approved', at, by, approvedBy?, approvedAt?}]`
- `db.dataRequests[]` gains `via:'email'`, `note`, `key` for requests logged by hand.
- `db.referrals[]` (partner codes) gains `kind`, `months` and `joins:[{plan, children, at}]` (the checkout writes `joins`).
- `db.squads[id]` gains `city`, `country`, `gender`, `avoidPrayer`, `supervisorId` (set by staff).
- `db.familyReferrals[]` gains `voidedBy`, `voidedAt`, `note` when voided.
- `db.juniorApplications[]` gains `staff:{status, at, by, note}`, `decidedBy`, `decidedAt`, `languages`.

### Functions (signatures)
Phase 3: `flickFairness()`.
Phase 4: `consentForm(signupId)`, `familyConsents(familyId)`, `logDataRequest({familyId, type, note, receivedAt, key})`,
`completeDataRequest(id, {note})` (open only), extended `dataRequests()`.
Phase 5: `questionVotes()`, `setShortlist(squadId, {options, closesAt, key})`, `friendLinks()`, `familyReferrals()`,
`voidReferral(id, {note})`, `reasoningSummary()`.
Phase 6: `setSquadOptions(squadId, {valuesPack, city, country, gender, avoidPrayer})`, `setSupervisor(squadId, userId|null)`,
`tournaments()`, `createTournament({name, kind, entrants, startsAt, key})`, `recordMatch(tournamentId, matchId, winnerId)`,
`clubKit()`, `socialCandidates()`, `socialPosts()`, `createSocialPost({question, lines, key})`, `approveSocialPost(id)`.
Phase 7: `juniorApplications()`, `decideJunior(id, {approve, note, languages})`, `trainingOverview()`,
`facilitatorTraining(id)`, `facilitatorQuality(id)`, `completeTrainingModule(facilitatorId, moduleId)`,
`partnerPayouts({month})`, `gifts()`, extended `referrals()` / `createReferral({…, kind})`.
Settings: `configView()`, `saveSettings({config:{path:value}})`.

### Safety, privacy and money rules (tested in tests/unit/portal-p37.test.js)
- Vote results are totals; no endpoint returns who voted what.
- Reasoning results are aggregates; groups below `analytics.minGroup` are hidden.
- Social posts: only lines with a share consent for that session line, no child's first name, text built by
  the server, approved by `safety` before use, consent checked again on approval.
- Gift codes never leave the server; emails are masked.
- Friend links and junior lists show children's first names only with `students`.
- Viewing a signed consent form is audited.
- Scheduled deletions can't be completed early by staff.
- Voiding a referral only takes back an unused credit.
- Partner payouts carry below `partners.minPayout`.
- Single-gender squads only where `singleGender.regions` allows and only while empty.
- Owner-only programme settings, within listed limits; safety thresholds are not editable from the portal.
- Every create is idempotent with `key` (or a status check for decisions).

### New config keys (set in mock/portal.js if missing; the lead should move them to mock/seed.js)
`flick.fairness {maxGap, minSamples}`, `partners {kinds:{school,tutoring,community,other:{commissionPct, months}},
maxDiscountPct, maxCommissionPct, minPayout:{CUR}, payoutDay}`, `links.partner`, `tournaments {minEntrants, maxEntrants}`,
`schools.clubKit {minutes, groupSize, weeks, sections}`, `social {maxReasons, tag}`, `analytics {minGroup}`,
`questionVote.maxOptions` (read with default 4).

### Junior helpers: who may help (decided 11 Dec)

A teen junior may help in a session only when all three hold, checked at `juniors.invite` and again at `juniors.join`:
1. Their own parent approved (`parentApproval.status === 'approved'`).
2. Staff approved (`staff.status === 'approved'`, set by `admin.decideJunior`).
3. Every non-suspended child in the helped squad has `juniorOptIns[familyId][childId].on === true`.

Otherwise refuse with `forbidden` and `extra.reason` = `parent` | `staff` | `opt_in`. If a family withdraws during a session, the helper's console closes at once. Parent calls: `family.juniorHelpers()` and `family.setJuniorHelpers(childId, on)` (off by default, audited). `eligible` returns counts only (`optIn: {on, of}`), never which family said no. An adult always leads.

### Step-up is per purpose

A step-up confirmation is stored per user + device + purpose (`billing`, `deletion`, `export`, `code`, `children`). A confirmation for one purpose never unlocks another; `reauth` errors carry `extra.purpose`.

## 16. Known gaps to close on the backend

- **Scoring is decided on the server.** Results are written only by the live room when a session ends;
  `sessions.claimRecap` awards recap XP once, from that server-written result. A browser can't set `xp`
  (`children.update` refuses it; puzzles use `children.puzzleAnswer`).
- **Rooms:** one command at a time per session, every timer on the server, the no-show hand-over
  (`config.live.facilitatorNoShowMinutes`), room state never held or sent by a client (section 7).
- **Identity** from the sign-in session only, never from arguments (section 2).
- **LiveKit** tokens minted on the server; `mute` and `pause` revoke `canPublish` (section 7).
- **Sign-in lockouts** per device, per IP address and per family; two-step needs the `verifyLink` challenge (section 2).
- **Step-up is tied to a purpose.** A step-up code is issued for one purpose (`code`, `billing`, `delete`, …) and only
  unlocks that purpose's functions, for `config.security.stepUpMinutes`.
- **Referral credit** (the referrer's free month) is held until the referred family's first payment is past its refund
  window, so a refund never leaves a used free month; self-referral (same person, card or address) earns nothing.
- **Payment webhooks** are idempotent: keyed by the provider's event id, a repeated event changes nothing.
- **Gifts:** the buyer manages (views, refunds) a gift with a buyer token sent by email, not by the gift code.
- **Copy:** `F.L()` fills `{placeholders}` as given; the caller escapes values (`F.esc`) before they go into HTML.
- **The trial** (section 9, "The trial") is worked out on the server from the family's first real session.
- **Flick (Flick)** is a rule judge in the prototype (`M.flick.judge`, section 8). The real one calls the
  Anthropic API from the server only, never from the browser, and only when `features.flickAI` is on.
- **Video, voice input, payments, Google and Apple sign-in** are switched off in `config.features`.
  The screens show a clear "coming soon" state, and the functions reject with `unavailable`.
- **Payments.** `billing.checkout` and `manageMethod` open the payment provider's own page (Stripe). The browser
  never sees card details. `confirmMockPayment` and `mockProviderInfo` are prototype-only.
- **Email.** Sign-in links, reports, recaps, invites and data-request confirmations are sent by the server.
  Contacts in the mock use `.example` addresses.
- **Server only:** Flick's word lists and the AI call must run on the server. The prototype runs them in the host tab.
- **The question key:** the session needs its question's stable key (the question bank id, not translated text) for the
  Catch Flick bank and the evaluation.
- **Alerts:** a real alert to the safeguarding team for urgent flags (email or SMS), with an on-call rota.

## 17. Decisions waiting for the product owner

1. A parent sees only their own child's words in a safety incident; other children appear by first name only. The data export lists only how many other children were involved.
2. The invite code a parent shares with friends (`family.inviteCode`, `FL-…`) is separate from the family's 6-digit
   sign-in code.
3. The Ladder meter fills at 6 Sparks (`scoring.meterFull`); see DECISIONS.md.
4. Sign-up order is now: name, children, plan, time, safety, done.
5. Arabic and French wording is a draft (all translations need a native reader). Indonesian is retired (`_archive/i18n-id/`).

## 18. Testing

```bash
npm test            # unit tests: the mock's permission rules and each app's data use
npm run test:e2e    # browser journeys: sign up, child sign-in, scoring, parent report, safety, languages
npm run serve       # the prototype at http://localhost:5203
```

Point the same tests at your adapter: they call `Flicky.api` only, so a test that passes against the mock and fails
against yours shows a difference in behaviour.

## 19. Session cards (`cards`)

Collectible session cards: one card for every session a child takes part in, in Season sets. Full detail:
`docs/api/cards.md`. Mock: `mock/cards.js`. Drawing: `student/session-card.js`.

| Function | Caller | Output | Must check |
| --- | --- | --- | --- |
| `cards.mine()` | child | `{ childId, sharing, perWeek, season, cards: [card] }` | own cards only |
| `cards.forChild(childId)` | parent | same | parent of that child only; staff and other families `forbidden` |
| `cards.sendToParent(cardId)` | child | card with `sentToParent` | own card only (`not_found`); idempotent |
| `cards.setSharing(childId, on)` | parent | `{ childId, sharing }` | parent of that child only; boolean (`invalid`); audit log |

- A card holds only the child's first name, avatar colour, world, the session question, their Sparks, stand, one
  highlight, squad name, date, Season week and number. Never a surname, age, photo, other children or anything said.
- One card per child per session (idempotent), made when the session ends; practice and catch-up rooms make none.
  Missing a session never removes or locks a card. No random draws and nothing paid.
- Highlight and rarity come from `config.cards` (highlights in priority order; rarities by `any`/`all` facts).
- Sharing is off by default (`config.cards.sharingDefault: false`). While off, the child can only send a card to their
  parent. The session room's results should carry each child's stand (`side`) so the card can show it.

## Live room v2: raise hand in Playground, practice timing, starters (2026-12-11)

Details: `docs/api/ladder.md`, "The room, v2". The server (live room function) must:

- Run **practice** rooms on Flick's timers, like Playground (`byFlick`: `plan === 'playground' || kind === 'practice'`).
- Cap Spot the fake to the round's remaining time, with a floor of `config.spotFake.minSeconds`; don't open it after the round's time is up.
- Accept `{ type: 'hand', up }` from children in rooms Flick runs (not debates): keep a queue `[{ childId, at }]`; when no Face-off or bonus moment is on, call the present, unpaused child with the lowest `spoke` count (ties: earliest hand); give them `config.live.handSpotlightSeconds`; accept one `say` from them in any round (no try used, line spotlit), then move on. Emit `hand`, `called`, `callEnd`.
- Accept `{ type: 'typing', on }` from children (not paused) while the session is live. Set `players[id].typing` in every child's view and emit `typing` `{ childId, on }` to the room. Never carry what is typed. Clear it after `config.live.typingSeconds` (default 6) with no new `on`, when the child sends a line, is paused or removed, goes offline, or the session ends. Clients send `on: true` at most every 3 seconds while typing and `on: false` when the box empties.
- Send each child `view.hands = { up, pos, called }` with **only their own** queue position; never the queue itself.
- Add `world` to each player in the view.
- Serve `config.live.starters` and `config.live.handSpotlightSeconds` in public config.
- Add `side` (the child's stand at the end) to each session result and `sessionScores` entry.
