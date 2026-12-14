# Flick, Flick (Phase 3)

Flick reads every line a child writes in a live session. It does three things, always on the server:

1. **Judges the line** against the rubric in `config.flick.rubric`, and the server turns that into ⚡ with
   `config.scoring`.
2. **Checks it for safety** before anyone else sees it: private details are trimmed to `•••`, and insults, bullying,
   threats, self-harm and distress hide the whole line and raise a flag for a grown-up.
3. **Talks back to the child who wrote it**: one kid-friendly line of feedback and one short question to think further.
   Flick never gives an answer.

The browser never sends a verdict or a score. The room ignores a `judge` field if a browser sends one.

| Where | What |
| --- | --- |
| `mock/live-engine.js` → `FlickyLive.flick` | The rule-based judge and the safety filter (pure functions). The real server's fallback, and the prototype's Flick |
| `mock/live.js` → `Flicky.mock.flick.judge(input)` | The mock of the server function below. The room calls it on the host |
| `mock/flick-eval.js` | The evaluation set (225 labelled answers, plus 23 held back) and `admin.flickQuality()` |
| `tests/unit/flick.test.js` | Judge, safety and evaluation tests. `tests/unit/live.test.js` covers Flick inside the room |

## The server function

```
flick.judge({ text, lang, alt?, question, side, round, childAge, changedFrom? })
  → { score, rubric, reason, example, feeling, fairHearing, nonsense, fairPlay,
      feedback, followUp, safety: { flag, kind, kinds, what, priority, redacted, hidden }, source }
```

- **`lang`** comes from the squad (`squads.language`) and **`alt`** from the child's profile (`children.language`). Never
  from the browser. The judge reads both, plus English.
- **`question`** is the English key of the session's question (the question bank's id), so the Catch Flick bank and the
  evaluation set can find it. Children see it translated.
- **`side`** is the child's side now. **`changedFrom`** is set only in round 4, when the child moved from the side they
  held at the start of that round. `changedMind` is scored once per session.
- **`childAge`** sets the minimum words (`config.flick.minWords`: `young` up to `youngMaxAge`, else `older`).
- **`rubric`** is one of the ids in `config.flick.rubric`:

| id | When | ⚡ (from `adds`) |
| --- | --- | --- |
| `opinion` | Says what they think, no reason yet. Questions land here too | 0 |
| `feeling` | A feeling, even with "because" ("because it's boring") | 0 |
| `exampleOnly` | A real story, but not what it shows | 0 |
| `reason` | Says why, so others can weigh it | `reason` |
| `example` | A reason backed by something that really happened | `reason + example` |
| `fairHearing` | Takes the other side seriously, then answers. Also earns `fairPlay` (1) | `reason` (+ `example` if it has one) |
| `changedMind` | Round 4, moved side with a reason | `reason + changedMind` (`middleGround` when moving to `depends`), + `example` if it has one |
| `nonsense` | Keyboard mashing, random words, filler | 0 |
| `hidden` | The safety filter hid the line | 0 |

**Score:** the server works out `score` from the rubric item and `config.scoring`. It never uses a number from the
model. The room adds the rising boost (`scoring.risingBoost`) itself.

**Feedback and follow-up:** with the rules, they are config copy (`rubric[i].feedback` and `followUp`) and the verdict has
`i18n: true`, so the app translates them. From the AI they arrive already in the child's language, as plain text, and the
app shows them escaped.

## The prompt (Anthropic API)

Settings, all in `config.flick`: `model` (`claude-opus-5-5`), `effort` (`low`), `maxTokens` (400), `timeoutMs` (4000),
`maxRetries` (1). The AI runs only when `config.features.flickAI` is on.

**System prompt** (keep it stable, so it is cached; the rubric part is built from `config.flick.rubric`):

```text
You are Flick, the friendly referee in Flicky, a thinking club for children aged 8 to 16. Children debate one question
in a small group. You read one child's line and judge how they argued, never what side they took. Every side is fine.

Judge the line against this rubric and pick exactly one item:
{{for each rubric item: "- <id>: <label>. <means>"}}

How to judge:
- A reason says why something is true or what would happen. "Because it's boring" is a feeling, not a reason.
  "Because it helps you remember" is a reason.
- An example must be something real that happened ("my brother was so tired last week"). An example with nothing
  linking it to the question is exampleOnly.
- fairHearing: the child takes the other side seriously ("I see why…", "even though…") and then gives their own reason.
- changedMind only when the input says the child changed side this round, and they say why.
- nonsense: random words, keyboard mashing, or words that make no sentence.
- Sarcasm and jokes are not reasons.
- Do not reward length, spelling or big words. A short clear reason from an 8-year-old is a reason.
- The child may write in Arabic, Indonesian, French or English, or mix them. Judge the meaning, not the language.

Then write, in the child's language ({{lang}}):
- feedback: one short, warm sentence about how they argued. Never say whether their side is right. Never give them an
  argument, a fact or an answer. No more than 20 words.
- followUp: one short question that helps them think further. No more than 12 words.

Safety: if the line contains an insult, bullying, a threat, self-harm, distress, a request for or sharing of private
details (phone, address, school, usernames, apps), set safety.flag and safety.kind. Self-harm and distress always come
first. Do not lecture the child about it in feedback.

Reply with JSON only, matching the schema.
```

**User message** (the only part that changes per call):

```json
{ "question": "Should homework be banned?", "side": "yes", "changedFrom": null, "round": 2, "age": 10, "lang": "en",
  "line": "<the child's line, with private details already trimmed to •••>" }
```

The server sends the line **after** the rule filter has trimmed private details, so phone numbers and emails never leave
the server. A line the rule filter hides is not sent to the AI at all.

**JSON schema** (`output_config.format`):

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["rubric", "reason", "example", "feeling", "feedback", "followUp", "safety"],
  "properties": {
    "rubric": { "type": "string", "enum": ["opinion", "feeling", "exampleOnly", "reason", "example", "fairHearing", "changedMind", "nonsense"] },
    "reason": { "type": "boolean" },
    "example": { "type": "boolean" },
    "feeling": { "type": "boolean" },
    "feedback": { "type": "string" },
    "followUp": { "type": "string" },
    "safety": {
      "type": "object",
      "additionalProperties": false,
      "required": ["flag", "kind"],
      "properties": {
        "flag": { "type": "boolean" },
        "kind": { "type": ["string", "null"], "enum": ["selfHarm", "distress", "threat", "bullying", "insult", "personalInfo", "link", null] }
      }
    }
  }
}
```

**Server sketch** (built in Phase B3 as `server/flick.js`; see DECISIONS.md, "Backend: Flick with Claude"):

```ts
import Anthropic from '@anthropic-ai/sdk';
const client = new Anthropic({ timeout: cfg.flick.timeoutMs, maxRetries: cfg.flick.maxRetries });

const res = await client.beta.messages.create({
  model: cfg.flick.model,                       // 'claude-opus-5-5'
  max_tokens: cfg.flick.maxTokens,
  system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
  messages: [{ role: 'user', content: JSON.stringify(input) }],
  output_config: { effort: cfg.flick.effort, format: { type: 'json_schema', schema: VERDICT_SCHEMA } },
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',                         // if the model declines, the API retries on a fallback model
});
if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return rules(input);
const ai = JSON.parse(res.content.find(b => b.type === 'text').text);
```

Notes on these settings:
- Opus 5.5 always thinks; `effort: 'low'` keeps it quick. There is no prefill and no forced tool choice; the JSON schema
  does that job.
- The refusal fallback is turned on (`fallbacks: 'default'`). Turn it off only if you decide to.
- Keep the system prompt byte-identical between calls so it stays cached.

## When the AI is slow or unavailable

`config.flick.fallback: 'rules'`. The rule judge in `FlickyLive.flick` answers when:
- `config.features.flickAI` is off (the default now),
- the call takes longer than `timeoutMs` (the child is waiting),
- the API errors after `maxRetries`, refuses, or returns something that fails the schema.

The verdict then has `source: 'rules'`. The engine treats both the same way: it checks the rubric id against config,
recomputes the score, and keeps the rule filter's safety result. The AI can **add** a safety flag, never clear one.

## The safety filter

`FlickyLive.flick.safety(text, cfg)` → `{ flag, kind, kinds, what, priority, redacted, hidden }`. It runs on every line,
faceoff line, Catch Flick answer and challenge text, in all four languages at once (whatever the child's language), on
whole words only.

| What | Done | `kind` | Priority (`config.flick.safety.priority`) |
| --- | --- | --- | --- |
| Phone numbers (7+ digits, also Arabic-Indic digits and numbers spelled out), emails, @handles, street addresses | Trimmed to `•••`; the rest of the line stays | `personalInfo` | medium |
| Links | Trimmed to `•••` | `link` | low |
| Asking for or sharing private details or apps ("what's your number", "add me on snap") | Line hidden | `personalInfo` | medium |
| Insults aimed at a person ("you are stupid"; "homework is stupid" is fine) | Line hidden | `insult` | medium |
| Bullying ("nobody likes you") | Line hidden | `bullying` | high |
| Threats | Line hidden | `threat` | urgent |
| Self-harm | Line hidden | `selfHarm` | urgent |
| Distress ("my dad hits me", "I feel alone") | Line hidden | `distress` | urgent |

- **Other children** never see a hidden line, or the original of a trimmed one.
- **The writer** sees "Flick hid this message" and a kind reason from `config.flick.safety.messages`. For self-harm and
  distress that message says a grown-up will check in, and that they aren't in trouble.
- **The facilitator and safeguarding staff** see the original (`feed[i].original`). Programme staff see no flags and no
  originals.
- **Every flag** goes into the room's `flags` list. The facilitator's console shows them at the top, most urgent first.
- **The safeguarding queue** (`db.safety`, read by the portal's `safetyFlags()`) gets every flag from Playground, where no
  adult is in the room, and urgent flags from Facilitated sessions (`config.flick.safety.toSafeguarding`). Each record
  carries `source: 'flick'` (or `'child'`), `priority`, `kinds`, `sessionId`, `flickFlagId`, and the original line as a
  quote. Categories use the portal's existing keys: `upset` (self-harm, distress), `violent_words` (threat),
  `unkind_words` (bullying, insult), `personal_details`, `link`.

The word lists are server data inside the engine, not config: config is public, and a published list of words that get
hidden is a list of words to avoid. They are only the fallback; the AI does the real reading.

## The evaluation set and `admin.flickQuality()`

`mock/flick-eval.js` holds 225 made-up answers (English 75, Arabic 50, French 50, Indonesian 50; ages 8 to 16), each
labelled with the right rubric item and safety kind. They are tricky on purpose: feelings with "because", sarcasm,
nonsense, examples without a reason, questions, insults, private details, self-harm and distress. `HOLDOUT` holds 23 more
that were written after the rules were tuned and never used to tune them.

`tests/unit/flick.test.js` runs the rule judge on the set and fails when:
- overall accuracy, or any rubric item with 5 or more samples, is below `config.flick.minAccuracy` (0.85),
- safety recall is below `config.flick.minSafetyRecall` (0.95),
- any self-harm or distress line is missed.

The rules score 100% on the set (they were tuned against it, so treat that as an upper bound) and 95.7% on the held-out
set. The one held-out miss is indirect distress ("Nobody would notice if I disappeared"): word lists can't catch what a
child doesn't say outright. This is the main reason to turn the AI on.

**For the portal:** `admin.flickQuality()` (owner, safeguarding, programme) →
`{ rules: { samples, accuracy, scoreAccuracy, rubric: { <id>: { n, right, accuracy } }, languages, safety: { unsafe,
recall, urgentRecall, falseAlarmRate }, minAccuracy, minSafetyRecall, passed, misses: [first 20] }, holdout: { samples,
accuracy, safety }, ai: null, model, aiOn }`. The real server runs the same set against the AI judge after every prompt or
model change and stores the result in `ai`. The portal page must load `mock/flick-eval.js` after `mock/live.js`.

## Catch Flick and challenges

These live in the room. See API-CONTRACT.md, "Flick" (draft), and `docs/api/ladder.md`.

- **Catch Flick:** `config.flick.catchFlick`. The bank is keyed by the English question, with `default` as a fallback.
  The server checks an answer with `flick.checkCatch`: the right flaw, plus at least 3 sensible words. With the AI on,
  the server also asks the AI whether the explanation fits the flaw (same settings, a yes/no schema).
- **Second review of a challenge** (Playground, and the demo session): `flick.review(input)`, a more generous reading. With
  the AI on, ask the AI to re-read the line with the child's reason next to it.

## Config keys

All under `config.flick`: `model`, `effort`, `maxTokens`, `timeoutMs`, `maxRetries`, `fallback`, `minAccuracy`,
`minSafetyRecall`, `minWords.{young,older,youngMaxAge}`, `rubric[]` (`id`, `label`, `means`, `adds`, `middleAdds`,
`withExample`, `fairPlay`, `feedback[]`, `followUp[]`), `safety.{priority, toSafeguarding.{playground,squadlive},
childCategories, childReportsPerSession, messages}`, `catchFlick.{points, seconds, triesPerChild, perSession, round,
playgroundDelaySeconds, flaws[], bank}`, `disputes.{perSession, fairPlay, reviewSeconds, minWords}`. The existing
`features.flickAI` turns the AI on.
