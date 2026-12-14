# Flicky build plan

Read `CLAUDE.md` first, then `FLICKY-SPEC.md`. Build from scratch, in this folder only, one phase at a time. At the start of each phase, write a short plan: files, data and risks. Wait for Hassan's approval. Build, test, report what was done and how to check it, then stop.

## Phase 0: Set-up and stack proposal (no product code)
- Start a git repository. Create `DECISIONS.md` and `DEPENDENCIES.md`.
- Propose a stack and justify each choice. Suggested starting point (challenge it if something fits better):
  - Next.js or a comparable web framework
  - Supabase (Postgres, auth, row-level security, realtime)
  - The Anthropic API for Flick, called from the server
  - LiveKit or Daily for video, with recording off
  - Stripe for payments
- Propose the data model:
  - Accounts: family, child, consent
  - Squads and sessions: squad, session, round, reason, challenge
  - Progress: Ladder, scores, season, badge, report
  - Operations: safety flag, facilitator, school, partner, referral
  - Content: question bank, Catch Flick arguments, rubric config
- Propose a new design direction (palette, type, mascot concept) for Hassan to approve before any screen is built.

## Phase 1: Brand, design system and website
- Build a design system from scratch: tokens, components, light and dark themes, ready for right-to-left.
- Design the Flick mascot from scratch.
- Build the marketing website per spec section 12, with all copy new. Include a playable sample round that works without logging in.

## Phase 2: Accounts, consent and onboarding
- Roles: parent, kid (family code), facilitator, admin.
- Verified parental consent and an age check.
- Onboarding per spec section 7, including friendLinks (invite link).
- Admin basics: families, kids, squads.

## Phase 3: Live sessions
- Scheduling with time zones.
- Matching kids into squads by age band, time zone and language.
- Text rooms for Playground; voice and video rooms for Squad Live.
- All five rounds run live, with the Ladder and Face-offs updating in realtime.
- The facilitator console per spec section 8.

## Phase 4: Flick
- Scoring, follow-up questions and Character points, per spec section 10.
- Catch Flick rounds and Challenge Flick.
- The evaluation set and an accuracy report in admin.
- Safety filter, with flags going to the facilitator or admin.

## Phase 5: Payments and parent experience
- Stripe for both plans, prices from config, a free trial with no card, cancel and refund.
- The Saturday report, the reasoning check in week 1 and week 12, and the parent account (spec section 6).
- Referral credit.
- A "How Flick scores" page for parents.

**Stop here.** The pilot runs before Phase 6.

## Phase 6: After the pilot
- Seasons with a finale and matches between cities and countries.
- Badges, daily practice and streaks.
- New rounds:
  - Spot the fake: real or fake headlines and images
  - Steelman: argue the other side's best case
  - Fallacy cards
  - Squad vs squad
- A catch-up round for a missed session.
- Highlight replays and a shareable best-reason card for parents (text only, with consent).
- Family mode: a parent and child debate at home with Flick.
- Parents can sit in on a session (watch only).
- Gulf version per spec section 11.
- Facilitator AI assistant, multi-squad supervision and automatic session summaries.
- A schools club kit and tournaments between schools.
- Fairness checks for Flick.

## Phase 7: Later
- Voice in Playground for younger kids.
- Teens (14–16):
  - A reasoning certificate and portfolio
  - Debate formats
  - A junior facilitator programme
- A short course for parents.
- Gift subscriptions.
- Facilitator training and certification inside the app.
- Partner programme for tutoring centres and parent communities.

## Definition of done (every feature)
- Works with real data and respects role permissions.
- Tests pass, including an end-to-end test of its journey.
- Looks right on mobile (390 px) and desktop (1440 px).
- No child data is visible to another family.
- Copy is in config, ready for Arabic.
- Nothing is taken from outside this folder.
