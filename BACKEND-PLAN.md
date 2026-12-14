# Flicky backend plan

Status (11 Dec 2026): plan approved. Self-hosted LiveKit chosen for video. Stop for review after each phase.

| Phase | Status |
| --- | --- |
| B0 Foundation | Done (7f08de7) |
| B1 Families, and every app's data on the server | Done (430b6d6) |
| B2 Live sessions | Done (d82c1ee) |
| B3 Flick with Claude | Done (e8426c3) |
| B4 Video and payments | Done (6ec827d) |
| B5 Emails, weekly reports, private files, jobs | Done (221a51f) |
| B6 Security, limits, backups, install guide | **Built, waiting for review** |

In B1 Hassan chose to run the prototype's tested rules on the server (`server/engine.js`, see DECISIONS.md) so every
screen works now; later phases replace stand-ins with real services and move areas to proper tables.

## Running it

```bash
npm start                 # http://localhost:5320, emails at http://localhost:5320/dev/outbox
npm run test:server       # server tests, on a fresh in-memory database
node scripts/server-sweep.mjs   # with the server running: opens every app as each role and lists errors
node scripts/live-two-browsers.mjs   # with the server running: a facilitator and a child share one live room (and its voice call)
npm run livekit           # the local LiveKit server for voice and video (built from source into tools/, see DEPENDENCIES.md)
```

Payments use the prototype's made-up provider page until Stripe keys are in `.env` (`STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`). To try Stripe's test mode on this Mac, forward its webhooks to
`http://localhost:5320/payments/webhook` (Stripe CLI: `stripe listen --forward-to localhost:5320/payments/webhook`).

The database lives in `server/.data/`. Delete that folder to start again from the made-up data.

## Goal

Every feature in the prototype works for real: accounts, consent, squads, live sessions, Flick, video, payments, reports,
the facilitator app and the staff portal. The apps keep their current screens; only the mock backend behind
`Flicky.api` is replaced. Built and tested on this Mac first, then moved to Flicky's own server.

## What the apps need

The apps already talk to one data layer, `Flicky.api`, described in `API-CONTRACT.md` (1,150 lines). Today a mock
in the browser answers it (`mock/`, about 10,600 lines across 20 namespaces). The real backend answers the same calls,
so the apps need almost no changes. The mock's permission rules and its 412 unit tests become the backend's rules
and tests.

## The stack (all of it can run on your own server)

| Part | Choice | Why |
| --- | --- | --- |
| Server | **Node.js 22** with **Fastify** | One process serves the site, the API and the live rooms. Node is already on this Mac. |
| Database | **PostgreSQL** | The standard choice for a server you own. On this Mac it runs as **PGlite** (Postgres inside Node, nothing to install); on your server, a normal Postgres. The same migrations run on both. |
| Sign-in | Email links and 6-digit two-step codes; secure cookies | As the contract says. Children use the family code, checked and rate-limited on the server. |
| Email | **SMTP** (any provider later) | On this Mac emails go to a local "outbox" page, so you can open sign-in links without a mail account. |
| Live rooms | **WebSockets**, with the live engine moved to the server | The server decides scores, rounds and the Ladder; browsers only send commands. |
| Flick | **Claude via the Anthropic API**, on the server only | Judging reasons, Catch Flick, challenges, safety screening. With no API key set, Flick uses the current keyword judge so everything still runs. |
| Video | **LiveKit**, self-hosted | Squad Live voice and video, recording off, children's cameras off by default. |
| Payments | **Stripe** (test mode first) | Checkout, the trial, plan changes, cancel and pause, webhooks. With no keys set, the current stand-in payment page is used. |
| Scheduled jobs | Built into the server | Weekly reports, trial ends, reminders, data-deletion deadlines. |
| Files | A local folder now, S3-compatible storage later | Session cards and data exports. |

Secrets live in `.env`, which is never committed (CLAUDE.md §4).

## Phases

Each phase ends with its tests passing and a short report. CLAUDE.md asks for a stop for your review after each one,
unless you say to run them back to back.

| Phase | What works at the end |
| --- | --- |
| **B0 Foundation** | Server, database and migrations, config served from the database, sign-in for every role (email link, family code, two-step), sessions, permission checks, audit log, the local email outbox, seed data, and the switch that points the apps at the real server. |
| **B1 Families** | Sign-up with verified parental consent, children, family code, squads and the schedule, profile and account settings, data export and deletion, consent records. |
| **B2 Live sessions** | Server-run live rooms: rounds, Sparks, the Ladder, Face-offs, typing dots, practice rooms, observers, attendance, recaps, seasons. |
| **B3 Flick** | Flick judging with Claude, safety screening that always reaches a person, Catch Flick, Challenge Flick reviews, quality logs. |
| **B4 Video and payments** | LiveKit rooms for Squad Live; Stripe checkout, trial, billing changes and webhooks. |
| **B5 The apps' remaining features** | Children's app (practice, streaks, badges, cards), parent app (weekly reports, watch-only, friend links, referrals, gifts), facilitator app, staff portal (every page, every staff role). |
| **B6 Ready for your server** | Security review, rate limits, backups, logs, a step-by-step guide for installing on your own server, and a final test of the whole platform. |

## What I need from you

1. **Approval of this plan and the stack.**
2. **Permission to download:**
   - the open-source npm packages (Fastify, PGlite, Postgres driver, LiveKit and Stripe SDKs, Anthropic SDK, nodemailer)
   - the LiveKit server program for macOS (about 50 MB, from LiveKit's GitHub releases)
3. **Keys, when you're ready.** Put them in `.env` yourself; don't paste them in chat. Everything runs without them,
   using the stand-ins.
   - an Anthropic API key, for Flick
   - Stripe test-mode keys
4. **Phase pace:** stop for review after each phase, or run B0 to B6 back to back.
