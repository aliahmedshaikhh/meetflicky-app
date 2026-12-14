# Onboarding app API (`onboarding/`, mock in `mock/onboarding.js`)

The onboarding app is sign-up, the child's first visit, and every sign-in screen. It uses these core functions:

- Grown-ups: `auth.emailLink(email)` → "check your inbox"; `auth.verifyLink(token)` (in the prototype a `.proto-bar`
  button opens the mock token; real: the emailed link lands on `onboarding/?token=…`). Results: a session, or
  `{ needsSignUp, email }` (goes to sign-up with the email filled in), or `{ needs2fa }` (staff: told to use the staff sign-in).
  Google/Apple buttons only appear when `config.features.ssoGoogle` / `ssoApple` are on.
- Children: `auth.familyChildren(code)` (wrong code → `invalid` with `triesLeft`; too many → `locked` with `until`, shown as
  "Too many tries. Ask your grown-up." with the unlock time), then `auth.childSignIn(code, childId)`, then `../student/`.
- After sign-in, `?next=` is honoured when it is a same-site path that suits the role (child: `/student/`, `/ladder/`;
  parent: `/parent/`, `/account/`, `/onboarding/`; facilitator: `/facilitator/`; staff and schools: `/portal/`).
- Sign-up, in the order of spec §7: welcome (the grown-up's first name and email) → safety and consent, with the age
  check (`adult: true`, "I'm 18 or older") → the child (first name, age band from `config.ageBands` 8–10 / 11–13 / 14–16,
  language for sessions, values pack) → plan and time slot (`squads.match({ ageBand, plan, tz, language })`, rules below;
  squad-mates by first name and avatar only) → start the free trial (no card; it covers the first session) → verify (email code, then
  the consent check) → done (family code). "Start free trial" calls `family.signUp({ idempotencyKey, parent: {firstName,
  email}, children: [{ firstName, ageBand, language, squadId|null, wait, squadGender? }], tz, language, plan,
  consent: { version: config.policy.version, agreed: [items], adult: true }, valuesPack, … })`; no child account exists until verification.
  **No religion, ethnicity or health question is asked or stored**, and there is no `likes` field. Country is not collected.
- Child's first visit (signed in as the child), five steps: family code → hi → pick your avatar (`profile.update({ colour,
  world })`) → meet your squad (`squads.get`, `squads.members`, others by first name and avatar only) → agree to the squad promises
  (`children.update(id, { promised })`; the promises come from the squad's values pack). No XP is sent from the browser.
- Add a child (`?add=1`, from the account app): `family.get`, `family.addChildren({ children: [{ firstName, ageBand,
  language, squadId|null, wait }] })`, then back to `../account/?added=<ids>#children`.
- The friendLink invite link (`?join=<code>`) still works; codes are taken out of the address bar after use.

Until `family.create` succeeds, the form is kept as an unsent draft in this tab only (`sessionStorage 'flicky-onb-draft'`,
removed on success). Other children's names are never stored.

## Functions added

### `squads.match({ childId?, ageBand, plan, tz, language, prefer?, squadGender?, avoidPrayer?, valuesPack?, friendCode? })`  (Phases 2, 5, 6)

Ranked squads with space for one child. The same function serves sign-up (signed out, no `childId`), adding a child and
the portal's Placement page. The real server must run exactly these rules (mock: `M.squadMatch` in `mock/onboarding.js`):

1. **Fit:** same `ageBand` and same plan (`squad.type === plan`). Nothing else is offered.
2. **Space:** the place limit is `config.plans[plan].squadMax` (8 Facilitated, 12 Playground); a squad's own `max` can only
   lower it. Full squads are left out. With `childId`, that child is not counted, and their current squad is not offered.
3. **Hours:** the squad's next session must start between `config.matching.earliest` and `config.matching.latest`
   (prototype: 08:00 and 20:30) in the family's time zone `tz`. Other squads are left out.
4. **Order:** same `language` first; then the start time (in the family's zone) nearest `prefer` or
   `config.matching.preferred` (prototype: 17:00); then the fuller squad (fill gaps first); then name.
5. **None fit:** `squads: []` and `waitlist: true`; the app offers `squads.joinWaitlist`.
6. **Squad type (Phase 6):** `squadGender: 'boys'|'girls'` offers only squads whose `squad.gender` is that; no
   `squadGender` offers only mixed squads (`squad.gender` missing or `'mixed'`). Single-gender requests are allowed only in
   the regions in `config.singleGender.regions` (region from `tz` through `config.regions`), else `invalid`
   (`field: 'squadGender'`, `reason: 'region'`). Other families never see it.
7. **Prayer times (Phase 6):** with `avoidPrayer: true`, a squad whose session (plan minutes) overlaps a prayer window in
   the family's zone is left out (`excluded` reason `'prayer'`, `prayer: 'asr'|…`). Windows come from
   `config.prayerTimes.zones[tz]` (start ± `bufferMinutes`, length `windowMinutes`); a zone with no table is not filtered.
   **Mock values only: the real server must use a real prayer-time source per city and date.** `M.prayerClash(startMin,
   minutes, tz)` is exported for the portal.
8. **Values pack (Phase 6):** `valuesPack` (an id of `config.valuesPacks`) puts squads with the same `squad.valuesPack`
   first, after language. Default pack: `config.live.defaultValuesPack`.
9. **Friend link (Phase 5):** `friendCode` puts the friend's squad first (`friendLink: true`), even outside the usual hours. The result
   then has `friendLink: { squadId, fits, reason }`, reason one of `age_band, plan, gender, already, full, hours, prayer,
   expired, not_found, closed`.

Order with all of these: friendLink, same language, same values pack, nearest preferred time, fuller squad, name. Each squad
also returns `gender`, `valuesPack`, `samePack`, `friendLink`. With `childId`, `squadGender`, `avoidPrayer` and `valuesPack`
come from the child and the family's `prefs`.

- **Input:** without `childId` all of `ageBand` (an id from `config.ageBands`), `plan` (a key of `config.plans`), `tz`
  (IANA), `language`. With `childId`, missing fields come from the child (age band, language), the family (plan) and the
  first guardian (`tz`).
- **Output:** `{ squads: [{ id, name, colour, type, ageBand, language, tz, days, time, max, taken, left, facilitator:
  {firstName}|null, mates: [{firstName, colour, world}] (≤ 6; first name only, never a surname), sameLanguage, local: { tz, time 'HH:MM', days [weekday in the family's
  zone], next (ms), sameZone }, fromPreferred (minutes) }], waitlist, excluded: [{ id, name, reason: 'full'|'hours' }], preferred }`.
- **Who:** anyone without `childId` (sign-up; returns no names). With `childId`: the child's parent, or staff with the
  placement page (owner, safeguarding, support, programme).
- **Errors:** `invalid` (`field: 'plan'` or `'ageBand'`), `not_found`, `forbidden`, `signed_out`.
- **Config (to add to the core config):** `matching: { earliest: '08:00', latest: '20:30', preferred: '17:00' }`. The mock
  fills it in when missing.
- The app shows each time in the family's zone and adds "4:00 PM in Dubai, the squad's time zone" when the clocks differ.


### `squads.joinWaitlist({ childId, note? })`

"None of these times work": put a child on the waiting list so the family is emailed when a suitable squad opens.

- **Input:** `childId` (own child), optional `note` (≤ 200 chars).
- **Output:** `{ id, childId, familyId, ageBand, plan, tz, language, note, at, status: 'waiting' }`. Calling again for a
  child already waiting returns the existing entry.
- **Who may call:** the child's parent. Errors: `signed_out`, `forbidden` (another family's child, or not a parent), `not_found`.
- **Backend must:** check the child belongs to the caller's family; store age band, plan, time zone and language for
  matching (Phase 2 squad matching); email the parent when a squad with space opens; drop the entry when the child gets a squad.
- **Later phases:** Phase 2 (scheduling and squad matching) does the matching and emails.

## Notes for the backend

- Sign-up no longer calls `family.create`. It goes `family.signUp` → `confirmSignUpEmail` → `verifyConsent` (card check
  or signed form) → `finishSignUp`, and no family or child exists until consent is verified. Adding a child from the
  account uses `family.addChildren` (step-up). Full table: `docs/api/account.md`, section "Sign-up with verified parental
  consent".
- `?next=` is accepted only as a same-origin path (no scheme, no `//`, no backslash); the app checks it with `new URL`.
- Ages outside `config.ageBands` are refused kindly in the app ("Under 8" / "Over 16"), and by the server
  (`invalid`, `reason:'age_range'`). Nothing is stored about a refused child.
- The family code lock-out (`limits.codeTries`, `limits.codeLockMinutes`) must be enforced on the server per device/IP.


## Phases 5–7: friendLinks, referrals, gifts and the Gulf launch

### `friendLinks.peek(code, { tz? })`  (Phase 5, anyone)
What a friend's invite link (`<config.links.join>/<code>` opens `onboarding/?join=<code>`) leads to. Returns `{ code,
expiresAt, open, full, closed, squad: { id, name, colour, ageBand, plan, language, gender, valuesPack, tz, days, time,
local }, discountPct }`. Never names or who sent it. Errors: `not_found` (also revoked), `invalid` with
`reason: 'expired'`. Rate-limit it on the server. If the code is not a friendLink, the app tries `referrals.peek`.

### `friendLinks.join({ code, childId })`  (Phase 5, parent)
Moves a child the parent already has into the friend's squad, with the same checks as matching. Records the family in
`friendLink.joined` (never the owner's own family). Errors: `invalid` with `field: 'friendLink'` and the reason above, `forbidden`,
`not_found`. Friend links themselves (`create`, `mine`, `revoke`) are the parent app's (docs/api/parent.md).

### `referrals.peek(code)`  (Phase 5, anyone)
Whether a family's invite code works: `{ code, discountPct }`, never whose it is. `not_found` otherwise.

### Sign-up additions
`family.signUp` also takes `valuesPack`, `avoidPrayer`, `friendCode`, `ref` (invite code), `giftCode`, and per child
`squadGender`. `family.finishSignUp` then:
- sets `family.prefs = { valuesPack, avoidPrayer }`; stores `child.squadGender` only when asked;
- puts the child in the friendLink's squad if it still fits (else waiting list) and returns `friendJoined`;
- records one referral per new family in `db.familyReferrals` (`{ id, referrerFamilyId, referredFamilyId, via:
  'friendLink'|'invite', code, at, status: 'pending'|'credited'|'capped'|'void', reason }`). Same email as the referrer
  (lower case, no `+tag`, Gmail dots ignored) is `void` with `reason: 'self'`. A repeat changes nothing.
- redeems `giftCode` (see account.md, gifts) and returns `gift: { giftId, plan, months, started }`.
`family.addChildren` also takes `friendCode` and per child `squadGender`.

### The app
- `?join=`, `?ref=`, `?gift=` show one note on the first screens; the plan step takes a gift code and shows the friend's
  welcome discount. A signed-in parent opening a friendLink link goes to `#friendLink` (pick a child, or add a new one).
- `#gift` → `#gift-pay` (stand-in provider page, methods from `config.paymentMethods`) → `#gift-done`, signed in or out.
- The child's promises come from the squad's values pack (`config.valuesPacks[squad.valuesPack].promises`).
- Session times come from `squads.match` (`local`) and `sessions.upcoming`; the app works out no schedule itself.
