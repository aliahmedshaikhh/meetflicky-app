/* Mock backend for the Ladder (ladder/). the Ladder plays a live session room (Flicky.api.live, mock/live.js).
   This file adds what only the Ladder needs:
     live.practice()   a solo practice room for the signed-in child, played with bots (the Ladder doesn't count)
     a live hook       that adds the child's Face-offs, best reason and example to their session result, and puts the
                       Ladder back after a practice room.
   Load after mock/live.js and mock/student.js. The real API is in docs/api/ladder.md. */
(() => {
'use strict';
const F = window.Flicky;
const M = F.mock;
const E = (code, msg, extra) => new F.ApiError(code, msg, extra);
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
/* How long a practice room runs, in minutes. The real backend decides this. */
const PRACTICE_MINUTES = 6;

M.extend('live', {
  /* A practice room for the signed-in child: their own squad's Ladder, absent squad-mates played by bots, starting now.
     Resolves to { sessionId, practice: true, minutes }. The Ladder, attendance and badges don't count.
     The prototype uses the squad's demo session for this, so it replaces any demo session of that squad. */
  practice: () => {
    const s = M.need('child'), db = M.reload(), c = db.children[s.childId];
    if (!c) throw E('not_found');
    if (!c.squadId || !db.squads[c.squadId]) throw E('invalid', 'You need a squad first', { field: 'squad' });
    const tid = c.squadId;
    const snap = { ladder: clone(db.ladder?.[tid] || {}), ladderAt: db.ladderAt?.[tid] ?? null, facProgress: Object.fromEntries(Object.entries(db.facProgress || {}).filter(([id]) => db.children[id]?.squadId === tid).map(([id, v]) => [id, clone(v)])) };
    const sessionId = M.demoSession(tid, { inMinutes: 0, minutes: PRACTICE_MINUTES });
    const db2 = M.reload(); db2.livePractice = db2.livePractice || {}; db2.livePractice[sessionId] = { childId: c.id, startsAt: db2.liveDemo?.[tid]?.startsAt, ...snap }; M.save();
    return M.wait({ sessionId, practice: true, minutes: PRACTICE_MINUTES });
  },
});

/* Each result's best reason, example and Face-offs, and putting the Ladder back after a practice room, are written by finish() in mock/live.js. */
})();
