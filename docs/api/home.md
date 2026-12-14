# Homepage (marketing site): API use and config contract

Files: `index.html`, `js/home.js`, `css/home.css`, `css/flick.css`, `i18n/{ar,fr}/home.js`, `tests/unit/home.test.js`.

## API functions

The homepage adds **no API functions**. It is a public page and calls only the core, through `Flicky.boot({ app: 'home' })`:

| Call | Who may call | Used for |
| --- | --- | --- |
| `config.get()` | anyone, signed out included | prices, plans, trial terms, scoring, age bands, season, character points, badges, practice, values packs, levels, Catch Flick Sparks |
| `auth.current()` | anyone | (boot only; the page shows the same thing signed in or out) |

Backend notes:
- `config.get()` must be callable **without a session** and must return only public settings (no payouts, no
  safeguarding contacts are needed here). It should be cacheable (CDN, short TTL), since every visitor loads it.
- If `config.get()` fails, the page keeps its static English HTML and the sample round shows `Flicky.errorText(err)`.

## Load order (why it differs from the app pages)

`index.html` loads `js/flicky/i18n.js` in `<head>`, then `js/flicky/api.js`, the mock lines (marked
`mock backend: replace with the real adapter`) and `js/home.js` at the end of `<body>`. The kit's ES modules
(`assets/system.js`, `assets/motion/motion.js`, `assets/layout/layout.js`) are **no longer `<script type="module">`
tags**: `home.js` imports them, in that order, after boot has translated the page and filled config texts. They split
the hero `<h1>` and the word-highlight statement (`#why`) into words, so they must see the final text. If the import
fails (page opened as a file), the page stays readable, as before.

## Sections (spec §12)

Hero with the playable sample round (`#play`) · what Flicky is and the Sparks flip cards (`#why`) · a session, the five
rounds and Challenge Flick (`#session`) · how a Season works, with the Ladder slider and four facts (`#season`) · the
Logic and Character scores (`#scores`) · parents, safety and schools tabs (`#who`) · plans (`#pricing`) · FAQ (`#faq`).
The problem section (`#problem`) sits between the hero and `#why` (see below).

## Static text

- `data-i18n` on an element: its inner HTML is translated. The key is the English inner HTML with whitespace
  collapsed (see `F.i18n.apply`), e.g. `Inside a session: <span class="squig">five rounds</span>`.
- `data-i18n-attr="aria-label"` (or `alt`, `content`): that attribute is translated.
- Menu links with `data-tab="tab-safe"` / `"tab-sch"` open that tab in `#who`.

## Config texts: `data-config="<key>"`

`home.js` (`Flicky.home.fill(config)`) writes a translated string built from config into every element with
`data-config`. With `data-config-attr="content"` it writes the attribute instead (meta tags); on `<title>` it sets the
text. The English already in the HTML is only the no-script fallback. Inside `[data-plan="<planId>"]` the plan keys
read that plan; a card whose plan is missing from config is hidden. Sparks are written number, ⚡, word
("1 ⚡ Spark", "3 ⚡ Sparks"); where space is tight, "+3 ⚡".

| Key | Config read | English |
| --- | --- | --- |
| `title` (title, og:title), `ages-pill`, `footer-lede` | `ageBands` (lowest min, highest max) | Flicky: the thinking sport for kids 8–16 |
| `description` (meta), `live-squads` | `plans.*.perWeek` | Twice a week your child argues… / Twice a week, in small squads |
| `menu-session`, `session-sticker` | every plan's `minutes`, `perWeek` | A session / Five rounds, 30 or 45 minutes |
| `menu-season`, `season-sticker` | `season.weeks` | The Season / 12 weeks, the Ladder, a finale |
| `menu-parents`, `report-h` | `season.reportDay` (weekday name in the page's language) | A report every Saturday |
| `hero-h1` | none (translated copy) | The thinking sport for kids growing up with AI |
| `hero-lead` | `ageBands`, `trial` | … Your first session is free, no card needed. |
| `spot-q` | `scoring.faceoffAt` | … Reach 3 ⚡ Sparks in a round and you can go into a Face-off … |
| `flip-0`, `flip-1`, `flip-2` | `scoring.opinionOnly`, `reason`, `example` | 0 ⚡ / +1 ⚡ / +3 ⚡ |
| `step-2`, `s2-plus` | `scoring.reason`, `scoring.example` | A reason earns 1 ⚡ Spark … / +3 |
| `step-3` | `scoring.faceoffAt` | When two kids on opposite sides each reach 3 ⚡ Sparks … |
| `step-4`, `s5-catch` | `flick.catchFlick.points` | … earns 2 ⚡ Sparks / 🔎 A made-up fact! +2 ⚡ |
| `step-5`, `s4-badge` | `scoring.changedMind` | … earns 2 ⚡ Sparks and a Humility point |
| `season-lead` | `season.weeks`, `plans.*.perWeek` | A Season is 12 weeks of sessions, twice a week … |
| `season-ladder`, `faq-drop` | `scoring.maxDropPerSession` | … drop one step at most |
| `season-practice` | `practice.minutes.min/max` | Short puzzles, 3–5 minutes a day … |
| `pack-note` | `valuesPacks.akhlaq.name` (through `L()`; empty when there is no such pack) | Arabic-language squads play with the Character (Akhlaq) values pack. |
| `trial-sticker`, `trial-terms` (pricing and closing band) | `trial.coversFirstSession`, `days`, `cardRequired`, `autoRenew` | 🎁 First session free / Your first session is free, no card needed. Nothing renews unless you pick a plan. |
| `plans-lead` | `ageBands`, `season.weeks`, `season.reportDay` | Both plans: ages 8–16, the 12-week Season and the Ladder, … |
| `faq-what` | `ageBands`, `plans.*.perWeek` | A thinking sport for kids 8–16 … |
| `plan-name` | `plans[id].name` (through `L()`; Playground and Squad Live stay in Latin script in ar and fr) | Playground / Squad Live |
| `plan-led` | `plans[id].ledBy` (`flick` or `facilitator`) | Flick runs the session / A certified facilitator plus Flick |
| `plan-price` | `F.price(id)` (`plans[id].price[currency]`), shown "per child a month" | $19 / $79 |
| `plan-try` | `plans[id].name` | Try Playground / Try Squad Live |
| `plan-mode` | `plans[id].mode`, `minutes` | Text sessions, 30 minutes |
| `plan-freq` | `plans[id].perWeek` | Twice a week |
| `plan-squad` | `plans[id].squadMax`, `perWeek`, `ledBy` | Squads of up to 12 / Squads of 10, twice a week |

Lists built from config: `#char-points` (`character.points[].name`, `.means`) and `#badges` (`badges[].em`, `.name`),
all names through `L()`, so a new point or badge needs a dictionary entry in ar and fr.

The sample round reads `scoring` (`reason`, `example`, `faceoffAt` sets the number of meter pips and the Face-off
trigger). It plays Take a stand, Give your reason (Flick asks one follow-up), then a Face-off the squad wins for you, and
you move up one step on a five-kid Ladder. The Season slider reads `season.weeks` (stops at week 1, a third, two
thirds and the last week) and `levels`.

Still copy, not config (ask the product team if they should become config): the Season slider's sample answers,
Ladder steps and Logic and Character sample scores, and the **6-digit** family code length.

Images that still need re-shooting once the apps use the new words: `img/home/parent-report-*`,
`img/home/facilitator-today-*` and `img/home/cc-3-vote-*` are screenshots of the older apps.

## Language switcher

`[data-lang-slot]` in the nav actions (the globe alone at 1024–1279 px, the phone sheet under its buttons) and in the
footer's legal row.

## Share image

`share.jpg` (1200×630) is a screenshot of the English hero, made with Playwright. The `og:image` is still the relative
`share.jpg`; make it an absolute URL when the domain is known.

## The problem section (`#problem`): `config.home.problemSets`

Headline, paragraph and Flick's line ("So who checks the answer?") are static `data-i18n` copy. The four cards and
the sources line are rendered by `Flicky.home.problem(config)` into `#problem-stats` and `#problem-sources`.

There are two sets of four cards. `default` uses US and UK research. `gulf` leads with two OECD PISA 2025 figures
(Saudi Arabia, UAE) and keeps the UK and US figures on checking AI answers, which have no regional equivalent yet.
The Gulf set is shown to Arabic readers and to visitors whose browser time zone is Asia/Dubai, Riyadh, Qatar,
Bahrain, Kuwait or Muscat; everyone else sees the default set. `#problem-stats[data-region]` says which one rendered.

Config (all optional, public):
- `config.home.problemSets`: `{ default: [...], gulf: [...] }`. The older `config.home.problemStats` array still
  works as the default set.
- `config.home.problemRegions`: `{ gulf: { langs: ['ar'], timeZones: ['Asia/Dubai', …] } }`. The first region
  whose language or time zone matches wins.

Until the backend serves them, `home.js` uses `Flicky.home.PROBLEM_STATS`, `PROBLEM_GULF` and `PROBLEM_REGIONS`
(figures checked 11 Dec 2026 at each publisher's own page). One entry per card:

| Field | Type | Example |
| --- | --- | --- |
| `id` | string | `oecd-sa-weekly` |
| `figure` | English copy, translated with `L()` | `54%` |
| `say` | English copy, translated: one full sentence with `{fig}` where the bold figure goes | `{fig} of 15-year-olds in Saudi Arabia use AI chatbots to help them learn at least once a week.` |
| `flick` | English copy, translated: one line on what Flicky does about it; only `<b>` is kept | `In <b>Catch Flick</b>, kids hunt for the mistake Flick hid.` |
| `pic` | the picture: `{ people, of }` figures, or `{ bar, more }` / `{ bar, under }` a bar | `{ bar: 54 }` |
| `source` | publisher name (kept as published; `OECD` is `OCDE` in French) | `OECD` |
| `year` | number | `2026` |
| `url` | `https://` link to the publisher's own page; anything else renders as `#` | `https://www.oecd.org/…` |
| `c` | the card's colour | `#7fb2ff` |

Each card links to `url` in a new tab (`rel="noopener"`). The sources line lists each publisher and year once.

Backend rules: only figures read on the publisher's own page. Allowed domains: `pewresearch.org`,
`literacytrust.org.uk`, `commonsensemedia.org`, `oecd.org` and `oecdedutoday.com` (the unit test checks the
defaults). PISA figures on how teens use AI are allowed in these cards only (CLAUDE.md §3 exception); never in a
heading, and no test-score rankings or World Bank figures. Every `figure`, `say` and `flick` string needs ar and fr
entries in `i18n/<lang>/home.js` (or the translated copy in config), or `Flicky.i18n.missing()` will list it.
