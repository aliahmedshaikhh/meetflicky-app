# Flicky build plan

Instructions for Claude Code. Read this whole file before writing any code.

## 1. What Flicky is

Flicky is a live thinking club for kids aged 8–16. Kids argue real questions in small "tribes" of 8. Flick, an AI referee, scores the quality of their reasons. On the premium plan, a certified human facilitator runs each session. Parents pay a monthly subscription.

**Scope rule: Flicky teaches critical thinking only.** Never add school subjects, homework help, exam prep or tutoring features. If a request seems to need them, stop and ask.

Core loop (already designed on the marketing site, `index.html`). Each 45-minute session has 4 rounds:
1. **Pick a side**: yes, no or it depends
2. **Say why**: a reason earns 1 ⚡ point; a real example earns 2 more
3. **Vote**: 3 points triggers a seat duel; the tribe votes for the stronger reason
4. **Think again**: changing your mind for a good reason scores 2 ⚡

Flick never gives the answer. Kids move up and down rows in **Chair Climb** (a child can drop at most one row per session). Each child's progress is tracked as a **Logic** score and a **Fair Play** score over a 12-week journey.

Plans: **AI Arena** (text, 30 min, twice a week, refereed by Flick) and **With a facilitator** (voice and video, 45 min, tribes of 8, twice a week). Prices are still being tested, so never hard-code them (see the ground rules).

## 2. What exists today

This folder holds a static, front-end-only clickable prototype: HTML, CSS and vanilla JS with no framework and no build step. All data is sample data kept in `localStorage`/`sessionStorage`. There is no backend, no real AI, no live video and no payments.

| Folder | What it is |
| --- | --- |
| `index.html`, `css/`, `js/` | Marketing site |
| `student/` | Kids' app: Chair Climb, ⚡ points, badges, daily practice, mystery cases |
| `parent/` | Parent app: Saturday reports, Logic and Fair Play scores, scheduling, billing |
| `onboarding/` | Sign-up: family code, pick a time, meet the tribe, tribe promises, pick a plan |
| `chairs/` | Chair Climb seating and ranking |
| `facilitator/` | Facilitator console: live session, attendance, safety reports, cover requests |
| `portal/` | Admin: tribes, schools, facilitators, background checks, incidents, refunds, partner commissions |
| `account/` | Account settings |
| `assets/` | Design system (`system.css`, `system.js`, components, icons, art). **Keep and reuse it.** |
| `mockups/`, `research/`, `.taste-skill/` | Design working files. Do not ship them. |

## 3. Ground rules

1. **Work one phase at a time.** At the start of each phase, write a short plan: files, data, risks. Wait for my approval before building. At the end, summarise what was built, how to test it, and what is still open. Then stop.
2. **Ask before you choose or install anything.** Phase 0 proposes the stack; I approve it.
3. **Keep the existing look.** Reuse `assets/system.css` and the current screens. Don't redesign anything unless asked.
4. **Child safety comes first.** No direct messages between children. No public profiles. No real names or faces visible to other families. A grown-up watches every facilitated session. Every flag reaches a human.
5. **Collect as little data as possible.** Remove the religion field from student records. Don't store video recordings unless a later phase explicitly needs it and I agree.
6. **Secrets stay in `.env`.** Never commit keys. Every AI and payment call happens on the server, never in the browser.
7. **Prices, question banks, scoring weights and copy live in config or the database**, never hard-coded, so they can be tested and changed.
8. **Tests:** unit tests for scoring and permissions, plus an end-to-end test for each main journey (sign up, join a session, get scored, parent sees the report).
9. **Replace any old "juniorbase" name, logo or text with Flicky.**
10. **Don't delete files.** Move retired files into `_archive/`.

## 4. Phases

### Phase 0: Audit and stack proposal (no code)
- Read every app folder and list each screen, each action and each piece of sample data.
- Propose a stack and justify each choice. Suggested starting point (challenge it if something fits better):
  - **Backend:** Supabase (Postgres, auth, row-level security, realtime) or an equivalent
  - **AI:** the Anthropic API (Claude), called from server functions
  - **Live video:** LiveKit or Daily, with recording off by default
  - **Payments:** Stripe
- Decide whether to keep vanilla JS or migrate gradually. The default is to keep it and add a thin API layer.
- Write the data model (see section 6) and a migration plan away from `localStorage`.

### Phase 1: Foundation (needed for the pilot)
- Accounts for these roles: parent, child (child signs in with a 6-digit family code, no email), facilitator, admin, school.
- Replace the sample data in every app with real data from the database. Enforce row-level security per role.
- Admin portal reads and writes real data.
- Delete the religion field.

### Phase 2: Live sessions (needed for the pilot)
- Scheduling: session slots per tribe, time zones, attendance.
- Tribe matching by age band (8–10, 11–13, 14–16), time zone and language. Maximum 8 per facilitated tribe, 12 for AI Arena.
- Video and voice rooms for facilitated tribes. Text rooms for AI Arena.
- Run the 4 rounds live, with Chair Climb movement and seat duels updating in realtime.
- Connect the facilitator console: see every row and reason as it happens, spotlight a good reason, give a Fair Play nod, report a safety concern in one tap.

### Phase 3: Flick, the AI referee (needed for the pilot)
- A server function scores each reason against a written rubric stored in config:
  - Opinion only: 0
  - Reason: +1
  - Real example: +2
  - Fair hearing given to the other side: Fair Play
  - Changed mind for a good reason: +2
- Flick **never gives answers**. It asks one short follow-up question.
- Return structured JSON: score, rubric item matched, one kid-friendly feedback line, safety flag.
- Run a safety filter on every message. Flags go to the facilitator, or to admin on AI Arena.
- **Catch the AI round:** Flick posts an argument with one hidden flaw, such as a made-up fact, a weak example or an attack on the person. Kids race to spot it and explain it. The first correct explanation scores.
- **Challenge Flick's call:** a child can dispute a score with a reason. The facilitator or a second AI review rules on it. A successful challenge earns Fair Play.
- **Evaluation set:** at least 200 sample kid answers, labelled with the correct score. Report Flick's accuracy and keep it above an agreed threshold before launch.

### Phase 4: Payments, consent and compliance (needed for the pilot)
- Stripe checkout for both plans, with a 1-day free trial and no card required. Nothing renews automatically unless the parent chooses a plan. Handle cancel and refund.
- Verified parental consent before creating a child account. Age check. Privacy policy acceptance logged with its version number.
  - Must meet the UAE Child Digital Safety Law and US COPPA.
- A data export and account deletion flow (the UI already exists in `parent/`).

### Phase 5: Pilot growth and proof features
- **Squads:** a parent creates an invite link and friends join the same tribe.
- **Question vote:** kids vote on next week's question from a shortlist.
- **Referral credit:** one free month for each family who joins through a parent's link.
- **Reasoning check:** a short assessment in week 1 and week 12. Results appear in the parent report.
- **"How Flick scores" page:** the rubric explained in plain language for parents.

When Phase 5 is done, stop. The pilot runs before Phase 6.

### Phase 6: After the pilot
- **New rounds:** Spot the fake (real or fake headlines and images), Steelman (argue the other side's best case), collectible Fallacy cards with kid-friendly names, Tribe vs tribe duels.
- **Seasons:** 12 weeks, a finale event, matches between cities and countries.
- **Catch-up rounds:** a child who missed a session can play it later without losing their row.
- **Replays:** highlights of the best reasons.
- **Parents:**
  - A shareable "best reason" card: text only, with consent, no faces
  - Family mode: parent and child debate at home with Flick refereeing
  - Parents can sit in on a session (watch only)
- **Gulf launch:**
  - Arabic and bilingual UI, with right-to-left layout
  - An option for all-boys or all-girls tribes
  - Scheduling that avoids prayer times
  - Local payment methods: Apple Pay, mada, Tabby
  - Values packs: an Adab pack alongside the default Fair Play
- **Facilitators:**
  - An AI assistant that flags quiet or upset kids and suggests moments to spotlight
  - One facilitator supervising 3–4 AI-run tribes
  - Automatic session summaries that feed the Saturday parent report
- **Schools:** an after-school club kit and tournaments between schools.
- **Question of the week:** an auto-generated social post built from anonymised best reasons, with consent.
- **Fairness checks:** test that Flick scores the same way across accents, languages and opinions. Report the results to admin.

### Phase 7: Later
- A weekly detective case where kids weigh evidence (extend the existing mystery cases).
- Voice input in AI Arena for younger kids.
- A short in-app course for parents.
- Gift subscriptions.
- **Teens (14–16):**
  - A reasoning certificate and portfolio
  - Formal debate formats and competition preparation
  - A junior facilitator programme
- Facilitator training and certification inside the app, with quality scores.
- Expand partner commissions to tutoring centres and parent communities.

## 5. Definition of done (every feature)
- It works with real data and respects role permissions.
- Tests pass, including at least one end-to-end test for the journey it belongs to.
- It matches the existing design system on mobile (390 px) and desktop (1440 px).
- No child data is exposed to another family.
- Its copy is in config, ready for Arabic.

## 6. Data model sketch (refine in Phase 0)
- `family`: parent account, plan, family code
- `child`: age band, language, values pack, consent record
- `tribe`: age band, time zone, language, type (AI Arena or facilitated), facilitator, gender setting
- `session`: tribe, time, question, status
- `round`: session, type (pick a side, say why, vote, think again, catch the AI)
- `reason`: child, round, text, score, rubric item, Flick feedback
- `challenge`: reason, child's argument, ruling
- `seat`: child, tribe, row, history
- `score_weekly`: child, week, Logic, Fair Play
- `report`: family, week, contents
- `safety_flag`: session, child, type, status, handled by
- `facilitator`: certification, background check, rating
- `school`
- `partner`: commission terms
- `referral`
- `question_bank`: question, age band, language, values pack
