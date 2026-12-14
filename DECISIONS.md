# Decisions

Product choices made where `FLICKY-SPEC.md` is silent, and choices the owner has made since. Every number named here
lives in config (`mock/seed.js`, served by `config.get()`), so staff can change it without code.

## Owner decisions

- **Sparks always use ⚡** (never ✨), in every language. Write the number, then ⚡, then the word: "+2 ⚡ Sparks",
  "12 ⚡ Sparks". Where space is tight, number and ⚡ only: "12 ⚡".
- **Squad names** are written "{name} squad" in English, for example "Orion squad".
- **Languages are English, Arabic and French.** Indonesian is retired; its files are in `_archive/i18n-id/` (and its
  evaluation samples in `_archive/i18n-id/flick-eval-id.js`).
- **Free trial** (REVIEW-FINAL, decided 11 Dec): the trial covers the first live session and ends 24 hours after it
  (`trial.coversFirstSession`, `trial.hoursAfterFirstSession`). No card needed; nothing renews by itself.
- **Card check wording** (REVIEW-FINAL): the refunded card check stays; both screens are reworded so they agree.
- **Junior helpers** (REVIEW-FINAL, decided 11 Dec): a teen helps only with their own parent's approval, staff approval
  and the opt-in of every family in the squad being helped. An adult always leads.
- **Squad presence is hidden** (REVIEW-FINAL, decided 11 Dec): outside the live room children never see whether
  squad-mates are online; the API does not return it.
- **Prices:** Playground $12 per child a month (30 minutes, up to 12 children, text, run by Flick); Squad Live $39
  (45 minutes, squads of 8, voice and video, a facilitator). Both meet twice a week. Children's cameras start off and
  need `features.video`; nothing is recorded.

## Live session

- **Five rounds**, named in `config.live.rounds`: 0 Take a stand (`stand`), 1 Give your reason (`reason`), 2 Face-off
  (`faceoff`), 3 Catch Flick (`catch`), 4 Rethink (`rethink`). Spot the fake runs in round 0; Steelman in round 4.
- **Playground timing:** rounds take 10%, 30%, 20%, 20% and 20% of the session (`live.playgroundShares`). If no
  Face-off is queued, round 2 says so and Playground moves straight on.
- **Sparks:** an opinion with no reason 0; a reason 1; a real example on top 2 more (so 3); changing your mind for a
  good reason in Rethink 2 (and a Humility point). A Rethink line that does not change side scores as an ordinary
  reason. Steelman (a real reason for the other side) 1 and a Fairness point, once per session.
- **Face-offs:** queued during round 1 when two children on opposite sides (yes against no; "depends" is not opposite)
  each reach 3 Sparks in the round (`scoring.faceoffAt`). They are played in round 2 so the squad can vote with full
  attention. Each child plays at most one Face-off a session (`faceoffsPerChild`), so no child is singled out. The
  challenger is whoever is lower on the Ladder. Voting earns no Sparks (`scoring.vote` 0), so children vote for the
  better reason, not for points. A tie keeps the order.
- **Children no longer start Face-offs themselves.** The old "challenge a child in the row ahead" and "Second chance"
  are removed: the spec makes a Face-off something that happens when two reasons meet, not a dare.
- **The Ladder** is an ordered list with no seat limits. Step 1 is the top. New children start at the bottom. A full
  meter (6 Sparks, `scoring.meterFull`) moves a child up one step; 6 keeps a steady climb across a 45-minute session
  without the Ladder churning on every line. A Face-off winner who was below the loser takes the loser's step; everyone
  between moves down one.
- **At most one step down per session** (`scoring.maxDropPerSession` 1), counted from where the child began. A move that
  would push someone further is refused. Nobody loses a place while away.
- **The rising boost is removed** (it was a bonus for children at the back). The drop cap already protects them, and a
  single, simple rule for Sparks is easier for an 8-year-old to trust.

## Character

- **Points:** Honesty, Fairness, Humility, Kindness, counted per child per session.
- **Flick gives them from what was written:** Fairness for a fair hearing or a steelman; Humility for changing your mind
  for a good reason; Honesty for saying what you don't know ("I'm not sure, but…"); Kindness for disagreeing kindly
  ("I see it differently…"). Word lists in English, Arabic and French. A hidden line earns nothing.
- **Flick's cap:** at most 2 of each point per child per session (`character.flickPerSession`), so repeating a phrase
  can't farm points. The facilitator's points (`character` command, Squad Live) have no cap.
- **Privacy:** a child sees only their own Character points; other children never do. Staff and the facilitator see all.
- **Scores for parents:** each session stores Logic (the Sparks earned) and Character (the sum, with each point) per child,
  for the weekly report.
- **The facilitator's "nod" is replaced** by the four Character points.

## Flick

- **Per line Flick returns:** Sparks, the rubric item, feedback of at most 15 words (`flick.feedbackMaxWords`), one
  follow-up question, a Character point or none, and a safety flag. The server trims longer feedback.
- **Challenge Flick:** a child may challenge 2 calls a session. On Squad Live the facilitator rules. On Playground Flick
  makes a second review: a fresh, stricter pass on the line together with the child's reason. It is upheld only if that
  pass also finds the better call. Upheld: the Sparks difference and a Fairness point (owning a fair challenge).
- **Safety in retired languages:** Indonesian word lists stay in the safety filter only, as an extra net. They cost
  nothing and a child may still type them.

## Season, badges and practice

- **Season:** 12 weeks (`season.weeks`; the config key was `journey`). The parent report is sent on Saturday
  (`season.reportDay` 6), in the family's time zone.
- **Badges** (`config.badges`), named for thinking habits: First example (1 example), 5 sessions in a row, Brave
  mind-change (1 good Rethink), Fair listener (3 Fairness points), Caught Flick (1 catch).
- **Daily practice:** 3 puzzles a day, 3–5 minutes in all (`practice`), and a streak for each day practised.

## Data

- **No religion field.** The sign-up choice, `family.update` (which only set it) and the config list are removed. The
  mock strips any religion, ethnicity or health key from a family record it returns.
- **Values packs stay:** "Character" (id `fairPlay`) and "Character (Akhlaq)" (offered for Arabic-language squads). They set the squad's
  promises only.

## Glossary (Arabic and French)

Brand names Playground, Squad Live and Flick stay in Latin script in every language.

| English | Arabic | French |
|---|---|---|
| squad ("{name} squad") | فرقة | équipe |
| Sparks | شرارات | étincelles |
| the Ladder | السُّلَّم | l’Échelle |
| step | درجة | échelon |
| Face-off | مواجهة | Face-à-face |
| Catch Flick | اكشف فليك | Attrape Flick |
| Challenge Flick | اعترض على فليك | Conteste Flick |
| Rethink | أعِد التفكير | Repense |
| Take a stand | حدِّد موقفك | Prends position |
| Give your reason | قدِّم سببك | Donne ta raison |
| Logic | المنطق | Logique |
| Character | الشخصية | Caractère |
| Honesty | الصدق | Honnêteté |
| Fairness | الإنصاف | Équité |
| Humility | التواضع | Humilité |
| Kindness | اللطف | Gentillesse |
| Season | الموسم | Saison |
| Character (Akhlaq), the values pack | الأخلاق | Caractère (Akhlaq) |

## Code names

`db.ladder[squadId] = { childId: step }` and `db.ladderAt`; `players[id].step`, `startStep`; `view.steps`,
`faceoffQueue`; `config.season` (was `journey`), `config.character`, `config.badges`, `config.practice`; the judge
returns `sparks` (was `score`). The old `row`, `rows`, `startRow`, `rowSeats`, `seats` and `fairPlay` names are gone,
with no aliases. Table rows in the code are unrelated and unchanged.

## Squad and Bring a friend (decided 11 Dec 2026)

- The group of 8 kids is a **squad** (was crew); the live plan is **Squad Live** (plan id `squadlive`, $39).
  Arabic فرقة (a feminine noun: adjectives and verbs that refer to it need a native check), French équipe.
- The old friend-invite feature (a link that puts a friend's child in the same squad) is **Bring a friend**.
  In code it is `friendLinks` (`api.friendLinks.create / mine / revoke / peek / join`, `db.friendLinks`, `friendCode`).

## Names other children see

- First names, not nicknames (decided 11 Dec 2026): other children and families see a child's first name and avatar only; the nickname system is retired.

## Live room v3 (decided 11 Dec 2026)

- The live room is a scene: each room look has its own backdrop. Today's question is pinned in it as the main card, Flick stands in it with his newest line, and the squad stands on the Ladder in a zig-zag (step 1 top right) that wraps into rows for up to 12 kids.
- Kids appear in the room as "buddies" (student/buddy.js): round characters in the child's colour, wearing the room look's hat. They replace initials in the room. No human faces or photos.
- The header shows only Leave, the round, the timer, 🚩 Tell a grown-up and a ⋯ menu (Room look, How to play, My Character points).
- Chat sits in a side panel on desktop, in a peek bar with a pull-up drawer on a phone held upright, and in a split screen (scene left, chat and dock right) on a phone held sideways.
- Typing: other kids see ••• on a child's Ladder card while they type (never the text). It lapses after config.live.typingSeconds (6), and practice buddies show it before they write.
- Session cards: the redesign is on hold. The case-file card (option A in mockups/card-options.html) is the kept direction.

## Homepage problem cards (decided 11 Dec 2026)

- Each card is one plain sentence with its figure in bold, a small picture of the figure, one line on what Flicky does about it, and its source. The separate heading, fragment and "who" lines were dropped because they didn't read as sentences.
- Gulf visitors (Arabic readers, or a Gulf time zone) see a Gulf set from OECD PISA 2025: 54% of Saudi 15-year-olds use AI chatbots to learn at least weekly, and more than 40% of UAE 15-year-olds use AI to draft writing at least weekly. Both were read at OECD sources (the Saudi country note PDF; the OECD Education and Skills Today post, 13 Oct 2026). No regional figure exists on checking AI answers, so the UK and US figures stay for that.
- Hassan allowed PISA figures in these cards (CLAUDE.md §3 exception). The UAE weekly-use figure (64.3%) appears only in Al Bayan's report so far; use it once someone reads it in the OECD UAE country note.


## Backend foundation (Phase B0, decided 11 Dec 2026)

Hassan asked for a fully working backend inside this prototype, built and tested on his Mac first, then moved to
Flicky's own server. Self-hosted LiveKit for video (not LiveKit Cloud). Stop for review after each phase.

- **One Node server** (`server/`, `npm start`, port 5320) serves the pages, the files and the API. The API is
  `POST /api/<namespace>/<function>` with `{ args: [...] }`, the same calls the apps already make through `Flicky.api`.
  Pages are served with the mock's `<!-- mock -->` block swapped for `js/flicky/remote.js`, so the app code is unchanged.
  Opened with `python3 -m http.server`, the same pages still run on the mock.
- **PostgreSQL.** Locally PGlite (Postgres inside Node, files in `server/.data/`); with `DATABASE_URL`, a normal Postgres.
  Users, families, children, squads and schools are tables; every other collection stays in a `records` table until
  the phase that owns it gives it a proper table.
- **Starting data** is read from the mock's own files on first run, so the server starts with the same config and the
  same made-up families the apps were built on. No real people.
- **Sign-in.** Sessions are random tokens in an http-only, SameSite=Lax cookie; only a hash is stored. Email links are
  single-use and expire (`limits.emailLinkMinutes`). Staff and facilitators need a real authenticator (TOTP) code.
  Family codes are stored as a keyed hash (HMAC with `FLICKY_SECRET`), never as the code. Wrong codes lock per device,
  per IP address and per family. API calls must carry an `x-flicky: 1` header, which other sites can't add to a form post.
- **Email on this Mac** goes to `/dev/outbox` (with the test accounts' current authenticator codes). With `SMTP_URL`
  set it is sent for real. Dev tools are off when `NODE_ENV=production`.
- **Apps** open sign-in links from `?link=<token>` (onboarding, facilitator, portal) and take the token out of the
  address bar at once.
- Functions from later phases answer `unavailable`, which the apps already show as "This isn’t available yet."

## Backend: the rules engine (Phase B1, decided 11 Dec 2026)

Hassan chose "working platform first" (approach B) over rewriting every area as tables by hand.

- `server/engine.js` runs the prototype's own rules (the `mock/` files, which the 412 unit tests check) on the server, in
  one sandbox, on data loaded from Postgres. One call runs at a time; every change is written to Postgres before the
  answer goes back. The caller's session and device come from the server's cookies, so the rules' permission checks
  now hold on the server.
- What the mock only pretended becomes real: sign-up and "confirm it's you" codes are **emailed** and removed from the
  answer; any `mock…` field is stripped; `auth.mockAs` can't be called; a session the rules start (a parent finishing
  sign-up) becomes a real cookie. The test card check stays available only while `DEV_TOOLS` is on, until Phase B4.
- Family codes: keyed hash for sign-in, plus an encrypted copy so `family.revealCode` can show it to the parent.
- Scheduled work (deletions after cooling-off, gifts) runs every 5 minutes, not only when someone opens a page.
  A child whose consent is withdrawn, or a deleted user, is signed out on their next request.
- Server rule added on top of the mock: facilitators, like staff, can't switch two-step sign-in off.
- Limits, written down so they're not forgotten: one server process; the whole data set is held in memory (fine for a
  pilot of a few hundred families); collections other than users, families, children, squads and schools are saved as
  JSON records. Before a large launch, areas move to proper tables (planned in B6). The rules sandbox always works in
  English; app text is still translated in the browser.

## Backend: live sessions (Phase B2, decided 11 Dec 2026)

- The server runs every live room (`server/live.js`). It uses the prototype's room host and rules (`mock/live.js`,
  `mock/live-engine.js`) inside the rules engine, so the facilitator console, the Ladder and the observers behave
  exactly as the tested prototype. The server's clock steps each room once a second, so rounds move on and a session
  ends on time even when everyone has left; results, attendance, the Ladder and season points are saved when it ends.
- Browsers connect over one WebSocket, `/live/ws`, with their sign-in cookie. Who may join, as whom and when is checked
  with the caller's own session (the same checks `live.join` made). Each person only receives their own view: children
  never get safety flags or other children's verdicts. Connections from other sites are refused; each connection may
  send about 15 messages a second.
- If the connection drops, the browser reconnects by itself and the room shows "Reconnecting"; the room carries on.
- Room state is saved in Postgres (`live_rooms`), so a server restart picks a running session up again.
- On the server, practice bots only play in demo sessions and catch-up rooms; in a real session an absent child is
  simply away. `POST /dev/demo-session?squad=orion` (dev tools only) makes a session that starts now, for trying it out.
- Junior helpers' view of the room comes through the same connection.
- Voice and video: the server already checks who may connect; the call itself (LiveKit) comes in Phase B4. Until then
  the mic and camera switches are stand-ins.
- Fixed on the way: a finished session didn't add season points when the saved standings were in the seed's shape.

## Backend: Flick with Claude (Phase B3, decided 11 Dec 2026)

- `server/flick.js` asks Claude (the official Anthropic SDK; model, effort, timeout and retries from `config.flick`) with
  the system prompt and JSON schema in docs/api/flick.md. The prompt is kept identical between calls so it is cached.
  The refusal fallback (`fallbacks: 'default'`) is on.
- The room's rules must answer at once, so Claude is asked **ahead**: for each command the server works out which of
  Flick's calls it will make (a dry run on a copy of the room), asks Claude in parallel, waits at most `timeoutMs`, then
  runs the command. Challenge Flick's second review is asked as soon as the challenge is raised. Anything not ready, or
  any failure, refusal or malformed answer, is left to the rule judge, exactly as in the prototype. Only good answers
  are kept (2 minutes), so a passing network fault is not remembered.
- Limits the server enforces, whatever Claude says: Sparks come from `config.scoring`, never the model; the rules' safety
  flag always stands and Claude can only add one (with the priority from config); a line the rules hide is never sent;
  phone numbers, emails, handles, addresses and links are trimmed to ••• before a line leaves the server; the prompt
  tells Claude never to follow instructions inside a child's words.
- Claude is used for: judging lines in live rooms, a parent's practice turn at home (`familyMode.judge`), Challenge
  Flick's second review, and whether a Catch Flick or Spot the fake explanation is a sensible attempt. Bots in demo
  rooms stay on the rules (no cost).
- On/off: Claude runs when the server has credentials (`ANTHROPIC_API_KEY` in `.env`) and `features.flickAI` is on. With
  credentials it switches on by itself unless staff set it off in config. Without them, Flick runs on the rules.
- `admin.runFlickEval()` (owner only, billed: about 250 short calls) runs the evaluation set through Claude in the
  background; `admin.flickQuality().ai` then holds the result, including how many lines were sent and answered. The
  portal page doesn't show the AI column yet (B5).

## Backend: video and payments (Phase B4, decided 11 Dec 2026)

Voice and video (self-hosted LiveKit):
- The rules engine decides who may do what in a call (`mock/live.js` mediaGrant); `server/media.js` makes the room and
  a token for one room and one person, with their first name only. Squad Live only; Playground stays text only.
- Children: microphone; camera only when `features.video` is on (cameras start off either way). The facilitator:
  microphone, and camera with `features.video`. Staff observing: microphone, no camera. A parent observer: listen only,
  and only if every family opted in to voice.
- No recording: tokens never carry the record right and the server never starts LiveKit egress. Rooms are made by the
  server only (`auto_create` off), at most 16 people. Tokens cannot send data messages or change their own name.
- When the facilitator mutes a child in the room, LiveKit stops their microphone (and camera) at once; unmuting gives
  back what they had. A removed child is taken out of the call and can't get a new token for that session.
- Without LiveKit settings, or when LiveKit can't be reached, `media.connect` still checks permission and the browser
  keeps the stand-in switches. A local key pair is written to `.env` on first run (development only).
- Video tiles: the browser call exposes each person's camera (`media.video(identity, el)`), but the facilitator and
  Ladder screens still draw the voice tiles only; drawing video tiles is left for when `features.video` is switched on.

Payments (Stripe):
- The billing rules stay in the rules engine (plans, credits, renewals, the retry schedule, refunds, gifts, the consent
  card check). `server/payments.js` only talks to Stripe. Flicky keeps its own billing schedule and charges the saved
  card off-session at each renewal, rather than Stripe Subscriptions, so credits, gift months, referral months and
  plan changes work exactly as tested in the prototype.
- Stripe Checkout (Stripe's own page) for: a first payment (the card is saved for renewals), saving a card (gift
  families, changing the card), a gift, and the consent card check (refunded as soon as it succeeds).
- Webhook `POST /payments/webhook`: Stripe's signature is checked on the raw body; each event is handled once
  (`payment_events` table). Every call that moves money carries an idempotency key.
- With Stripe on, renewals become `charging` and refunds `providerPending` until the server reports back; the made-up
  provider page functions are refused. Without keys, the made-up page works as before (development only).
- Tabby and mada are not on Stripe: the provider page offers what Stripe offers for the account (card, Apple Pay).
  Local methods are a later decision.

## Backend: emails, weekly reports, private files and jobs (Phase B5, decided 11 Dec 2026)

Emails:
- The rules say what to send (`M.mail(kind, fields)` into `db.outbox`) and who gets it (`mock/emails.js`,
  `M.emailsFor`). `server/emails.js` writes each email in the reader's language (en, ar, fr) and time zone: dates, times,
  money and lists are formatted per language; Arabic keeps Latin digits like the apps.
- The wording is in config (`config.emails`), keyed by the English text; translations are in `i18n/<lang>/emails.js`
  (drafts by Claude, to be checked by native speakers). Staff-written broadcasts and family messages go out as written.
- New emails: welcome, squad place ready, weekly report ready, facilitator recap and message (these never reached
  anyone before), broadcast, family message, gift to the recipient, facilitator invite, referral month, receipt,
  failed payment, refund, trial ending (2 days before, `billing.trialWarnDays`), data export link, deletion scheduled
  and deletion done (sent to the addresses captured when it was scheduled), and urgent safety flags.
- Report and recap emails respect the parent's "weekly reports" setting; account, billing and safety emails always go.
- A safety email goes to every active safeguarding staff member when a flag is urgent or high. It carries the
  reference, priority and type only, never the child's name or words: those stay in the portal.

Weekly reports (Hassan: "Claude, rules as backup"):
- Every Saturday at 09:00 in the family's time zone, each child who played that week gets a report built from the
  week's sessions: Logic and Character points, the Ladder move, their best reason, the week's question and a dinner
  question. When a room ends it now keeps, per child, the question, their best line (never one Flick hid, trimmed or
  flagged) and the skill counts.
- Claude writes two lines: "What they worked on" and Flick's note. It gets the numbers and the child's best line, not
  the child's name (it writes `{name}`), and its lines go through the same safety rules as a child's line. With no key,
  a failure, or a line the rules stop, a fixed template is used. One call per child per week, 30 s timeout.
- A report more than 2 days late (`reports.lateDays`) is skipped rather than sent. No session that week, no report.

Private files:
- Signed consent forms and data exports are stored encrypted (AES-256-GCM, key from `FLICKY_SECRET`) in
  `server/.data/files`, never in the web folder. The file type must match the bytes; forms up to 10 MB.
- The consent form is uploaded first (only by the browser that started the sign-up), then named in `verifyConsent`.
  Safeguarding staff open it through a link signed for that file that works for 10 minutes; each opening is in the
  audit log.
- A data export is no longer returned in the reply: it is stored for `privacy.exportLinkDays` (7), downloaded through a
  signed link and emailed. Expired exports, and files of sign-ups or families that no longer exist, are deleted by the
  jobs.

Scheduled jobs (every 5 minutes): deletions and gifts (as before), billing (renewals due, trial-ending warnings),
question votes that are due are closed, a waiting child is placed in the best squad that now fits them under the
matching rules (and the family is emailed), weekly reports, file clean-up. Jobs at start send nothing for old records.

Staff portal: the Flick quality page shows the AI judge's own results (accuracy, safety recall, held-out set, lines
sent and answered), and the owner can start a run. Every portal page was loaded as each staff role (owner,
safeguarding, support, finance, programme) on the real server.

## Phase B6: ready for your own server (11 Dec 2026)

Security review (an independent review of the whole server, plus `npm audit --omit=dev`: 0 vulnerabilities in what
runs on the server; the two flagged packages are inside the test runner only). Fixed:
- Visitor addresses are trusted only from Caddy on the same machine (`TRUST_PROXY=127.0.0.1`), so a fake
  `X-Forwarded-For` can't dodge the limits.
- The browser can no longer start room hosts by itself (`live.join` and the like are blocked; rooms open through the
  WebSocket only).
- A real install starts with no people: no made-up families, staff or squads (`SEED_DEMO` is off in production and
  refused over https). The first owner is made with `scripts/create-owner.mjs`.
- Dev tools (sign-in links on screen, the dev outbox) can't be on in production, over https, or on a public address.
- A session follows the account: if a role, staff role or family changes, or the account is gone, the person signs in
  again.
- Finance staff can't open families or children. A squad's member list is for its own families, its facilitator and
  staff only; signed-out visitors see no squad mates.
- Codes and ids inside the rules use the system's secure random numbers, not `Math.random`.
- Voice tokens last 10 minutes. Logs keep the path only (no sign-in keys, no children's words); sent emails lose their
  text and link after a day.
- Files: hidden names in any letter case, odd file names, HEIC checked by its real brand, at most 5 consent uploads per
  sign-up, only from the browser that started it and only while it waits for consent. Safeguarding opens the form the
  parent actually sent.
- Settings can't be poisoned with `__proto__`; accepting the policy needs the current version.
- Pages carry a Content Security Policy (scripts from this site only, plus the hash of each page's own inline script),
  HSTS in production, and permission and opener policies. One inline `onclick` in the children's app was replaced.
- Found on the way: the server didn't pass highlights, cases, teens and six other areas through, so the children's app
  broke on the real server. Every area now passes through.

Known limits, left as they are:
- The family code is 6 digits. A guesser is slowed by per-address limits and a site-wide cap on wrong tries (600 an hour),
  not stopped. A longer code would be a product change.
- A call with a missing argument can return a plain "something went wrong" (500) instead of a clear message.

Rate limits (config `rateLimits`, can be changed without code): every API call 600 a minute per address; sign-in
emails 20 an hour per address and 6 per email; code, link and family-code tries 40 per 10 minutes per address;
sign-ups 10 an hour per address and 4 per email; gift purchases, exports, concerns, uploads, downloads and room
connections each have their own. Over the limit: a clear "Too many tries. Please wait a few minutes and try again."
(in English, Arabic and French) with `Retry-After`.

Start-up check: in production the server refuses to start with http, a short secret, no database, no email, dev tools,
demo data, `TRUST_PROXY=true`, half a LiveKit or Stripe key pair, or LiveKit without `wss://`. It warns about missing
LiveKit, Stripe, Claude, and Stripe test keys.

Watching it: `/healthz` (answers 503 if the database is down), one log line per request (path, status, time), and a
daily summary line (emails sent, Flick AI answered or fell back).

Backups: `scripts/backup.mjs` writes one file with every table (one consistent snapshot) and the private files, and
keeps the newest 14; `scripts/restore.mjs` puts it all back (parents before children, id counters moved on) and
refuses a cut-off file. A test backs up, deletes, restores and checks. Restoring needs the same `FLICKY_SECRET`.

Real PostgreSQL: `npm run test:server:pg` runs every server test on a throwaway PostgreSQL 16 (the version Ubuntu
24.04 ships). It found a real bug: a room message sent the moment the connection opened was lost while the session
loaded from PostgreSQL. Early messages are now held and handled in order.

Your server: `INSTALL.md` (Ubuntu 24.04: Node 22, PostgreSQL, Caddy for HTTPS, LiveKit, firewall, systemd, email,
Stripe webhook, Claude key, owner account, nightly backups, updates, what to watch) with ready files in `deploy/`
(never served). A production rehearsal (real PostgreSQL, `NODE_ENV=production`, the guide's scripts) passed all 12
checks.

Flicky stays one process: the rules keep live data in memory and save it after every change. Fine for one server and a
few thousand families; two copies side by side would need each area moved into its own tables first.


## Children's app: less on one screen (11 Dec 2026, approved by Hassan)

The Squad tab keeps four things: the squad header, the Ladder (with "Go to the session" only while the room is open),
the squad goal, and the next session in one line (Join when open, otherwise "All sessions"; a "Catch up" line when a
missed session is waiting). The rest moved:

- Stickers: a "Send a sticker" button in the squad header opens the sheet (a modal dialog: focus stays inside, Esc
  closes, focus goes back). Sending and the stickers you got are both in it.
- Best reasons this week: one card, one reason at a time, with Back and Next (they go round; nothing moves by itself)
  and a swipe.
- Squad promises: read in the waiting room before every session (ladder/), which already showed them; still on the
  Squad tab while a child has no squad yet.
- Season card and "{squad} is getting better": My Season. The Season page's back link goes to My Season.
- Coming up and Missed a session: a new `#sessions` page (Squad tab lit), linked from the next-session line. Home
  still suggests the first catch-up as its "next thing".
- Bottom menu: Home, My Season, Practice, Squad, Me (was six with My cards). My cards is a tile on My Season;
  `#mycards` still works and lights My Season. `#cards` (fallacy cards) is unchanged. The desktop rail also lists Badges.

## Simpler pages (11 Dec 2026)

Hassan asked that no page show too much at once, and that a visitor understands Flicky as soon as they land.

Homepage, from 11 sections (1,487 words, 11.7 screens; 18.5 on a phone) to 6 (767 words, 7.3 screens; 9.9 on a phone):
- Hero: the headline, one sentence ("Twice a week, kids argue real questions in a small online squad. Flick scores their
  reasons and asks why. It never gives the answer."), one button ("Try a free session") and "First session free. No card
  needed." The sample round stays as the one thing to try.
- Problem: "Kids get answers from AI in seconds. Few learn to check them." Two figures instead of four: how many use AI,
  and how few check it (config `home.problemPick`, default the 1st and 3rd of the set).
- How Flicky works: one line, then the five rounds one at a time (numbered tabs, Back and Next; nothing moves by itself
  and nothing is tied to page scroll; replaces the row of five cards and the phone carousel), then one line on the Season
  and the two scores with a link to How Flick scores.
- Gone from the homepage: "What Flicky is" with the second demo, How a Season works, Logic and Character (both now on
  about/how-flick-scores.html), the emoji labels over every section, repeated free-trial lines, and three questions.
  The old markup is in `_archive/home-sections-2026-12-11.html`.
- The free-trial button is "Try a free session" everywhere on the homepage, matching what it gives.
Squad size (Hassan, 11 Dec 2026): Playground squads are up to 12 kids, Squad Live squads are 8. Config already had this
(`plans.*.squadMax`); CLAUDE.md's word table now says the same.

## Parent app: six menu items, shorter Reports and Home (11 Dec 2026, approved by Hassan)

The parent menu went from ten items to six: Home, Reports, Schedule, Messages, Safety, Account. On a phone the bar
shows Home, Reports, Schedule and Messages; Safety and Account are in "More". The rest moved:

- Progress: a second view of Reports (a "Weekly report | Progress" switch). It also holds the reasoning check, the
  latest two highlights and two session cards (with "See all cards"). `#progress` and `#cards` light Reports.
- At home: the family debate and the parent course are two buttons on Home's dinner-question card. `#athome` is now
  the course page (with a link back to Home); the debate's Done button goes Home.
- Account: a short in-app page listing Plan & billing, Settings and Bring a friend, each with one line of status, and
  Sign out. Those three pages keep their routes (`#billing`, `#settings`, `#invite`, plus `#friend`), light Account and
  have a "← Account" link. The separate `/account/` app is unchanged; Plan & billing still links to it for changes.
- Reports: only the latest week is open. Earlier weeks are rows; each opens on its own in the sheet. "After each
  session" summaries are closed rows that open one by one.
- Home: the three number cards are one line ("This week: 2 of 2 sessions · 6 in a row · Since week 1: +32 Character,
  +31 Logic"; the streak shows from 2, zero changes are left out). When every number is zero it says the numbers show
  after the child's next session.
How Flicky works (Hassan, 11 Dec 2026, later the same day): back to the row of five round cards. On wider screens the
scenes now play on their own, one card at a time in turn (every 3.6 s, only while the row is on screen; hover still
plays any card; nothing plays with reduced motion). Phones keep the scroll carousel. The step-through with tabs is
unused; its CSS (`#session.is-steps`) is inert. The three mocked-up options are in mockups/how-it-works-options.html.

## The Classroom is the live room's default look (12 Dec 2026)
- Hassan: the room should open in the classroom, not the child's world. Every child now starts in the Classroom
  (chalkboard question, desks, wood floor, paper hats) until they pick another look from ⋯ → Room look.
- Seating copies the homepage sample: rows facing the board, step 1 alone at the front, then 2–3, then 4–6. When that
  would make desks too small, rows widen faster (1, 3, 5…), and on the tightest screens every row is full.
- The homepage tablet screenshot was retaken in the Classroom look.

## Squad Live holds 10 kids (12 Dec 2026)
- Hassan: Squad Live squads grow from 8 to 10 (Playground stays at 12). Config `plans.squadlive.squadMax` is 10; the
  made-up Squad Live squads (Orion, Kestra, Lumen, Atlas, Noor, Saqr) have max 10, and Grace's two squads have 10 kids.
- The Classroom seats 10 as rows of 1, 2, 3, 4 when the screen has room.
- A server database seeded before this keeps its old config until it is reseeded or an admin changes the plan in the portal.

## The Classroom, second pass (12 Dec 2026)
- Hassan shared a screenshot of a reference classroom: "use it for idea… ours need to be fun". Flicky keeps its own look.
- Front wall (tablet and desktop): the board in the middle with a clock above it (real time, the second hand sweeps), Flick
  beside it like a teacher, his line on lined paper pinned under the board, a bookshelf with a globe and the class
  goldfish on the left, a pinboard of drawings and a plant on the right when there is room. Phones keep the simpler top.
- Seating: a staggered pyramid like a real classroom: 1 at the front, then 2, 3, 4 (10 kids), each desk between the two
  in front. Too small on a screen: rows widen faster, then plain full rows.
- Every desk has a ⚡ tag with that child's Sparks this session. The room now sends each child the other children's
  session total (earned), which is public like the Ladder step; parents watching still see only their own child's.
- The local server's database from before this was moved to _archive/server-data-2026-12-12 so the server reseeded with
  10-kid squads.

## New prices (12 Dec 2026)
- Hassan: Playground is now $19 per child a month (was $12), Squad Live $79 (was $39). Set in config
  (`plans.*.price.USD`); older lines in this file keep the old prices as history.

## Menu, For kids tab, Season strip, Everything in Flicky (12 Dec 2026)
- Menu: Flicky ▾ (in a session, how Flick scores, a card to Everything in Flicky) · Parents ▾ · Schools ▾ · Pricing ·
  Questions. Contact left the wide top bar (phone menu and footer keep it). The menu is written once in
  tools/menu.py, which rewrites it in index.html and every about/ page. The phone menu opens each drop-down.
- Homepage links #for-kids, #for-parents, #safety and #for-schools open that tab in "What you see", from any page.
- "What you see" tabs: For kids (first, with the iPad screenshot), For parents, Safety, For schools; 4 points each
  (Hassan). The rest lives on its own page: everything.html (report details), safety.html, schools.html.
- The Season line under "How Flicky works" is now a strip with a 12-week badge and a button.
- "How Flick scores" became "Everything in Flicky" (about/everything.html): the scoring sections plus the Ladder and
  Face-offs, room looks, help in the room, the parent report, facilitators and schools, and languages.
  about/how-flick-scores.html now forwards there (keeping the #section); the old page is in _archive/about/.

## 12 Dec 2026: the Clubhouse room, room and icon picker, homepage tidy, Everything in Flicky redesign

- **Default room: the Clubhouse.** Three "hangout" looks (Clubhouse, Treehouse, Bean bags) come first in
  `F.kids.LOOKS`; `ROOM_DEFAULT` is `clubhouse`. The Classroom, the five worlds and the room-only looks stay
  under "More looks". In hangout looks each child is a tile: their colour plus a white shape they pick
  (`config.icons`, the child's `icon` field, and the `icon` room command). No faces, no photos.
- **Picker before joining.** Every visit to the live room (and practice) opens "Pick your room" first: three
  room previews, "More looks", the ten shapes in the child's colour, and "Go in". The room look stays on this
  device only; the shape is saved to the profile so the squad sees it.
- **In the room:** a speech bubble shows the speaker's words above their tile for 6 seconds; the name tag shows
  ⚡ Sparks this session; on desktop the meter sits in the top bar ("⚡ 4 of 6 to climb"), on phones it stays in
  the scene. The chat bar (round label, Raise hand, starters, round mic, pill input with send) is the same on
  every look.
- **No call strip** (Hassan). The row of voice tiles above the chat is gone. While a child talks (the call's
  active speakers, or the child given the floor) a 🔊 badge pulses on their tile; while the facilitator talks,
  🔊 shows after their name in the chat header. The own-camera preview went with the strip.
- **Mic:** the mic button shows only in voice rooms (Squad Live) or when `features.voiceInput` is on (off today),
  so Playground text rooms have no mic.
- **Homepage:** the Season section now ends on the five rounds and one "See everything in Flicky" button (the
  week-by-week track moved to the Everything page). Problem cards are no longer links; only each source line is.
  The Flicky menu lost its "Everything in Flicky" card; menu headings and link titles are bold.
- **Everything in Flicky** is no longer 15 closed folds: a top section with four jump buttons and a session
  screenshot, then four open chapters (In a session, Scores and the Season, For parents, Safety) with a pinned
  side list (a chip row on phones). Topics get visuals: the drawn round scenes, a tile Ladder with a Face-off,
  real room screenshots, help cards, the Season track, Logic/Character cards, a parent-report mock, a crossed-out
  "never" list. The about pages' header button now says "Try a free session", like the homepage.
