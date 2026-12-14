/* Collectible session cards (mock/cards.js, student/session-card.js). */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.js';

const root = resolve(import.meta.dirname, '../..');
const src = f => readFileSync(resolve(root, f), 'utf8');
let w, F, M;
beforeEach(() => { w = load(['mock/student.js', 'mock/cards.js', 'student/kids-shared.js', 'student/session-card.js']); F = w.Flicky; M = F.mock; M.reset(); F.config = M.CONFIG; });
const code = p => p.then(() => 'ok', e => e.code);
const day = 864e5;

/* What a live room leaves when it ends (mock/live.js finish()), for one child. */
function sessionEnds(childId, sessionId, at, extra = {}) {
  const db = M.db();
  db.sessionResults[childId] = { sessionId, kind: 'regular', live: true, at, claimed: false, earned: 5, stepFrom: 4, stepTo: 4, ladderCounts: true, moves: [], changedMind: false, reasons: 2, caught: 0, faceoffs: [], cards: [], line: 'A line someone said', ladder: [{ id: 'c_m1', firstName: 'Kavya', step: 1 }], ...extra };
  const list = db.sessionScores = db.sessionScores || {};
  (list[childId] = list[childId] || []).push({ sessionId, at, kind: 'regular', logic: extra.earned ?? 5, character: 1, characterPoints: {} });
  db.sessionMeta = db.sessionMeta || {}; db.sessionMeta[sessionId] = { kind: 'regular', question: 'Should homework be banned?', questionKey: 'Should homework be banned?', at, endedAt: at, squadIds: ['orion'] };
  M.save();
}

describe('cards: one per session', () => {
  it('gives one card per session the child took part in, and deriving again adds nothing', async () => {
    await F.api.auth.mockAs('c_maya');
    const a = await F.api.cards.mine();
    const n = a.cards.length;
    expect(a.cards.filter(c => c.sessionId === 'orion_demo-past')).toHaveLength(1);
    sessionEnds('c_maya', 'orion_new-1', Date.now() - 60e3);
    const b = await F.api.cards.mine();
    expect(b.cards).toHaveLength(n + 1);
    expect(b.cards[0]).toMatchObject({ sessionId: 'orion_new-1', question: 'Should homework be banned?', earned: 5, squadName: 'Orion' });
    const c = await F.api.cards.mine(); await F.api.cards.mine();
    expect(c.cards).toHaveLength(n + 1);
    expect(new Set(c.cards.map(x => x.id)).size).toBe(c.cards.length);
    expect(M.db().sessionCards.c_maya.filter(x => x.sessionId === 'orion_new-1')).toHaveLength(1);
  });
  it('a session known only from the scores still gets a card; practice rooms never do', async () => {
    const db = M.db(), t = Date.now() - 2 * day;
    db.sessionScores = db.sessionScores || {}; db.sessionScores.c_maya = [{ sessionId: 'orion_old', at: t, kind: 'regular', logic: 3, character: 1 }, { sessionId: 'orion_prac', at: t, kind: 'practice', logic: 9, character: 0 }];
    M.save();
    await F.api.auth.mockAs('c_maya');
    const set = await F.api.cards.mine();
    expect(set.cards.find(c => c.sessionId === 'orion_old')).toMatchObject({ earned: 3, highlight: 'reason', rarity: 'common' });
    expect(set.cards.some(c => c.sessionId === 'orion_prac')).toBe(false);
    sessionEnds('c_maya', 'orion_p2', Date.now(), { practice: true });
    expect((await F.api.cards.mine()).cards.some(c => c.sessionId === 'orion_p2')).toBe(false);
  });
  it('numbers cards in date order within the Season', async () => {
    const s = (M.CONFIG.seasons || [])[0], from = Date.parse(s.from);
    sessionEnds('c_maya', 'orion_w2', from + 8 * day);
    sessionEnds('c_maya', 'orion_w1', from + 1 * day);
    await F.api.auth.mockAs('c_maya');
    const set = await F.api.cards.mine();
    const inS = set.cards.filter(c => c.season?.id === s.id).sort((a, b) => a.at - b.at);
    expect(inS.map(c => c.n)).toEqual(inS.map((_, i) => i + 1));
    const w1 = inS.find(c => c.sessionId === 'orion_w1');
    expect(w1.season).toMatchObject({ no: 1, week: 1 });
    expect(inS.find(c => c.sessionId === 'orion_w2').season.week).toBe(2);
    expect(F.sessionCard.numberText(w1)).toBe(`Card ${w1.n} of Season 1`);
  });
  it('missing a session removes or locks nothing', async () => {
    await F.api.auth.mockAs('c_maya');
    const before = (await F.api.cards.mine()).cards.map(c => c.id);
    M.db().attendance = { orion_missed: { c_maya: { attended: false } } }; M.save();
    const after = (await F.api.cards.mine()).cards.map(c => c.id);
    expect(after).toEqual(before);
  });
});

describe('cards: highlight and rarity', () => {
  it('picks the highlight in order: Face-off, Catch Flick, brave rethink, climbed, else a reason', () => {
    const { highlightOf, factsOf } = M.cardRules;
    const all = { faceoffWon: true, caughtFlick: true, braveRethink: true, climbed: true, reason: true };
    expect(highlightOf(all)).toBe('faceoffWon');
    expect(highlightOf({ ...all, faceoffWon: false })).toBe('caughtFlick');
    expect(highlightOf({ ...all, faceoffWon: false, caughtFlick: false })).toBe('braveRethink');
    expect(highlightOf({ climbed: true, reason: true })).toBe('climbed');
    expect(highlightOf({ reason: true })).toBe('reason');
    expect(factsOf({ faceoffs: [{ won: false }], stepFrom: 4, stepTo: 3, changedMind: true, caught: 1 })).toMatchObject({ faceoffWon: false, climbed: true, braveRethink: true, caughtFlick: true });
    expect(factsOf({ stepFrom: 4, stepTo: 3, ladderCounts: false }).climbed).toBe(false);
  });
  it('rarer designs for rarer moments, from config', async () => {
    const { rarityOf } = M.cardRules;
    expect(rarityOf({ reason: true })).toBe('common');
    expect(rarityOf({ faceoffWon: true })).toBe('bright');
    expect(rarityOf({ caughtFlick: true })).toBe('bright');
    expect(rarityOf({ faceoffWon: true, braveRethink: true })).toBe('rare');
    expect(M.CONFIG.cards.rarities.map(r => r.id)).toEqual(['common', 'bright', 'rare']);
    sessionEnds('c_maya', 'orion_rare', Date.now(), { faceoffs: [{ vsId: 'c_m2', won: true }], changedMind: true });
    await F.api.auth.mockAs('c_maya');
    expect((await F.api.cards.mine()).cards[0]).toMatchObject({ highlight: 'faceoffWon', rarity: 'rare' });
  });
});

describe('cards: privacy', () => {
  it('holds the child’s first name and avatar only, and nothing about other children or what anyone said', async () => {
    sessionEnds('c_maya', 'orion_priv', Date.now(), { faceoffs: [{ vsId: 'c_m2', won: true }] });
    await F.api.auth.mockAs('c_maya');
    const set = await F.api.cards.mine(), card = set.cards[0];
    expect(Object.keys(card).sort()).toEqual(['at', 'childId', 'colour', 'earned', 'firstName', 'highlight', 'id', 'n', 'question', 'rarity', 'season', 'sentToParent', 'sessionId', 'squadName', 'stand', 'world'].sort());
    expect(card.firstName).toBe('Maya');
    const json = JSON.stringify(set);
    for (const bad of ['Chen', 'c_m1', 'c_m2', 'Kavya', 'A line someone said', '"age"', 'lastName', 'nickname', 'photo']) expect(json).not.toContain(bad);
    /* the drawn card's HTML too */
    const html = F.sessionCard.html(card);
    expect(html).toContain('Maya'); expect(html).not.toContain('Chen'); expect(html).not.toContain('A line someone said');
  });
});

describe('cards: sharing', () => {
  it('is off by default', async () => {
    expect(M.CONFIG.cards.sharingDefault).toBe(false);
    await F.api.auth.mockAs('c_maya');
    expect((await F.api.cards.mine()).sharing).toBe(false);
    await F.api.auth.mockAs('parent');
    expect((await F.api.cards.forChild('c_leo')).sharing).toBe(false);
  });
  it('sendToParent puts the card in the parent’s copy', async () => {
    await F.api.auth.mockAs('c_maya');
    const [card] = (await F.api.cards.mine()).cards;
    const sent = await F.api.cards.sendToParent(card.id);
    expect(sent.sentToParent).toBeGreaterThan(0);
    const again = await F.api.cards.sendToParent(card.id);
    expect(again.sentToParent).toBe(sent.sentToParent);
    expect(await code(F.api.cards.sendToParent('card_c_leo_x'))).toBe('not_found');
    await F.api.auth.mockAs('parent');
    const copy = await F.api.cards.forChild('c_maya');
    expect(copy.cards.find(c => c.id === card.id).sentToParent).toBe(sent.sentToParent);
    expect(await code(F.api.cards.sendToParent(card.id))).toBe('forbidden');
  });
  it('only the child’s parent may switch sharing on', async () => {
    await F.api.auth.mockAs('c_maya');
    expect(await code(F.api.cards.setSharing('c_maya', true))).toBe('forbidden');
    await F.api.auth.mockAs('parent');
    expect(await F.api.cards.setSharing('c_maya', true)).toEqual({ childId: 'c_maya', sharing: true });
    expect(await code(F.api.cards.setSharing('c_maya', 'yes'))).toBe('invalid');
    await F.api.auth.mockAs('c_maya');
    expect((await F.api.cards.mine()).sharing).toBe(true);
    for (const who of ['facilitator', 'owner', 'safeguarding']) {
      await F.api.auth.mockAs(who);
      expect(await code(F.api.cards.forChild('c_maya'))).toBe('forbidden');
      expect(await code(F.api.cards.setSharing('c_maya', false))).toBe('forbidden');
      expect(await code(F.api.cards.mine())).toBe('forbidden');
    }
  });
  it('refuses another family’s parent', async () => {
    const db = M.db();
    db.users.u_other = { id: 'u_other', role: 'parent', firstName: 'Ola', lastName: 'Test', email: 'ola@test.example', familyId: db.children.c_m1.familyId, language: 'en' };
    M.save();
    await F.api.auth.mockAs('u_other');
    expect(await code(F.api.cards.forChild('c_maya'))).toBe('forbidden');
    expect(await code(F.api.cards.setSharing('c_maya', true))).toBe('forbidden');
    expect(await code(F.api.cards.forChild('c_nope'))).toBe('not_found');
    expect((await F.api.cards.forChild('c_m1')).childId).toBe('c_m1');
    expect(await code(F.api.cards.forChild('c_m1').then(() => F.api.auth.signOut()).then(() => F.api.cards.mine()))).toBe('signed_out');
  });
});

describe('cards: words', () => {
  const strs = f => { const out = new Set(), re = /\bL\(\s*'((?:[^'\\]|\\.)*)'/g; let m; const s = src(f); while ((m = re.exec(s))) out.add(m[1].replace(/\\'/g, "'")); return [...out]; };
  const dict = (lang, app) => { const d = {}; new Function('Flicky', src(`i18n/${lang}/${app}.js`))({ i18n: { add: (l, x) => Object.assign(d, x) } }); return d; };
  it('every card string has ar and fr in both apps that show cards', () => {
    const keys = [...strs('student/session-card.js'), ...M.CONFIG.cards.highlights.map(h => h.label), ...M.CONFIG.cards.rarities.map(r => r.label)];
    for (const lang of ['ar', 'fr']) {
      const common = dict(lang, 'common');
      for (const app of ['student', 'parent']) { const d = { ...common, ...dict(lang, app) }; expect(keys.filter(k => !(k in d)), `${lang}/${app}`).toEqual([]); }
    }
  });
  it('new screen strings are translated', () => {
    for (const [file, app, marker] of [['student/student.js', 'student', '/* ---------- my cards'], ['parent/parent.js', 'parent', '/* ---------- session cards']]) {
      const s = src(file), part = s.slice(s.indexOf(marker), s.indexOf('/* ----------', s.indexOf(marker) + 10));
      const keys = new Set(); const re = /\bL\(\s*'((?:[^'\\]|\\.)*)'/g; let m; while ((m = re.exec(part))) keys.add(m[1].replace(/\\'/g, "'"));
      for (const lang of ['ar', 'fr']) { const d = { ...dict(lang, 'common'), ...dict(lang, app) }; expect([...keys].filter(k => !(k in d)), `${lang}/${app}`).toEqual([]); }
    }
  });
});
