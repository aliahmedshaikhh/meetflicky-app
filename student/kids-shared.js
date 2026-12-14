/* Shared by the children's screens (student/, onboarding/ child part, ladder/): worlds, the age-band label,
   the family's time zone, and modal dialogs (focus trap, focus return, everything behind made inert).
   Load after js/flicky/i18n.js and before the app script. Exposes window.Flicky.kids. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};

/* Worlds are themes (how the app looks), not data. `top` is the question-card header in the app, `first` the one
   shown in the child's first visit (onboarding). Names and lines are translated with Flicky.L where they are shown. */
const WORLDS = {
  creatures: { em: '🐸', n: 'Creatures', bg: '#e6f7ff', fg: '#22304a', head: '#b8f15a', headfg: '#22304a', font: '"Fredoka",sans-serif', fw: 700, up: 'none', radius: '28px', border: '4px solid #22304a', shadow: '0 10px 0 #22304a', ansBg: '#fff', top: 'Pip is hungry for a good reason', first: 'Pip is hungry for a good reason' },
  detective: { em: '🔍', n: 'Detective', bg: '#f3e6c4', fg: '#1d1a16', head: '#1d1a16', headfg: '#f3e6c4', font: '"Alfa Slab One",serif', fw: 400, up: 'none', radius: '12px', border: '3px solid #1d1a16', shadow: '8px 8px 0 #c69a6a', ansBg: '#fffaf0', top: 'Case file · The thinking mystery', first: 'Case 001 · Your first mystery' },
  club: { em: '⚽', n: 'Club', bg: '#0e1630', fg: '#fff7e0', head: '#ffb000', headfg: '#0e1630', font: '"Big Shoulders Display",sans-serif', fw: 900, up: 'uppercase', radius: '14px', border: '2px solid #ffb000', shadow: '0 10px 0 #070b1a', ansBg: '#1b2650', top: 'Match day · You vs the question', first: 'Kick-off · your first match' },
  show: { em: '🎤', n: 'Game show', bg: '#1d0f14', fg: '#fff', head: '#c8102e', headfg: '#ffd23f', font: '"Bungee",sans-serif', fw: 400, up: 'none', radius: '22px', border: '4px solid #3a1a22', shadow: '0 0 34px rgba(200,16,46,.45)', ansBg: '#2b1a20', top: 'Next round · Think fast', first: 'Round 1 · for 100 points' },
  trial: { em: '⚖️', n: 'Trial', bg: '#f5ecd9', fg: '#1e2a44', head: '#5a3a22', headfg: '#f5ecd9', font: '"Bowlby One SC",sans-serif', fw: 400, up: 'none', radius: '16px', border: '3px solid #5a3a22', shadow: '0 10px 0 #3b2414', ansBg: '#fff', top: 'Court is in session', first: 'Court is in session' },
};
/* Room looks (the live room's "Room look" picker, ladder/): every world above plus three that are only room looks.
   Each look also has `lad`, the colours the Ladder's text sits on, picked so every label passes WCAG AA:
   tone ('light'|'dark': the page header's text), lab/labfg (name label), rn/rnfg (step number badge).
   The Ladder's art for each look is drawn in ladder/ladder.css and ladder/ladder.js. */
const LAD = {
  creatures: { tone: 'light', lab: '#22304a', labfg: '#ffffff', rn: '#ffffff', rnfg: '#22304a' },
  detective: { tone: 'light', lab: '#1d1a16', labfg: '#fffaf0', rn: '#b3261e', rnfg: '#ffffff' },
  club: { tone: 'dark', lab: '#070b1a', labfg: '#ffb000', rn: '#070b1a', rnfg: '#ffb000' },
  show: { tone: 'dark', lab: '#2b1a20', labfg: '#ffd23f', rn: '#ffd23f', rnfg: '#1d0f14' },
  trial: { tone: 'light', lab: '#5a3a22', labfg: '#f5ecd9', rn: '#1e2a44', rnfg: '#f5ecd9' },
};
Object.entries(LAD).forEach(([id, lad]) => { WORLDS[id].lad = lad; });
const ROOM_ONLY = {
  space: { em: '🚀', n: 'Space station', bg: '#0b1026', fg: '#eef2ff', head: '#5b3fd9', headfg: '#ffffff', font: '"Bricolage Grotesque",sans-serif', fw: 800, up: 'none', radius: '18px', border: '3px solid #5ee6ff', shadow: '0 0 28px rgba(94,230,255,.35)', ansBg: '#161c3d', top: 'Mission control · Think it through', first: 'Mission control · Think it through',
    lad: { tone: 'dark', lab: '#1a2147', labfg: '#eef2ff', rn: '#5ee6ff', rnfg: '#0b1026' } },
  ocean: { em: '🌊', n: 'Ocean', bg: '#0b3a5c', fg: '#f0fbff', head: '#ffb38a', headfg: '#0b3a5c', font: '"Bricolage Grotesque",sans-serif', fw: 800, up: 'none', radius: '24px', border: '3px solid #072a43', shadow: '0 10px 0 #072a43', ansBg: '#0f4a73', top: 'Deep dive · Look closer', first: 'Deep dive · Look closer',
    lad: { tone: 'dark', lab: '#072a43', labfg: '#f0fbff', rn: '#ffb38a', rnfg: '#072a43' } },
  jungle: { em: '🌿', n: 'Jungle', bg: '#0f2e1f', fg: '#f2ffe9', head: '#b8f15a', headfg: '#0f2e1f', font: '"Bricolage Grotesque",sans-serif', fw: 800, up: 'none', radius: '22px', border: '3px solid #0a2016', shadow: '0 10px 0 #0a2016', ansBg: '#173d2a', top: 'Into the jungle · Find the reason', first: 'Into the jungle · Find the reason',
    lad: { tone: 'dark', lab: '#0a2016', labfg: '#f2ffe9', rn: '#f6c445', rnfg: '#0a2016' } },
};
/* The Classroom: the live room's first default look (Hassan, 12 Dec 2026; the Clubhouse took over the same day). A real classroom: chalkboard, desks, wood floor. */
const CLASSROOM = {
  classroom: { em: '🏫', n: 'Classroom', bg: '#f6ecd8', fg: '#1d2a3a', head: '#2f5d4a', headfg: '#fffaf0', font: '"Fredoka",sans-serif', fw: 700, up: 'none', radius: '22px', border: '3px solid #1d2a3a', shadow: '0 8px 0 #1d2a3a', ansBg: '#fffaf0', top: 'Class is in · Think it through', first: 'Class is in · Think it through',
    lad: { tone: 'light', lab: '#1d2a3a', labfg: '#ffffff', rn: '#2f5d4a', rnfg: '#ffffff' } },
};
/* The three hangout rooms (Hassan, 12 Dec 2026): the Clubhouse is the live room's default look, a moody teal loft
   with warm string lights, a bookcase and bean bags; the Treehouse (planks up a big tree) and Bean bags (a sunny
   playroom) are the other two a child picks from before going in. In these rooms each child is a tile: their colour
   with the shape they chose (config.icons), no faces. */
const HANGOUTS = {
  clubhouse: { em: '🛋️', n: 'Clubhouse', bg: '#e3eeee', fg: '#172140', head: '#172140', headfg: '#ffffff', font: '"Fredoka",sans-serif', fw: 700, up: 'none', radius: '22px', border: '3px solid #172140', shadow: '0 6px 0 #172140', ansBg: '#ffffff', top: 'Clubhouse · Think it through', first: 'Clubhouse · Think it through',
    lad: { tone: 'light', lab: '#1c2128', labfg: '#ffffff', rn: '#ffc93c', rnfg: '#172140' } },
  treehouse: { em: '🌳', n: 'Treehouse', bg: '#e8f3e1', fg: '#172140', head: '#172140', headfg: '#ffffff', font: '"Fredoka",sans-serif', fw: 700, up: 'none', radius: '22px', border: '3px solid #172140', shadow: '0 6px 0 #172140', ansBg: '#ffffff', top: 'Treehouse · Think it through', first: 'Treehouse · Think it through',
    lad: { tone: 'light', lab: '#1c2128', labfg: '#ffffff', rn: '#ffc93c', rnfg: '#172140' } },
  beanbags: { em: '🟠', n: 'Bean bags', bg: '#fbe9df', fg: '#172140', head: '#172140', headfg: '#ffffff', font: '"Fredoka",sans-serif', fw: 700, up: 'none', radius: '22px', border: '3px solid #172140', shadow: '0 6px 0 #172140', ansBg: '#ffffff', top: 'Bean bags · Think it through', first: 'Bean bags · Think it through',
    lad: { tone: 'light', lab: '#1c2128', labfg: '#ffffff', rn: '#ffc93c', rnfg: '#172140' } },
};
const LOOKS = { ...HANGOUTS, ...CLASSROOM, ...WORLDS, ...ROOM_ONLY };
const ROOM_DEFAULT = 'clubhouse';
const TILE_LOOKS = Object.keys(HANGOUTS);

/* A child's tile: a rounded square in their colour (deepened so the white shape stands out) with the white shape
   they picked. icon: one of config.icons; a child who hasn't picked gets one from their id, always the same. */
const ICONS_DEFAULT = ['star', 'circle', 'tri', 'diamond', 'hex', 'bolt', 'ring', 'square', 'plus', 'wave'];
const icons = () => F.config?.icons || ICONS_DEFAULT;
const iconOf = (id, icon) => { const all = icons(); if (all.includes(icon)) return icon; let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) % 9973; return all[h % all.length]; };
const shade = (hex, f) => { const n = parseInt(String(hex || '#888888').slice(1, 7), 16) || 0; return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))))).map(v => v.toString(16).padStart(2, '0')).join(''); };
const GLYPH = {
  circle: 'M50 28a22 22 0 1 1 0 44a22 22 0 1 1 0-44Z',
  ring: 'M50 26a24 24 0 1 1 0 48a24 24 0 1 1 0-48Zm0 11a13 13 0 1 0 0 26a13 13 0 1 0 0-26Z',
  tri: 'M50 25L76 70H24Z',
  square: 'M33 31h34a3 3 0 0 1 3 3v32a3 3 0 0 1-3 3H33a3 3 0 0 1-3-3V34a3 3 0 0 1 3-3Z',
  diamond: 'M50 24L73 50L50 76L27 50Z',
  star: 'M50 22L57.4 39.8L76.6 41.3L62 53.8L66.5 72.5L50 62.4L33.5 72.5L38 53.8L23.4 41.3L42.6 39.8Z',
  hex: 'M50 25L71.7 37.5V62.5L50 75L28.3 62.5V37.5Z',
  plus: 'M44 24h12a2 2 0 0 1 2 2v16h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H58v16a2 2 0 0 1-2 2H44a2 2 0 0 1-2-2V58H26a2 2 0 0 1-2-2V44a2 2 0 0 1 2-2h16V26a2 2 0 0 1 2-2Z',
  bolt: 'M54 22L30 54H47L44 78L70 44H53Z',
};
const tile = (colour, icon, { id = '' } = {}) => {
  const k = iconOf(id, icon), top = shade(colour, -.12), bot = shade(colour, -.42), g = `tg${(top + bot + k).replace(/#/g, '')}`;
  const mark = k === 'wave' ? '<path d="M25 52q12.5-20 25 0t25 0" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/>' : `<path d="${GLYPH[k] || GLYPH.circle}" fill="#fff" fill-rule="evenodd"/>`;
  return `<svg class="tile" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect x="4" y="4" width="92" height="92" rx="26" fill="url(#${g})"/><rect x="4" y="4" width="92" height="92" rx="26" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3"/>${mark}</svg>`;
};
const world = id => LOOKS[id] || WORLDS.creatures;
/* Puts a world's look on the page as --w-* custom properties. Arabic uses the shared Arabic font. */
const setWorld = id => {
  const w = world(id), r = document.documentElement;
  r.dataset.world = LOOKS[id] ? id : 'creatures';
  const font = F.i18n?.lang === 'ar' ? "'Baloo Bhaijaan 2',sans-serif" : w.font;
  Object.entries({ bg: w.bg, fg: w.fg, head: w.head, headfg: w.headfg, font, fw: w.fw, up: w.up, radius: w.radius, border: w.border, shadow: w.shadow, 'ans-bg': w.ansBg })
    .forEach(([k, v]) => r.style.setProperty('--w-' + k, v));
};

/* The live room's "Room look": a display preference, remembered per child on this device only
   (localStorage 'flicky-room-look-<childId>'). Until a child picks one, the room is the Clubhouse. */
const LOOK_KEY = childId => `flicky-room-look-${childId}`;
const roomLook = {
  key: LOOK_KEY,
  get(childId) { let v = null; try { v = localStorage.getItem(LOOK_KEY(childId)); } catch (e) { /* storage off */ } return LOOKS[v] ? v : ROOM_DEFAULT; },
  set(childId, id) { if (!LOOKS[id]) return false; try { localStorage.setItem(LOOK_KEY(childId), id); return true; } catch (e) { return false; } },
};

/* "For ages 14–16" from config.ageBands (never hard-coded). Several bands join with the list format. */
const bandText = (bands, cfg = F.config) => {
  const all = cfg?.ageBands || [], L = F.L || (s => s), fmt = F.i18n?.fmt;
  const ids = (Array.isArray(bands) ? bands : [bands]).filter(Boolean);
  const ranges = ids.map(id => { const b = all.find(x => x.id === id); return b ? L('{from}–{to}', { from: fmt ? fmt.number(b.min) : b.min, to: fmt ? fmt.number(b.max) : b.max }) : String(id); });
  return ranges.length ? L('For ages {ages}', { ages: fmt ? fmt.list(ranges) : ranges.join(', ') }) : '';
};

/* The family's time zone for a child: the profile's own zone, else one the API sent with family data. */
const familyTz = (...sources) => { for (const s of sources) { const tz = typeof s === 'string' ? s : s?.tz; if (tz) return tz; } return undefined; };

/* ---------- modal dialogs ----------
   open(box): remembers the focused element, makes everything else on the page inert (except live regions such as
   toasts), and keeps Tab inside the box. close(box): makes the box inert again and puts focus back. Dialogs stack:
   a sheet opened over a faceoff traps focus in the sheet, and closing it goes back to the faceoff. */
const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
const stack = [];
const madeInert = new Set();
/* The attribute (not only the property) so it also works where `inert` is not reflected. */
const setInert = (el, on) => el.toggleAttribute('inert', !!on);
const isLive = el => el.matches('script,style,[role="status"],[role="alert"],[aria-live]');
function applyInert() {
  const top = stack.at(-1)?.box;
  for (const el of document.body.children) {
    if (isLive(el)) continue;
    const want = !!top && el !== top && !el.contains(top);
    if (want && !el.hasAttribute('inert')) { setInert(el, true); madeInert.add(el); }
    else if (!want && madeInert.has(el)) { setInert(el, false); madeInert.delete(el); }
  }
  if (top) setInert(top, false);
}
const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const focusables = box => [...box.querySelectorAll(FOCUSABLE)].filter(el => visible(el) && !el.closest('[inert]'));
function open(box, { focus } = {}) {
  if (!box) return;
  const was = stack.findIndex(x => x.box === box);
  if (was >= 0) { stack.push(...stack.splice(was, 1)); }
  else stack.push({ box, back: document.activeElement && document.activeElement !== document.body ? document.activeElement : null });
  setInert(box, false);
  applyInert();
  if (focus !== false) requestAnimationFrame(() => {
    if (stack.at(-1)?.box !== box) return;
    const want = typeof focus === 'string' ? box.querySelector(focus) : focus instanceof Element ? focus : null;
    if (box.contains(document.activeElement) && !want) return;
    (want || box.querySelector('[autofocus]') || focusables(box)[0] || box).focus?.({ preventScroll: true });
  });
}
function close(box, { restore = true, keepInert = true } = {}) {
  const i = stack.findIndex(x => x.box === box); if (i < 0) { if (box && keepInert) setInert(box, true); return; }
  const [{ back }] = stack.splice(i, 1);
  if (keepInert) setInert(box, true);
  applyInert();
  if (!restore) return;
  const top = stack.at(-1)?.box;
  const target = back && back.isConnected && !back.closest('[inert]') && visible(back) ? back : top ? (focusables(top)[0] || top) : null;
  target?.focus?.({ preventScroll: true });
}
const isOpen = box => stack.some(x => x.box === box);
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab' || !stack.length) return;
  const box = stack.at(-1).box, f = focusables(box);
  if (!f.length) { e.preventDefault(); box.focus?.(); return; }
  const first = f[0], last = f.at(-1), a = document.activeElement;
  if (!box.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
}, true);

F.kids = { WORLDS, LOOKS, ROOM_DEFAULT, HANGOUTS, TILE_LOOKS, roomLook, tile, iconOf, icons, shade, world, setWorld, bandText, familyTz, modal: { open, close, isOpen, focusables } };
})();
