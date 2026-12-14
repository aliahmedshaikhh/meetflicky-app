# Dependencies

Every outside library, font and image source Flicky uses, with its licence. Add a line here before you add a new one.

## Code libraries

The site and apps are plain HTML, CSS and JavaScript with no build step and no runtime libraries. Only the tests use
packages (`package.json`, `devDependencies`):

| Package | Version | Licence | Used for |
|---|---|---|---|
| `vitest` | 3.2.7 | MIT | unit tests (`npx vitest run`) |
| `jsdom` | 25.0.1 | MIT | a browser-like page for the unit tests |
| `@playwright/test` (with `playwright`) | 1.65.2 | Apache-2.0 | browser tests (`npx playwright test`) |
| `embedded-postgres` (with `@embedded-postgres/darwin-x64`) | 16.16.0-beta.19 (PostgreSQL 16.16) | MIT (PostgreSQL itself: PostgreSQL Licence) | dev only, Phase B6: a throwaway real PostgreSQL 16 for `npm run test:server:pg`. Never installed on the server (`npm ci --omit=dev`) |

Their own sub-packages in `node_modules` (about 110) are all permissive: MIT (96), Apache-2.0 (5), ISC (4),
BSD-2-Clause (2), BSD-3-Clause (2), MIT-0 (1). None is shipped to users.

The backend named in `API-CONTRACT.md` (Supabase, LiveKit, Stripe, the Anthropic API) is not part of this prototype yet.
Record each one here, with its licence or terms, when it is added.

## Fonts (Google Fonts, loaded from fonts.googleapis.com)

All are under the SIL Open Font License 1.1 (OFL-1.1) unless marked.

| Font | Where |
|---|---|
| Bricolage Grotesque | site pages, every app |
| Figtree | site pages (`index.html`, `about/*`) |
| DM Mono | site pages |
| Nunito | apps: portal, parent, facilitator, ladder, account, onboarding, student |
| Fredoka, Bungee, Alfa Slab One, Big Shoulders Display, Bowlby One SC | student and onboarding apps |
| IBM Plex Sans Arabic | Arabic text: account and onboarding apps |
| Baloo Bhaijaan 2 | Arabic text, loaded by `js/flicky/i18n.js` when the language is Arabic |

Design lab pages only (`assets/`, `research/`, `mockups/`, not part of the product): Archivo, Baloo 2, EB Garamond,
Fraunces, Funnel Display, Funnel Sans, Geist, Geist Mono, Gochi Hand, Hanken Grotesk, Host Grotesk, Instrument Sans,
Instrument Serif, Inter, Inter Tight, Jost, Mona Sans, Newsreader, Onest, Schibsted Grotesk, Young Serif (all OFL-1.1);
Special Elite (Apache-2.0).

Loading fonts from Google sends the visitor's IP address to Google. Before launch, host the font files on our own server
(allowed by both licences) so no child's data reaches a third party.

## Images

| Source | Licence | Where |
|---|---|---|
| Lorem Picsum (`picsum.photos`), photos from Unsplash | Unsplash Licence (free to use) | placeholder photos in `assets/backgrounds/demo.html` and `assets/motion/demo.html` only |

All other illustrations, icons and the Flick character are drawn in this project's own code.

## Server (Phase B0, added 11 Dec 2026)

| Package | Version | Licence | What it does |
|---|---|---|---|
| fastify | 5.12 | MIT | Web server: pages, files and the API |
| @fastify/static | 11.0 | MIT | Sends files |
| @fastify/cookie | 11.1 | MIT | Sign-in cookies |
| @fastify/websocket | 11.3 | MIT | Live session rooms (brings in `ws` 8, MIT) |
| @anthropic-ai/sdk | 1.20 | Apache-2.0 | Flick with Claude (server only) |
| livekit-server-sdk | 2.20 | Apache-2.0 | Voice and video: makes LiveKit rooms and tokens (server only) |
| livekit-client | 2.26 | Apache-2.0 | Voice and video in the browser (served at `/vendor/livekit-client.js`, loaded only when a call starts). A production dependency since B6, so the server install has it |
| stripe | 23.3 | MIT | Payments: Checkout, saved-card renewals, refunds, webhook signatures (server only) |
| @electric-sql/pglite | 0.6 | Apache-2.0 | PostgreSQL inside Node, for this Mac and tests (no install) |
| pg | 8.23 | MIT | Connects to a normal PostgreSQL server in production |
| nodemailer | 10.6 | MIT-0 | Sends email over SMTP when `SMTP_URL` is set |

## Local tools (not committed, in `tools/`)

| Tool | Version | Licence | Use |
|---|---|---|---|
| Go | 1.27.5 (darwin-amd64, from go.dev, sha256 checked) | BSD-3-Clause | Builds the LiveKit server on this Mac |
| LiveKit server | 1.14.0 (built from github.com/livekit/livekit, tag v1.14.0) | Apache-2.0 | Self-hosted voice and video. `npm run livekit`. Your own server uses LiveKit's Linux release instead |

LiveKit has no macOS download, so it was built from source:
`git clone --depth 1 --branch v1.14.0 https://github.com/livekit/livekit tools/livekit-src`, then in that folder
`go build -o ../livekit-server ./cmd/server` with `GOPATH`, `GOMODCACHE` and `GOCACHE` inside `tools/`.
