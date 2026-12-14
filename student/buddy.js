/* Flicky buddies: the drawn characters that stand for children in the live room (the Ladder scene, the chat, the
   Face-off and the results). A buddy is a round character in the child's own colour with eyes, cheeks and a mouth,
   wearing the hat of the room look it is drawn in. No human faces and no photos: every child is a buddy.
     F.kids.buddy(colour, worldId, mood)  ->  an inline SVG string (aria-hidden; the caller labels it)
       colour   the child's colour, a hex like '#ff8fb1' (anything else falls back to a soft grey)
       worldId  a room look id (Flicky.kids.LOOKS): classroom, creatures, detective, club, show, trial, space, ocean, jungle
       mood     'idle' (a smile) or 'talk' (an open mouth)
   Load after student/kids-shared.js (it adds to Flicky.kids). Drawn from scratch for Flicky. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const INK = '#1d1a16';
const safeColour = c => (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(c || '')) ? c : '#c9c2b4');

/* One hat per room look, drawn on a 100 × 100 box (the head's top is at y 26). `over` hats are drawn on top of the face
   (a helmet visor, a diving mask); the others sit on the head. */
const HATS = {
  /* Classroom: a folded paper hat made from a page of lined paper */
  classroom: { top: `<path d="M26 37L50 6l24 31z" fill="#fffaf0" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M36 26h28M42 18h16" stroke="#8fb6e6" stroke-width="2.5"/>
    <path d="M22 35h56v8H22z" fill="#e8574f" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>` },
  /* Creatures: a leaf sprout */
  creatures: { top: `<path d="M50 28q-2-9 1-17" fill="none" stroke="#3d7f27" stroke-width="4" stroke-linecap="round"/>
    <path d="M51 14q10-11 22-4q-9 11-22 4z" fill="#7cc95a" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M50 18q-11-12-22-6q9 11 22 6z" fill="#a6e682" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` },
  /* Detective: a tweed cap with a short peak */
  detective: { top: `<path d="M23 38q4-20 27-20t27 20z" fill="#8a6a45" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M31 30h38M29 34h42" stroke="#6b4f31" stroke-width="2" stroke-dasharray="3 3"/>
    <path d="M62 38q16-2 22 4q-10 3-22 1z" fill="#6b4f31" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
    <circle cx="50" cy="18" r="3.5" fill="#6b4f31" stroke="${INK}" stroke-width="2.5"/>` },
  /* Club: a sports cap */
  club: { top: `<path d="M24 40q1-22 26-22t26 22z" fill="#ffb000" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M50 18v22" stroke="#d98a00" stroke-width="3"/>
    <path d="M56 40h30q0 6-9 7H56z" fill="#0e1630" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
    <circle cx="50" cy="18" r="3.5" fill="#0e1630" stroke="${INK}" stroke-width="2"/>` },
  /* Game show: a top hat with a star */
  show: { top: `<path d="M35 31V8h30v23z" fill="#3a1a5c" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M35 23h30v6H35z" fill="#c8102e" stroke="${INK}" stroke-width="2.5"/>
    <ellipse cx="50" cy="33" rx="27" ry="5" fill="#3a1a5c" stroke="${INK}" stroke-width="4"/>
    <path d="M50 10.5l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5-3.7-3.4 5-.6z" fill="#ffd23f" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` },
  /* Trial: a friendly judge's curly wig */
  trial: { top: `${[[22, 44], [27, 33], [37, 25], [50, 22], [63, 25], [73, 33], [78, 44]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8.5" fill="#fffaf0" stroke="${INK}" stroke-width="3"/>`).join('')}
    ${[[19, 56], [81, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#fffaf0" stroke="${INK}" stroke-width="3"/>`).join('')}
    <path d="M30 30q20-8 40 0" fill="none" stroke="#e5dccb" stroke-width="3" stroke-linecap="round"/>` },
  /* Space station: a helmet with a glass visor (drawn over the face) */
  space: { over: `<circle cx="50" cy="58" r="39" fill="rgba(190,235,255,.22)" stroke="#dfeeff" stroke-width="4"/>
    <circle cx="50" cy="58" r="39" fill="none" stroke="${INK}" stroke-width="2"/>
    <path d="M27 40q8-14 23-17" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>
    <path d="M50 19V9" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="50" cy="7" r="4.5" fill="#5ee6ff" stroke="${INK}" stroke-width="2.5"/>` },
  /* Ocean: a diving mask and snorkel (drawn over the eyes) */
  ocean: { over: `<path d="M19 55h8M73 55h8" stroke="#0f4a73" stroke-width="5" stroke-linecap="round"/>
    <rect x="27" y="45" width="46" height="21" rx="9" fill="rgba(160,230,255,.38)" stroke="#ff7a59" stroke-width="4"/>
    <path d="M50 45v21" stroke="#ff7a59" stroke-width="3"/>
    <path d="M82 62V30q0-7 7-7" fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>
    <path d="M82 62V30q0-7 7-7" fill="none" stroke="#ffd23f" stroke-width="4.5" stroke-linecap="round"/>` },
  /* Jungle: an explorer's hat */
  jungle: { top: `<ellipse cx="50" cy="37" rx="34" ry="6" fill="#c9a462" stroke="${INK}" stroke-width="3.5"/>
    <path d="M28 36q1-21 22-21t22 21z" fill="#e2c387" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M29 31h42" stroke="#6b4a2b" stroke-width="4"/>
    <path d="M62 29q6-6 10-3" fill="none" stroke="#3d7f27" stroke-width="3" stroke-linecap="round"/>` },
};

function buddy(colour, worldId, mood) {
  const c = safeColour(colour), hat = HATS[worldId] || HATS.creatures, talk = mood === 'talk';
  const mouth = talk
    ? `<ellipse cx="50" cy="70" rx="6.5" ry="5.5" fill="${INK}"/><ellipse cx="50" cy="72.5" rx="3.5" ry="2" fill="#ff8fa3"/>`
    : `<path d="M42 67q8 8 16 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`;
  return `<svg class="buddy ${talk ? 'talk' : 'idle'}" viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false">
  <ellipse cx="50" cy="94" rx="29" ry="5" fill="rgba(0,0,0,.2)"/>
  <path d="M18 62q0-36 32-36t32 36q0 28-32 28T18 62z" fill="${c}" stroke="${INK}" stroke-width="4"/>
  <ellipse cx="36" cy="42" rx="7" ry="4" fill="#fff" opacity=".35" transform="rotate(-25 36 42)"/>
  ${hat.top || ''}
  <ellipse cx="38" cy="56" rx="6" ry="7.5" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="39" cy="57" r="3.2" fill="${INK}"/>
  <ellipse cx="62" cy="56" rx="6" ry="7.5" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="63" cy="57" r="3.2" fill="${INK}"/>
  <circle cx="28" cy="68" r="4.2" fill="#ff8fb1" opacity=".65"/><circle cx="72" cy="68" r="4.2" fill="#ff8fb1" opacity=".65"/>
  ${mouth}
  ${hat.over || ''}
</svg>`;
}

F.kids = F.kids || {};
F.kids.buddy = buddy;
F.kids.buddyHats = Object.keys(HATS);
})();
