# Flicky: final review after Phases 1–7 (11 Dec 2026)

Three independent reviewers (product/UX, core and security, app code) went through the whole front end and mock.
Baseline before fixes: 291/291 unit tests, 11/11 journey tests, no missing translations, no sideways scroll.
**Status after the fix round (11 Dec): every S, P and C item is fixed; unit tests 350/350, journey tests 28/28 (new: every portal page for six staff roles in en and ar; children's apps). All translations are drafts for native review.**

Each item has an id; the "Fix group" says which fixer owns it. Items marked **DECISION** wait for the product owner.

## Safety and security (fix first)

| id | Severity | Finding | Fix group |
|---|---|---|---|
| S1 | Critical | Safety filter easy to get round: phone numbers with `, / _`, full-width digits, digits spelt out ("0five5one…"); homoglyphs (Cyrillic ѕ), leetspeak (stup1d, k1ll), spaced letters (s t u p i d), zero-width and soft-hyphen characters; self-harm spellings ("kill my self", "i want to d1e", "k y s"); contact details ("maya at gmail dot com", "snap: maya12", "discord maya#1234", "where do u live"). | Core |
| S2 | High | When only the AI flags a line, the engine takes `priority` and `hidden` from the model, so self-harm can be "low" and stay visible. | Core |
| S3 | High | Any child can re-point and lower another child's 🚩 report via `reportRef` (live.js links any record). Refs are guessable 4-digit numbers; no rate limit on `safety.childReport`. | Core |
| S4 | High | Old core functions bypass matching, age checks, consent, billing and step-up: `family.create`, `children.add`, `children.remove`, `family.exportData`, `children.update({age, tribeId, xp})`, `family.update({plan})`; `family.get` still returns the family code. | Core |
| S5 | High | No lockout on `auth.childSignIn` per family code; `verify2fa(userId, code)` works without a challenge from the email link. | Core |
| S6 | High | Children can give themselves XP and seats: `sessions.saveResult` + `claimRecap` repeatable; `children.update({xp})`; onboarding puzzle awards XP from the browser. | Core (+ Kids for onboarding) |
| S7 | High | Stored XSS in the portal: "Message {name}" in portal-plus.js:28 puts a parent's name unescaped into the drawer. Names are not validated. | Portal (+ Core validation) |
| S8 | Medium | Colour/world/costume values not checked against an allow-list (CSS injection into other children's screens); parent.js:307 tribe colour unescaped. | Core (+ Parent) |
| S9 | Medium | Self-referral + refund keeps a used free month. | Parent/account |
| S10 | Medium | Supervisor/admin command limits live only in the mock host, not in the engine being ported. | Core |
| S11 | Low | Catch the AI tells a child the right flaw after a wrong pick; a facilitated room with no facilitator waits forever; step-up codes not tied to a purpose; debate portfolio filters on a field that doesn't exist; `familyMode.judge` takes language from the browser; `?gift= ?join= ?ref=` stay in the URL. | Core / Kids |

## Broken or misleading for families

| id | Severity | Finding | Fix group |
|---|---|---|---|
| P1 | Blocker | Flick's note under a child's own line is white on pale yellow (unreadable) — chairs.css `.line .fnote`. | Kids |
| P2 | Blocker | Catch the AI can't be won: the in-browser host reads the stripped config, so the answer is missing; reveal says "The mistake was:" and nothing. | Core |
| P3 | Important | Same session shows different times in different apps (device zone vs family zone vs tribe zone, 05:00 PM vs 4:00 PM). Use `F.i18n.fmt.when(t, tz)` / `fmt.clock(t, tz)` with the family's zone everywhere. | All |
| P4 | Important | AI Arena child billed the facilitated price; plans sell "Voice and video" though video is off. | Parent/account |
| P5 | Important | Round 4 "Think again" blocked by the challenge panel after "Save it for later"; Catch the AI message stays on screen in round 4; buttons show ⚡ for switching sides; step bar says "Vote" during Catch the AI. | Kids |
| P6 | Important | Portal Flick quality says "meets both thresholds" when held-out safety recall is 87.5% (< 95%). | Portal |
| P7 | Important | Account › Your data shows 0 scores, 0 reports, 0 attendance while the parent app shows 7 weeks. | Parent/account |
| P8 | Important | Teens get the children's default question (mock/live.js default). | Core |
| P9 | Important | Atlas (14–16) meets Wednesday 11:00 during school hours; placement ignores school hours. | Core + Portal |
| P10 | Important | Assistant suggests "give Hugo the floor" seconds after Hugo's line was hidden for an insult. | Facilitator |
| P11 | Important | Too much for an 8-year-old on the student home (streak, level, practice, goal, badges, season, meter, rows, duels, chairs, vote, check, case, cards). Fallacy hints use grown-up words; one icon is a blank square. | Kids |
| P12 | Minor | End-screen nicknames overlap at 390; phone chat area ~120px; room header cut off; 🚩 has no label on phones; "Sunday ·" with nothing after on facilitator Today; Arabic headings ask for a font that's never loaded; homepage level names don't match config. | Kids / Facilitator / Core |

## Code bugs

| id | Severity | Finding | Fix group |
|---|---|---|---|
| C1 | High | Portal › Facilitators › Junior helpers crashes (`helpBands` map passed to `fmt.list`). Config now has one key, the map; `fmt.list` accepts a map. Add a test. | Portal |
| C2 | High | Facilitator's half-written safety report is lost when the session ends (A6). | Facilitator |
| C3 | Medium | Mic check can leave the microphone on (double tap; no pagehide) (A7). | Kids |
| C4 | Medium | Chair Climb re-join after "room not open yet" has no `.catch`, can stick on "Joining…"; duplicate "Back to home" on the catch-up error. | Kids |
| C5 | Medium | Portal stays joined to an observed room after navigating away (no cleanup in `route()` / pagehide). | Portal |
| C6 | Medium | Facilitator and junior room joins can race and leak a room. | Facilitator |
| C7 | Medium | Junior shapes differ across apps (`juniorApplications` seed record, "For ages 14–16" hard-coded, contract names `decide` vs `decideJunior`); a declined teen can't reapply. | Kids / Facilitator / Portal |
| C8 | Medium | Dialogs without a focus trap: facilitator modal, chairs sheet/duel/reveal, onboarding sheet. | Kids / Facilitator |
| C9 | Low | Portal placement has no confirm; portal works out the schedule itself (`sessionsOf`) instead of `sessions.upcoming`. | Portal |
| C10 | Low | Unescaped emoji (parent.js:283, account.js:430); hard-coded 45 minutes / report day 6; `WORLDS` duplicated; `sq_demo` seeded two ways; Supervise never retries a failed room; student `NEXT` stale after a session. | Kids / Parent / Facilitator |
| C11 | Low | Tests don't render app screens; e2e misses portal pages, account and RTL. | All |

## DECISIONS for the product owner

1. **Free trial (B1). DECIDED 11 Dec:** the trial covers the first live session and ends 24 hours after it (`config.trial.hoursAfterFirstSession`).
2. **Card check wording.** The plan step says "No card needed"; consent then asks for a $0.50 refunded card check. Recommendation: keep the check, reword both screens (fixed in copy).
3. **Junior helpers. DECIDED 11 Dec:** a teen helps only with their own parent's approval, staff approval, and the opt-in of every family in the tribe being helped; an adult always leads.
4. **Tribe presence. DECIDED 11 Dec:** hidden. Children never see whether tribe-mates are online outside the live room; the API no longer returns it.
5. **AI Arena price. DECIDED 11 Dec:** $12 per child a month (`plans.arena.price.USD`); Facilitated stays $20. Each child is billed by their tribe's type.
