# Live session room API (`ladder/`, mock in `mock/ladder.js`)

`ladder/` is the child's side of a **live session room**: the squad plays five rounds together (`config.live.rounds`:
Take a stand, Give your reason, Face-off, Catch Flick, Rethink) with a facilitator (Squad Live) or Flick (Playground), and
moves on **the Ladder**: each child has their own step (1 = top). A signed-in **child** opens it
from the student app. `F.boot({ app: 'ladder', roles: ['child'] })`, sign-in at `../onboarding/#signin-kid`.

| URL | What it does |
| --- | --- |
| `ladder/?session=<id>&from=student` | Joins that live session (`live.join(id)`). The id comes from `sessions.upcoming()`. |
| `ladder/?practice=1&from=student` (or no `session`) | Practice room with Flick's practice buddies (`live.practice()`). The Ladder moves during the game but **doesn't count**. |

The page renders only from the room's state and events (`mock/live-engine.js` view). It never scores anything itself
and never sends `judge`: scoring is the server's (the rubric in core, Flick AI in Phase 3). Scoring comes from
`config.scoring`, costumes/ladder from `config.costumes`; nothing is hard-coded in the page.

Errors: `signed_out`, `forbidden`, `not_found`, `invalid` (with `opensAt` when the room isn't open yet), `locked`
(paused or muted by the facilitator), `unavailable` (reconnecting).

## Functions the page uses

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `live.join(sessionId)` (core) | child in the session's squad | session id | room `{ me, state, status, on(), send(), leave() }` | `forbidden` for other squads. `invalid` + `opensAt` before the room opens (`config.live` opens it 15 minutes early). `not_found` for unknown ids. The state a child gets has **only their own first name**; squad-mates by first name only; the facilitator by first name. |
| `room.send(cmd)` (core) | child | `side {side}`, `say {text}`, `hand {up}`, `mic {on}`, `faceoffLine {text}`, `vote {pick}`, `catch {flaw, text}`, `dispute {feedId, text}` | events (`said`, `points`, `moved {childId, from, to, why}`, `queued {childId, against}`, `faceoff`, `faceoffResult`, `character`, `spotlight`, `mute`, `pause`, `floor`, `ended`, …) | Facilitator commands are `forbidden` for children. Any `judge` from a browser is ignored. There is no `challenge` command: the server queues a Face-off in Give your reason when two children on opposite sides each reach `config.scoring.faceoffAt` Sparks (one Face-off per child per session); round 3 plays it. |
| `media.connect(sessionId)` (core) | child, Facilitated squads only | session id | `{ available, mic, cam, setMic, setCam, on, leave }` | Rejects for Playground squads. Camera button only shows when `available`, always off by default. |
| `live.practice()` (this mock) | child with a squad | none | `{ sessionId, practice: true, minutes }` | `invalid` (field `squad`) with no squad. Opens a short room for the child's own squad with bots. **Nothing it does may change the real Ladder, attendance or badges.** |
| `sessions.lastResult(childId)` / `sessions.claimResult(childId)` (core) | the student recap | child id | the result below | Own child only. |
| `practice.goals()` (student mock) | child | none | the squad promises shown in the waiting room | |

## The waiting room

Before `status: 'live'`: countdown to `startsAt`, who's here (first names, online dots), the facilitator's first name
(Facilitated) or "Flick runs this session" (Playground), today's question, a mic check (Facilitated: `getUserMedia` level
meter for 10 s, or Skip; the stream is stopped straight after and nothing is recorded), and the squad promises.
A child who joins after the start sees "You joined in round N, jump in!".

## Connection

`status: 'reconnecting'` shows a calm banner ("Reconnecting… Your Sparks are safe.") and disables every button. When the
room is back online the page redraws from the full state. Paused or muted children get a friendly message, not an error.

## The live result (written when the room ends)

Core `finish()` writes `db.sessionResults[childId] = { sessionId, live: true, at, claimed: false, earned (Sparks),
stepFrom, stepTo, steps, ladderCounts, logic, character, characterPoints: { honesty, fairness, humility, kindness },
moves: [{ type: 'up'|'faceoff'|'faceoffLost', from, to, at }], changedMind, reasons, caught, ladder: [{ id, firstName, step }] }` (steps: 1 = the top of the Ladder).

`mock/ladder.js` adds (via `Flicky.mock.liveHooks`):

- `line` (the child's best reason), `example`, `faceoffs: [{ vsId, challenger, won }]`.
- For a practice room: `practice: true`; Core puts back `db.ladder[squad]`, `db.ladderAt[squad]` and facilitator progress
  from the snapshot `db.livePractice[id] = { startsAt, ladder, ladderAt, facProgress }`, and removes the attendance record.

It holds **ids and first names only, never other children's surnames or private fields**. The real server should write these fields itself
(see "Core changes" below).

## Rules the backend must enforce (the page already follows them)

- Sparks (`config.scoring`): a reason `reason`, a real example `example` more, changing your mind for a good reason
  `changedMind`. `meterFull` Sparks in a session move the child up one step (`why: 'sparks'`).
- Face-off: queued in Give your reason (above); the challenger is the child lower on the Ladder; the squad votes for the
  stronger reason; the winner moves up (`why: 'faceoff'`). `scoring.vote` is 0: voting earns nothing.
- Character points (Honesty, Fairness, Humility, Kindness) come from Flick and, on Squad Live, the facilitator. A child
  sees only their own (`players[me].character`, feed `character`).
- `maxDropPerSession`: nobody drops more than one step in a session, and nobody loses a step while away.
- Removed: `challenge` and `redo` commands, second chance, rising boost, rows and seats, Fair Play.

## Settings

- The Ladder is drawn as a staircase (top step on the inline end). No view toggle.
- Mic and raise-hand only in Squad Live squads. The camera only when `config.features.video` is on.
- Prototype: `?bots=0` turns the demo bots off; `window.__flickyRoom` is the room (only when `Flicky.mock` exists).

## Core changes the page would like

- `live.practice()` as a real endpoint (it is in this mock only) with its own session id, so it can't collide with the
  `<squad>_demo` demo session.
- `line`, `example` and `faceoffs` in the result written by `finish()`, not by a mock hook (hooks run only in the host tab).
- `config.live.opensMinutesBefore` (the pages fall back to 15).

## Flick in the room (Phase 3)

Flick's rules, the safety filter and the commands below are in `mock/live-engine.js`; the prompt and the fallback are in
`docs/api/flick.md`.

**Your own lines.** The child's view keeps Flick's call on their own lines only: `rubric`, `judge`, `feedback`,
`followUp`, `i18n`, `source`, `safety` (`{ kinds, what, priority }`), `redacted`, `dispute`. Other children's lines carry
none of these, and a hidden line of someone else's is not in the feed at all. Nobody's view has `original`.
- A scored line shows Flick's feedback and follow-up under it. A line that scored nothing gets Flick's nudge
  (`feed.kind: 'nudge'` with `feedback`, `followUp`, `rubric`).
- `i18n: true` means the copy is config English: the page runs it through `L()`. Otherwise it is the AI's own words in
  the child's language: shown escaped.
- `hidden: true` → "Flick hid this message, so only you can see this note" and the kind reason. `redacted: true` → the
  text already has `•••`, plus a 🔒 note from `config.flick.safety.messages`.

**🚩 Tell a grown-up** (header, waiting room, and inside a Face-off; 44px, 40px on phones). The sheet asks what happened
in kid words (`config.flick.safety.childCategories`: unkind, private, upset, other), then, optionally, which squad-mate
(by first name) and more words. Sending calls `safety.childReport({ category, text, sessionId, aboutId, key })` (see
student.md) and then `room.send({ type: 'report', category, aboutId, reportRef })`. The room flags it to the facilitator
at once. It works while paused and in the waiting room. Limit: `config.flick.safety.childReportsPerSession`. The child
sees a calm thank-you and never learns what happens next to anyone else.

**Catch Flick** (round 4, `config.flick.catchFlick`). State: `view.catch = { id, textKey, open, endsAt, triesLeft, winner,
flaw }` (`flaw` is null while open). Feed kinds: `catch` (`textKey`, translated with `L()`), `caught` (`childId|null`,
`flaw`), `catchMiss` (own only: `sensible`, `rightFlaw`, `triesLeft`). The dock shows the argument, the flaws as big
buttons, then a box for "why". Command `catch { flaw, text }`. Events `catch`, `catchTry` (own only), `caught`.

**Challenge Flick.** "🤔 Challenge Flick" under the child's own line (not on hidden lines, `example` or
`changedMind`), while `view.disputesLeft > 0`. A sheet asks why; command `dispute { feedId, text }` (at least
`config.flick.disputes.minWords` words; the safety filter runs on it). `view.disputes = [{ id, feedId, status:
'open'|'upheld'|'kept', pointsAdded }]`. Events `dispute`, `ruled`, `character` reach only the child concerned; an upheld challenge earns a Fairness point.

## Phases 6 and 7 (see the contract draft for every field)

- **Catch-up:** `ladder/?catchup=<missed sessionId>` calls `live.catchup(id)` then `live.join(roomId)`. Alone with bots,
  run by Flick, same question; the Ladder stays as it is, Sparks × `config.catchup.xpPerPoint` become XP. `live.catchups(childId?)` lists
  what may be caught up (`config.catchup.days`).
- **Spot the fake** (round 1 bonus) and **Steelman** (round 5 bonus): `view.fake`, `view.steel`; commands `fake { answer,
  text }`, `steelman { text }`; staff `startFake/closeFake/startSteelman/closeSteelman` (Playground opens them by itself).
  Pictures are described in words with an emoji; never real photos of people.
- **Catch Flick** now shows `catch.options` only. The first right catch earns a **Fallacy card** (`config.fallacies`,
  `live.fallacyCards`).
- **Squad vs squad / finale** (`view.teams`, `view.kind`): squad scores bar, first names only, the Ladder doesn't change.
- **Formal debate** (`view.format === 'debate'`, 14–16): steps Pick a side · Opening · Rebuttal · Closing, timed turns
  (`view.debate.turn`), only that side speaks; Flick scores each speech; staff `nextTurn`.
- **Values pack** (`view.valuesPack`, `config.valuesPacks`): the waiting room's promises and the nod wording.
- **Voice input**: "🎤 Say it" in the type box when `config.features.voiceInput`, the browser has speech recognition and
  `players[me].voice` (text room, age ≤ `config.voiceInput.maxAge`). Words appear in the box to check; nothing recorded.
- **Parents watching**: `view.watching` shows a "👀 n grown-ups are watching" badge. Parents join with `live.join(id, { as: 'parent-observer' })` (watch only, every family opted in, `features.parentObserver`).
- **Faceoffs**: the vote waits for both lines (`faceoff.sent`); queued faceoffs and redos re-run every check (`faceoffCancelled`).

## Later phases

- Flick-written recap notes for the facilitator.

## The room, v2 (2026-12-11): raise hand in rooms Flick runs, Room look, starters

No new API functions; new room commands, view fields and config.

- **Rooms Flick runs** (`byFlick`): Playground, catch-up (which is Playground) and **practice** rooms (no facilitator,
  whatever the squad's plan). They move on by `config.live.playgroundShares` timers. Squad Live rooms are unchanged.
- **Spot the fake timing:** in a timed room it stays open at most until the round ends, but never less than
  `config.spotFake.minSeconds` (default 20); the round waits for it if needed. It never opens after the round's time is up.
  (Fixes practice rooms sitting on Spot the fake for over a minute.)
- **Raise hand (rooms Flick runs, not debates):** `room.send({ type: 'hand', up: true|false })` joins or leaves the
  queue. When no Face-off, Catch Flick, Spot the fake or Steelman is on, Flick calls the child who has spoken least this
  session (`players[id].spoke`: reasons, speeches, earlier calls), then whoever raised first. The called child holds the
  spotlight for `config.live.handSpotlightSeconds` (default 30) and may send one `say` in **any** round: it uses no try,
  is spotlit (`spotlit: true, called: true`) and ends the spotlight. Events: `hand { childId, up }`, `called { childId,
  endsAt }`, `callEnd { childId, why: 'time'|'spoke'|'down' }`; feed item `{ kind: 'called', childId }`.
  Child view: `hands: { up, pos, called: { childId, endsAt } | null }` where `pos` is **only this child's own** place
  (1 = next); `null` in Squad Live, where the facilitator's `giveFloor` stays. The server must never send the queue.
- **Players** carry `world` (their profile world: a theme id, not personal data) for the avatar badge.
- **Room look** is a display preference only (`localStorage 'flicky-room-look-<childId>'`, `Flicky.kids.roomLook`);
  nothing is sent to the server.
- **Sentence starters:** `config.live.starters: [{ id, text }]`, translated with `L()`; `…` marks a gap to fill.
