# Flicky: independent review after Phase 2 (10 Dec 2026)

Three reviewers who had not seen the build went through everything:
- a product and UX reviewer, who used every app as a parent, a child, a facilitator and staff, at phone and desktop
  sizes and in four languages
- a technical reviewer for the shared core: the live sessions, security, privacy and API-CONTRACT.md
- a technical reviewer for the app code

The lead checked the main findings against the code. The reviewers changed no files.

**Overall:**
- **What works:** children see only nicknames everywhere checked. No translations are missing, no page scrolls sideways
  on phones, the consent gate and the safety report wizard work, and all tests pass.
- **What doesn't:** the problems below are real, and several are about child safety.

## A. Fix before anything else: safety and security (bugs)

| # | Problem | Where | Fix |
|---|---|---|---|
| A1 | **No safety filter in live chat.** A child typed a phone number and "you are stupid". Other children saw it word for word, and the console didn't flag it. The sign-up flow promises "Flick hides phone numbers, addresses and links straight away" | live room | Filter every line before anyone sees it: hide phone numbers, emails, links and addresses, catch insults, and raise a flag in the console. Contract: the server does this |
| A2 | **No 🚩 button for children in a session**, though sign-up and the child's welcome screen promise one "in every session" | chairs/ | An always-visible flag button in the room, sending the report to the safeguarding team |
| A3 | **A child can run code on the parent's page.** The parent app shows a child's chosen colour without escaping it, so a child could take over the parent's account page | parent/parent.js:57 | Escape the colour. The server only accepts colours, worlds and costumes from the allowed list |
| A4 | **A child can lose their seat while away**, because a queued duel skips the checks. **The defender can't reply**, because the duel moves to voting as soon as the challenger types | mock/live-engine.js | Re-check everything when a queued duel opens. Vote only when both have answered or time runs out |
| A5 | **Children receive more than they should:** Flick's private "that's a feeling" verdicts on other children, and who is paused or muted. Programme staff receive safety flags meant for safeguarding and owner only | live-engine view | Strip these from other children's views. Only owner and safeguarding see flags |
| A6 | **The facilitator loses a half-written safety report** when the session ends, at the moment reports are most likely | facilitator/ | Never navigate away from an unsent report, and never clear its draft |
| A7 | **A child's microphone can stay on** after the mic check if they press it twice | chairs/ | Stop the previous check first |
| A8 | **The sign-in page can redirect to another website** through a crafted link | onboarding/ | Only allow links back to Flicky |
| A9 | **Retrying sign-up can create a duplicate family** and duplicate children | onboarding/ | Save each step as it succeeds; the backend uses idempotency keys |
| A10 | **Parents can put a child in any tribe or plan.** For example an 8-year-old in the 14–16 tribe, or a $20 seat on a $9 plan | mock/adapter.js | Moves go only through matching and billing |

## B. Decisions for you (product)

| # | Question | Reviewer's view |
|---|---|---|
| B1 | **The free trial is 1 day and ends before the first session.** For example: sign up Thursday, trial ends Friday, first session Monday | Start the trial at the first session, or define it as "first 2 sessions" |
| B2 | **Seat duels demote a child in front of everyone**, even with only one voter | A minimum number of voters, and softer wording for ages 8–10 |
| B3 | **Absent children keep their seats forever**, because nobody can challenge an absent child | Free a seat after N missed sessions |
| B4 | **Too many point systems for an 8-year-old:** ⚡, XP, ⭐, levels, Logic, Fair Play, rows, badges, streaks, outfits, stickers | One currency; hide Logic and Fair Play numbers for 8–10 |
| B5 | **"Voice and video" is sold, but the product is voice only for now** | Change the plan cards to "Voice (video coming)" |
| B6 | **Religion field.** The reviewer flagged it against the build plan. *You already decided to keep it* so questions can suit the family. Note: the safeguarding lead can see it in the portal | Keep it, but limit who can see it |

## C. Product and UX fixes (no decision needed)

- **Times differ between apps** on the same device. The student app shows "Monday 05:00 PM", the parent app "4:00 PM your
  time (Dubai)". Use the family's saved time zone everywhere, with one time format.
- **Privacy wording contradicts itself.** The parent Safety page says "First names only"; the truth is "Nicknames only".
- **Placement suggests school-hours slots and other-language tribes**, and places a child in one click with no confirm.
- **Teens get the children's question.** Leo, 13, sees "Should homework be banned?" instead of his tribe's question.
- **The facilitator's live feed is a tiny box.** It is the most important area for safety, so it needs most of the
  right-hand column.
- **Arabic:**
  - No Arabic font is loaded, so some devices render a calligraphic style that is hard for children to read.
  - Questions and reports stay in English.
- **Placeholders and loose ends:**
  - "flicky.example/kids" on the done screen
  - the privacy link on the consent step only shows a toast
  - "Your first payment is on…" during a no-renew trial
  - billing dates disagree between the portal and the account page
- **Children never see their own nickname during onboarding.**
- **"Pip" is never introduced.**
- **Phone layout:**
  - nicknames overlap on the end screen
  - the chat area is only about 100px tall
- **Accessibility:**
  - tap targets that are too small: the language switch is about 20px tall, the carousel dots 9px
  - low-contrast greens, at 2.5–3.5:1
  - closed bottom sheets stay in the Tab order
  - form errors and the live feed aren't announced to screen readers
  - the facilitator's dialog doesn't hold or return focus
- **Hard-coded numbers that belong in config:**
  - the 12-week journey
  - Saturday reports
  - 15 minutes early, 30-minute reminders
  - chair skins
  - homepage level names that don't match the app's

## D. Code health (no visible problem today)

- **Pages left hanging or blank:**
  - Chair Climb can stick on "Joining…" after an error
  - the parent and onboarding apps show a blank page if start-up fails
  - the portal stays joined to an observed room after you navigate away
  - two "Open room" clicks join twice
- **The browser awards XP:**
  - the onboarding puzzle can be replayed for XP
  - opening the recap twice can award XP twice
- **The schedule is calculated in three more places** (account, portal, onboarding), each slightly different.
- **Small unescaped fields:** emoji and colours on a few screens.
- **Attendance:**
  - when a room's host tab changes, attendance minutes are lost and children are marked late
  - joining briefly in round 1 also counts as late
- **The referee:**
  - the French, Indonesian and Arabic word lists match parts of words, so nonsense can score
  - its language comes from the child's browser
- **Practice rooms:**
  - they reuse the tribe's demo id, so tribe-mates and parents see them
  - an unclaimed recap is overwritten
- **Tests:**
  - they cover the rules well but not the screens, the error states, reconnects or right-to-left layout
  - one test can pass before the page has rendered

## E. For the backend team (add to API-CONTRACT.md)

1. **Private delivery:** each person gets their own private feed per session, or a server-filtered push. Never one
   shared channel, which is how the prototype works. The person's identity comes from their login, never from the
   message.
2. **Server runtime:**
   - commands for a session run one at a time, so two votes at once don't lose one
   - a timer or sweep moves the rounds, duels and the hard end along
   - a timeout for a facilitator who never arrives
   - rules for which round seat duels happen in
3. **Sign-in:**
   - the second step needs a short-lived challenge token from the email link
   - rate limits apply per IP and per family, not per device, and also to choosing the child's name
4. **Voice (LiveKit):**
   - tokens are made on the server with the child's nickname
   - mute is enforced by removing the child's permission to speak, not just a flag
5. **Shared devices:** ask the parent to sign in again before billing, the family code or deletion.
6. **Validation:** the server checks profile fields against config. Children's `xp`, `tribeId` and `plan` can't be set
   through generic updates.
7. **The rules engine** ports as planned. It needs a small module wrapper, and it must ignore any `judge` value sent by
   a browser.

## Suggested order

1. **All of A**, with tests for each.
2. **C and the contract notes in E.**
3. **D.**
4. **B after your decisions.**
