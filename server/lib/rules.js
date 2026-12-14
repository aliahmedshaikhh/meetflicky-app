/* Shared rules: names, allowed values, and what each viewer may see of a child or a family.
   Same behaviour as the prototype's mock (mock/adapter.js), now enforced on the server. */
import { E } from './errors.js';

export const publicName = n => String(n ?? '').trim().split(/\s+/)[0] || '';

/* Letters (any script), marks, apostrophes, spaces and hyphens; 1 to max characters. -> trimmed name or null. */
export const validName = (v, max = 40) => { const n = String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim(); return n && [...n].length <= max && /^[\p{L}\p{M}'’ -]+$/u.test(n) && /\p{L}/u.test(n) ? n : null; };

/* A child as the viewer may see them. Other families and other children get first name and avatar only. */
export const childView = (c, viewer, squad) => {
  if (!c) return null;
  const own = viewer && ((viewer.role === 'parent' && viewer.familyId === c.familyId) || (viewer.role === 'child' && viewer.childId === c.id));
  const staff = viewer && (viewer.role === 'admin' || (viewer.role === 'facilitator' && squad?.facilitatorId === viewer.userId));
  if (own || staff) { const out = structuredClone(c); if (!own) delete out.likes; return out; }
  return { id: c.id, firstName: publicName(c.firstName), colour: c.colour, icon: c.icon || null, world: c.world, kudos: c.kudos || 0 };
};

/* Flicky keeps no religion, ethnicity or health fields; any such key in old data is never returned. */
const NEVER = ['religion', 'ethnicity', 'health', 'code'];
export const familyView = f => { const out = structuredClone(f); for (const k of NEVER) delete out[k]; return out; };

/* A user record without server-only fields. */
export const userView = u => { if (!u) return null; const { totpSecret, ...out } = u; void totpSecret; return out; };

/* Checks a profile or child patch against config. who: 'adult' | 'child' | 'childName'. -> ApiError or null. */
export const checkPatch = (C, languages, patch, who, child) => {
  const bad = f => E('invalid', `Not allowed: ${f}`, { field: f });
  for (const [k, v] of Object.entries(patch || {})) {
    if ((k === 'firstName' || k === 'lastName') && !(k === 'lastName' && v === '') && !validName(v, who === 'adult' ? C.limits.nameMax : C.limits.childNameMax)) return bad(k);
    if (k === 'colour' && !(C.colours || []).includes(v)) return bad(k);
    if (k === 'icon' && !(C.icons || []).includes(v)) return bad(k);
    if (k === 'world' && !(C.worlds || []).includes(v)) return bad(k);
    if (k === 'costume' && !Object.prototype.hasOwnProperty.call(C.costumes || {}, v)) return bad(k);
    if (k === 'costume' && child && (C.costumes[v] || 0) > (child.xp || 0)) return bad(k);
    if (k === 'look' && !(C.looks || []).includes(v)) return bad(k);
    if (k === 'language' && !languages.includes(v)) return bad(k);
    if (k === 'sound' && typeof v !== 'boolean') return bad(k);
    if (k === 'tz' && (typeof v !== 'string' || !isZone(v))) return bad(k);
  }
  return null;
};
const isZone = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };

/* Config as pages may see it: answer keys stay on the server. */
export const publicConfig = full => {
  const out = structuredClone(full);
  const strip = (node, keys) => { if (Array.isArray(node)) node.forEach(n => strip(n, keys)); else if (node && typeof node === 'object') for (const k of Object.keys(node)) { if (keys.includes(k)) delete node[k]; else strip(node[k], keys); } };
  strip(out.flick?.catchFlick?.bank, ['flaw']); strip(out.spotFake?.bank, ['real', 'tell']);
  strip(out.reasoningCheck?.items, ['a']); strip(out.puzzles, ['answer']); strip(out.detectiveCases?.bank, ['trust', 'points', 'why', 'answer', 'best', 'explain']);
  return out;
};

export const merge = (a, b) => { const o = structuredClone(a); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? merge(o[k], v) : v; return o; };
