# Session cards API (`F.api.cards`, mock in `mock/cards.js`)

Collectible session cards: every child who takes part in a session gets one card for it. The student app shows the
child's set ("My cards", and the newest card on the session recap); the parent app keeps a copy of each child's cards
(Progress → Session cards) and the switch "Let {name} share cards". The card is drawn by `student/session-card.js`
(HTML and a PNG on a canvas; no libraries), loaded by both apps.

All functions return Promises and throw `Flicky.ApiError` codes: `signed_out`, `forbidden`, `not_found`, `invalid`.

## The card

```js
{ id: 'card_<childId>_<sessionId>', childId, sessionId, n, at,
  season: { id, no, name, week } | null,      // the Season the session fell in; no = 1 for the first Season
  question,                                   // the session's question key (translated where shown)
  firstName, colour, world,                   // the child's own first name, avatar colour and world. Nothing else.
  earned,                                     // Sparks earned in that session
  stand,                                      // 'yes' | 'no' | 'depends' | null
  highlight,                                  // config.cards.highlights[].id
  rarity,                                     // config.cards.rarities[].id
  squadName,                                  // shown as "{name} squad"
  sentToParent }                              // time the child sent it to their parent, or null
```

**Privacy (must hold on the server):** a card never holds a surname, age, photo, school, another child's id or name,
or anything anyone said. The only words from the session are its question.

## Functions

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `cards.mine()` | child | – | `{ childId, sharing, perWeek, season: { id, no, name, weeks, week } \| null, cards: [card] }` (newest first) | The signed-in child's own cards only. Makes any card the child is owed first (see "Making cards"). |
| `cards.forChild(childId)` | parent | child id | same shape as `mine()` | `forbidden` unless the caller is a **parent of this child's family**. Staff, facilitators and other families get `forbidden`; unknown child `not_found`. |
| `cards.sendToParent(cardId)` | child | card id | the card, with `sentToParent` set | The card must be the caller's own (`not_found` otherwise). Idempotent: sending again keeps the first time. Works whether sharing is on or off. A later phase may also notify the parent. |
| `cards.setSharing(childId, on)` | parent | child id, boolean | `{ childId, sharing }` | Parent of this child only (`forbidden` for the child, staff and other families). `invalid` (field `on`) if not a boolean. Audit-logged. |

## Making cards (server side)

- One card per child per session they attended, keyed by `(childId, sessionId)`; making them again changes nothing.
- The mock derives cards lazily from what the live room leaves (`db.sessionResults` for the latest session with its
  details, `db.sessionScores` for every attended session) and also from a live hook when `mock/cards.js` runs in the tab
  hosting the room (that path also records the child's stand). The real backend should make the card when the session
  ends.
- Practice and catch-up rooms make no card (`config.cards.skipKinds`).
- Numbering: `n` is the card's place by date within its Season (Card 3 of Season 1).
- Missing a session never removes or locks a card. There are no random draws, packs or anything paid.
- Highlight: the first of `config.cards.highlights` whose fact is true: Won a Face-off, Caught Flick, Brave rethink
  (changed their mind for a good reason), Climbed a step (Ladder sessions only), else Gave a reason.
- Rarity: the rarest of `config.cards.rarities` the session matches (`any` of / `all` of the facts above):
  common; bright = a Face-off win or Catch Flick; rare = a brave rethink plus a Face-off win.

## Sharing

- `config.cards.sharingDefault` is `false`: a child's sharing is off until their parent turns it on.
- Off: the child's "Share" button is "Send to my parent" (`sendToParent`).
- On: the child's "Share" uses the device share sheet (`navigator.share` with the PNG) where it can, else a download.
  Children never post to social media from Flicky directly.
- Parents can always save or share any of their child's cards.
- Saving downloads `flicky-card-{n}.png`, drawn from the card fields above only.

## Config

```js
config.cards = {
  highlights: [{ id, label, em }],               // in priority order; the last one always matches
  rarities: [{ id, label, any?: [fact], all?: [fact] }],   // most common first
  sharingDefault: false,
  skipKinds: ['practice', 'catchup'],
}
```
Facts: `faceoffWon`, `caughtFlick`, `braveRethink`, `climbed`, `reason`. Labels are English keys translated in the apps.
