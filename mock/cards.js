/* Mock backend for collectible session cards (F.api.cards). The real backend implements the same functions
   (docs/api/cards.md, API-CONTRACT.md "Session cards").

   Every child who takes part in a session gets one card for it. Cards are derived from the records a live room leaves
   when it ends (mock/live.js finish(): db.sessionResults[childId] for the child's latest session with its details, and
   db.sessionScores[childId] for every session they attended), lazily, the first time anyone reads the child's cards.
   Deriving is idempotent: one card per child per session (keyed by session id), numbered in order within the Season.
   Missing a session never removes or locks a card.

   A card holds the child's own facts only: the session question, their first name and avatar colour, their world,
   their Sparks, their stand, one highlight, their squad's name, the date and the Season week. Never a surname, age,
   photo, anything anyone said, or another child.

   Stored as db.sessionCards[childId] = [{ id, sessionId, at, question, earned, stand, facts, squadId, squadName }].
   db.cardSharing[childId] = true/false (the parent's "Let {name} share cards"; config.cards.sharingDefault if unset).
   db.cardsSent[childId] = { [cardId]: at } (cards the child sent to their parent). */
(() => {
'use strict';
const F = window.Flicky;
const M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const day = 864e5;

/* ---------- config ----------
   highlights: checked in this order; the first one the session's facts match is the card's highlight. The last has no
   rule and always matches. rarities: from the most common to the rarest; a card takes the rarest one it matches.
   `any`: one of these facts; `all`: every one of them. Labels are English keys, translated where they are shown. */
M.CONFIG.cards = M.CONFIG.cards || {
  highlights: [
    { id: 'faceoffWon', label: 'Won a Face-off', em: '⚔️' },
    { id: 'caughtFlick', label: 'Caught Flick', em: '🕵️' },
    { id: 'braveRethink', label: 'Brave rethink', em: '🔄' },
    { id: 'climbed', label: 'Climbed a step', em: '🪜' },
    { id: 'reason', label: 'Gave a reason', em: '💬' },
  ],
  rarities: [
    { id: 'common', label: 'Common' },
    { id: 'bright', label: 'Bright', any: ['faceoffWon', 'caughtFlick'] },
    { id: 'rare', label: 'Rare', all: ['braveRethink', 'faceoffWon'] },
  ],
  sharingDefault: false,
  /* session kinds that never make a card (a practice room doesn't count; a catch-up room has no squad session) */
  skipKinds: ['practice', 'catchup'],
};
const CC = () => M.fullConfig().cards || M.CONFIG.cards;
const ms = v => (typeof v === 'number' ? v : Date.parse(v));

/* ---------- facts, highlight and rarity (exported for tests) ---------- */
/* The facts a highlight or rarity can ask about, from one session's result. */
const factsOf = r => {
  const won = (r.faceoffs || []).some(d => d && d.won) || (r.moves || []).some(m => m.type === 'faceoff');
  const climbed = r.ladderCounts !== false && r.stepFrom != null && r.stepTo != null && r.stepTo < r.stepFrom;
  return { faceoffWon: !!won, caughtFlick: (r.caught || 0) > 0, braveRethink: !!(r.changedMind || r.after === 'changed'), climbed: !!climbed, reason: true };
};
const matches = (rule, facts) => (!rule.any || rule.any.some(k => facts[k])) && (!rule.all || rule.all.every(k => facts[k]));
const highlightOf = (facts, cc = CC()) => (cc.highlights.find(h => h.id === 'reason' || facts[h.id]) || cc.highlights.at(-1)).id;
const rarityOf = (facts, cc = CC()) => { let out = cc.rarities[0]?.id || 'common'; for (const r of cc.rarities) if ((r.any || r.all) && matches(r, facts)) out = r.id; return out; };
M.cardRules = { factsOf, highlightOf, rarityOf };

/* The Season a moment falls in (config.seasons), its number (1 = the first Season) and week. */
const seasons = () => [...(M.fullConfig().seasons || [])].sort((a, b) => ms(a.from) - ms(b.from));
const seasonAt = t => {
  const list = seasons(), i = list.findIndex(s => ms(s.from) <= t && t < ms(s.to) + day);
  if (i < 0) return null;
  const s = list[i], weeks = s.weeks || M.CONFIG.season?.weeks || 12;
  return { id: s.id, no: i + 1, name: s.name || '', weeks, week: Math.min(weeks, 1 + Math.floor((t - ms(s.from)) / (7 * day))), from: ms(s.from), to: ms(s.to) };
};

/* ---------- deriving (server side) ---------- */
const questionOf = (db, sessionId, r) => db.sessionMeta?.[sessionId]?.questionKey || db.sessionMeta?.[sessionId]?.question || r?.question || null;
const skip = r => !r || r.practice || (CC().skipKinds || []).includes(r.kind);
/* Adds the card for one session if the child has none for it yet. Later, fuller facts (from the latest result) fill a card
   that was first made from the scores alone. -> true if anything changed. */
function upsert(db, c, rec) {
  const list = db.sessionCards[c.id] = db.sessionCards[c.id] || [];
  const was = list.find(x => x.sessionId === rec.sessionId);
  if (was) {
    if (!rec.full || was.full) return false;
    Object.assign(was, { ...rec, squadId: was.squadId, squadName: was.squadName }); return true;
  }
  const t = db.squads?.[c.squadId];
  list.push({ ...rec, squadId: c.squadId || null, squadName: t?.name || '' });
  return true;
}
/* Makes every card the child is owed and not yet given. Safe to run any number of times. */
function derive(db, childId) {
  const c = db.children[childId]; if (!c) return false;
  db.sessionCards = db.sessionCards || {};
  let changed = false;
  /* the latest session, with its details */
  const r = db.sessionResults?.[childId];
  if (r && r.sessionId && !skip(r)) {
    const facts = factsOf(r);
    changed = upsert(db, c, { sessionId: r.sessionId, at: r.at || Date.now(), question: questionOf(db, r.sessionId, r), earned: r.earned || 0, stand: r.side || r.stand || null, facts, full: true }) || changed;
  }
  /* every other session they came to (Logic in sessionScores is the Sparks they earned) */
  for (const s of db.sessionScores?.[childId] || []) {
    if (!s.sessionId || (CC().skipKinds || []).includes(s.kind) || (r?.practice && r.sessionId === s.sessionId)) continue;
    if (db.sessionCards[childId]?.some(x => x.sessionId === s.sessionId)) continue;
    changed = upsert(db, c, { sessionId: s.sessionId, at: s.at || Date.now(), question: questionOf(db, s.sessionId, null), earned: s.logic || 0, stand: s.side || null, facts: factsOf({}), full: false }) || changed;
  }
  return changed;
}
M.deriveCards = childId => { const db = M.db(); if (derive(db, childId)) M.save(); };

/* When cards.js runs in the tab that hosts the room, the card is made at once, with the child's stand. */
M.liveHooks = M.liveHooks || [];
const hook = (st, res, db) => {
  if ((CC().skipKinds || []).includes(st.kind)) return;
  db.sessionCards = db.sessionCards || {};
  for (const x of res) {
    if (!x.attended) continue;
    const c = db.children[x.childId], r = db.sessionResults?.[x.childId]; if (!c || !r || r.sessionId !== st.id || r.practice) continue;
    upsert(db, c, { sessionId: st.id, at: st.endedAt || Date.now(), question: st.questionKey || st.question || null, earned: r.earned || 0, stand: st.players?.[x.childId]?.side || null, facts: factsOf(r), full: true });
  }
};
hook.special = true; /* squad vs squad and the finale make cards too */
M.liveHooks.push(hook);

/* ---------- what the apps get ---------- */
/* A card as the child and their parent see it. First name and avatar colour only; nothing about anyone else. */
function view(c, rec, n, sentAt) {
  const S = seasonAt(rec.at), facts = rec.facts || {};
  return { id: `card_${c.id}_${rec.sessionId}`, childId: c.id, sessionId: rec.sessionId, n, at: rec.at,
    season: S ? { id: S.id, no: S.no, name: S.name, week: S.week } : null,
    question: rec.question || null, firstName: c.firstName, colour: c.colour, world: c.world || 'creatures',
    earned: rec.earned || 0, stand: rec.stand || null, highlight: highlightOf(facts), rarity: rarityOf(facts),
    squadName: rec.squadName || '', sentToParent: sentAt || null };
}
/* The child's whole set: the current (or latest) Season first, numbered in order within each Season. */
function setFor(childId) {
  M.deriveCards(childId);
  const db = M.db(), c = db.children[childId], recs = [...(db.sessionCards?.[childId] || [])].sort((a, b) => a.at - b.at), sent = db.cardsSent?.[childId] || {};
  const count = {};
  const cards = recs.map(rec => { const k = seasonAt(rec.at)?.id || 'none'; count[k] = (count[k] || 0) + 1; return view(c, rec, count[k], sent[`card_${c.id}_${rec.sessionId}`]); });
  const cur = seasonAt(Date.now());
  const t = db.squads?.[c.squadId], plan = M.fullConfig().plans?.[t?.type];
  return { childId, sharing: sharingOf(db, childId), perWeek: plan?.perWeek || 1,
    season: cur ? { id: cur.id, no: cur.no, name: cur.name, weeks: cur.weeks, week: cur.week } : null,
    cards: cards.reverse() };
}
const sharingOf = (db, childId) => { const v = db.cardSharing?.[childId]; return typeof v === 'boolean' ? v : !!CC().sharingDefault; };
/* The parent of this child, and nobody else (not staff, not a facilitator, not another family). */
const ownParent = childId => { const s = M.need('parent'); const c = M.db().children[childId]; if (!c) throw E('not_found'); if (c.familyId !== s.familyId) throw E('forbidden'); return { s, c }; };

M.extend('cards', {
  /* The signed-in child's cards. -> { childId, sharing, perWeek, season, cards: [card] } (newest first) */
  mine: () => { const s = M.need('child'); M.ownChild(s.childId); return M.wait(setFor(s.childId)); },
  /* A parent's copy of one of their own children's cards. Same shape as mine(). */
  forChild: childId => { ownParent(childId); return M.wait(setFor(childId)); },
  /* The child sends one of their cards to their parent's copy. Works whether sharing is on or off. -> the card */
  sendToParent: cardId => {
    const s = M.need('child'), set = setFor(s.childId), card = set.cards.find(x => x.id === cardId);
    if (!card) throw E('not_found');
    const db = M.db(); db.cardsSent = db.cardsSent || {}; const mine = db.cardsSent[s.childId] = db.cardsSent[s.childId] || {};
    mine[cardId] = mine[cardId] || Date.now(); M.save();
    return M.wait({ ...card, sentToParent: mine[cardId] });
  },
  /* The parent's switch "Let {name} share cards". -> { childId, sharing } */
  setSharing: (childId, on) => {
    ownParent(childId);
    if (typeof on !== 'boolean') throw E('invalid', null, { field: 'on' });
    const db = M.db(); db.cardSharing = db.cardSharing || {}; db.cardSharing[childId] = on; M.save();
    M.audit('cards.setSharing', { childId, on });
    return M.wait({ childId, sharing: on });
  },
});

/* ---------- made-up history, so the set has something in it ----------
   Cards from earlier sessions this Season for the demo children, as the server would have stored them. They go straight
   into db.sessionCards (not into the session scores, which reports and the portal read). */
M.seed('cards', db => {
  const now = Date.now(), qs = ['Is it fair that older kids get a later bedtime?', 'Should every squad have a pet?', 'Should robots run sports matches?', 'Is a white lie ever kind?'];
  db.sessionCards = db.sessionCards || {};
  const past = (childId, list) => {
    const c = db.children[childId]; if (!c) return;
    const t = db.squads?.[c.squadId], mine = db.sessionCards[childId] = db.sessionCards[childId] || [];
    for (const [i, weeksAgo, earned, stand, f] of list) {
      const sessionId = `${c.squadId}_cards-demo-${i}`;
      if (mine.some(x => x.sessionId === sessionId)) continue;
      const facts = { faceoffWon: f.includes('F'), caughtFlick: f.includes('C'), braveRethink: f.includes('R'), climbed: f.includes('U'), reason: true };
      mine.push({ sessionId, at: now - weeksAgo * 7 * day, question: qs[i % qs.length], earned, stand, facts, full: true, squadId: c.squadId, squadName: t?.name || '' });
    }
  };
  /* Maya missed one week: her set just has no card for it. */
  past('c_maya', [[0, 4, 3, 'yes', ''], [1, 3, 5, 'no', 'U'], [3, 1, 6, 'depends', 'FR']]);
  past('c_leo', [[2, 2, 3, 'no', 'C']]);
});
})();
