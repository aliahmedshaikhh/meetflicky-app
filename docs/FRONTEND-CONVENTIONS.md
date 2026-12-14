# Flicky front end: conventions

The front end only. The backend team implements the API in `API-CONTRACT.md`; until then the mock backend in `mock/` stands in.

## Loading order on every app page

```html
<head>
  …
  <script src="../js/flicky/i18n.js"></script>            <!-- first: sets <html lang dir> before paint -->
  <link rel="stylesheet" href="../css/flicky-shared.css">
  …the app's own CSS…
</head>
<body>
  …
  <script src="../js/flicky/api.js"></script>
  <!-- mock backend: the real adapter replaces these lines -->
  <script src="../mock/seed.js"></script>
  <script src="../mock/adapter.js"></script>
  <script src="../mock/<app>.js"></script>
  <!-- /mock -->
  <script src="../student/flick-art.js"></script>          <!-- if the app uses Flick art -->
  <script src="<app>.js"></script>
</body>
```

Classic scripts, no build step, no modules. Everything shared hangs off `window.Flicky` (`F`).

## Rules

1. **Data only through `Flicky.api`.** Screens hold no sample data. Every person, number, list or record comes from an
   API call. Made-up data lives in `mock/<app>.js` (via `Flicky.mock.seed('<name>', db => …)`); new API functions go
   there too (via `Flicky.mock.extend('<namespace>', { fn })`). Never edit `mock/adapter.js`, `mock/seed.js` or
   `js/flicky/*`; if the core needs a change, report it.
2. **Every API call is async** and can fail. Show `Flicky.errorText(err)` in the app's toast on failure. Never assume success.
3. **Start with `Flicky.boot({ app, roles, signIn })`** and render after it resolves. `F.config` then holds config.
4. **No hard-coded config.** Prices (`F.price(planId)`), plan details, session lengths, Sparks values, limits,
   retention days, policy version, ages: all from `F.config`. Never type `$9`, `45 min`, `+2 ⚡` etc. into code.
5. **Every visible string goes through `F.L()`**, including aria-labels, alt text, toasts, titles and downloads.
   Variables use placeholders: `L('{name}’s best reason', { name })`, never string concatenation around `L()`.
   Plurals: separate keys (`'1 session'`, `'{n} sessions'`). Dates, times, numbers and money use `F.i18n.fmt.*`.
6. **Translations:** for each app write `i18n/ar/<app>.js` and `i18n/fr/<app>.js` (Indonesian is retired for now; its files are in `_archive/i18n-id/`)
   (`Flicky.i18n.add('ar', { 'English': 'ترجمة' })`), covering every `L()` string in that app. Start each file with
   `/* DRAFT translation (<lang>), written by Claude. Needs review by a native speaker before launch. */`.
   Kid-facing copy: short, warm, simple. Arabic: Modern Standard Arabic, Gulf-friendly.
7. **Language switcher:** put `<span data-lang-slot></span>` in the app's header or settings (and on sign-in
   screens). `F.boot` fills it. Settings screens that had a "Language" row use the same switcher.
8. **Right-to-left:** Arabic flips the page (`dir="rtl"`). In the app's CSS replace physical sides with logical ones
   (`margin-inline-start`, `padding-inline`, `inset-inline-start`, `text-align: start`, `border-inline-end`…).
   Arrows/chevrons that point a way get class `flip-rtl`. Check `translateX` animations. Charts and the Ladder
   stage may stay left-to-right if mirroring would confuse; say which in your report.
9. **Child privacy:** other families see a child's first name and avatar only (spec, CLAUDE.md §4), never surname,
   age, school or photo. No direct messages between children and no public profiles. Nothing stored in the browser may
   hold other children's names. No religion, ethnicity or health fields anywhere (forms, records, filters, exports).
10. **Names:** no `jb-`/`JB`/`juniorbase`. Browser storage keys start `flicky-` and only hold display preferences.
    Reference numbers use `FL-`.
11. **Keep the look.** Same markup classes and CSS; don't redesign. Check 390 px and 1440 px.
12. **Prototype shortcuts** (demo sign-in buttons, "start over") go in a `.proto-bar` and call
    `F.api.auth.mockAs(...)` or `F.mock.reset()`; guard them with `if (F.mock)` so they vanish with the real backend.
13. **Document every API function you add** in `docs/api/<app>.md`: name, inputs, output shape, who may call it,
    what the backend must check, and errors. Mark anything that belongs to a later build phase.
14. **Words (CLAUDE.md §3), in every language:** squad (ar فرقة, fr équipe; "{name} squad" in English), Playground and
    Squad Live (Latin script in ar and fr), Flick by name, Sparks written number then ⚡ then the word ("+2 ⚡ Sparks"),
    the Ladder and its steps, Face-off, Take a stand, Give your reason, Catch Flick, Challenge Flick, Rethink, Logic and
    Character (Honesty, Fairness, Humility, Kindness), Season. Never tribe, Arena, "AI referee", chairs, rows, seats,
    seat duel, journey, Adab, "Fair Play" as a score, reasoning class, JuniorBase. "Character (Akhlaq)" (ar الأخلاق)
    is only the Arabic values pack's name.
