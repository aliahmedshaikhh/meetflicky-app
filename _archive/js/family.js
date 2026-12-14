/* Flicky prototype: the family made in onboarding, shared by onboarding, the parent portal and the student portal.
   In the real app this comes from the account on the server. Here it lives in localStorage under 'jb-onb'.
   Everything here is made up. */
(() => {
'use strict';
const KEY = 'jb-onb';

/* Made-up tribes, offered in the parent's own time. */
const TRIBES = {
  young: [
    { id: 'orion', name: 'Orion', c: '#ff7a59', days: [1, 3], time: '16:00', taken: 3, fac: 'Grace', mates: [['Kavya', '#8edb4f'], ['Aiko', '#c79bff'], ['Hugo', '#7fb2ff']] },
    { id: 'kestra', name: 'Kestra', c: '#22b36b', days: [2, 4], time: '17:00', taken: 4, fac: 'Tomás', mates: [['Ines', '#ffc93c'], ['Sami', '#ff9f6b'], ['Lou', '#9be6c0'], ['Noor', '#c79bff']] },
    { id: 'pip', name: 'Pip', c: '#3d7bff', days: [3, 6], time: '10:00', taken: 2, fac: null, mates: [['Mila', '#ff8fb1'], ['Theo', '#8edb4f']] },
  ],
  older: [
    { id: 'vega', name: 'Vega', c: '#3d7bff', days: [2, 4], time: '17:00', taken: 4, fac: null, mates: [['Ravi', '#7fb2ff'], ['Elena', '#ff8fb1'], ['Jonah', '#ffc93c'], ['Yuki', '#9be6c0']] },
    { id: 'lumen', name: 'Lumen', c: '#9b6dff', days: [1, 4], time: '18:30', taken: 3, fac: 'Amara', mates: [['Leila', '#ff9f6b'], ['Sam', '#8edb4f'], ['Kai', '#c79bff']] },
    { id: 'atlas', name: 'Atlas', c: '#ff7a59', days: [3, 6], time: '11:00', taken: 5, fac: 'Ben', mates: [['Zara', '#ffc93c'], ['Omar', '#7fb2ff'], ['Ana', '#ff8fb1'], ['Finn', '#9be6c0'], ['Ivy', '#c79bff']] },
  ],
};
const COLORS = ['#ff8fb1', '#ffc93c', '#8edb4f', '#7fb2ff', '#c79bff', '#ff9f6b'];
const PLANS = { arena: { n: 'AI Arena', p: 9 }, facil: { n: 'With a facilitator', p: 20 } };
const bandOf = age => +age <= 11 ? 'young' : 'older';
const tribeById = id => [...TRIBES.young, ...TRIBES.older].find(t => t.id === id) || null;

/* The next session dates for a tribe, from now. */
const nextDates = (t, n = 3, from = new Date()) => {
  const out = []; if (!t) return out;
  const [h, m] = t.time.split(':').map(Number);
  for (let i = 0; out.length < n && i < 60; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, h, m);
    if (t.days.includes(d.getDay()) && d > from) out.push(d);
  }
  return out;
};

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
const write = s => localStorage.setItem(KEY, JSON.stringify(s));

/* A family counts once the parent finished sign-up: named children, consent given and a family code made. */
const family = () => {
  const s = read();
  if (!s || !s.consent || !s.code || !Array.isArray(s.kids)) return null;
  const kids = s.kids.filter(k => k && String(k.name || '').trim() && +k.age).map((k, i) => {
    const t = tribeById(s.slots?.[i]), d = s.kidDone?.[i] || {};
    return { i, name: k.name.trim(), age: +k.age, likes: k.likes || [], tribe: t, color: d.color || COLORS[i % 6], world: d.world || 'creatures', xp: d.xp || 0, welcomed: !!(d.promised && d.promised.length === 4) };
  });
  if (!kids.length) return null;
  const tom = new Date(); tom.setDate(tom.getDate() + 1);
  return { parent: String(s.parent || '').trim(), email: s.email || '', tz: s.tz, locale: s.locale, language: s.language, plan: s.plan || 'facil', code: s.code, kids, current: Math.min(+s.kid || 0, kids.length - 1), signedIn: !!s.kidIn, trialEnds: tom };
};

/* Save what a child changes in their own portal (colour, world, XP) back to the family. */
const saveKid = (i, patch) => { const s = read(); if (!s) return; s.kidDone = s.kidDone || {}; s.kidDone[i] = { ...(s.kidDone[i] || {}), ...patch }; write(s); };
const pickKid = i => { const s = read(); if (!s) return; s.kid = i; write(s); };

window.JB = { KEY, TRIBES, COLORS, PLANS, bandOf, tribeById, nextDates, family, saveKid, pickKid };
})();
