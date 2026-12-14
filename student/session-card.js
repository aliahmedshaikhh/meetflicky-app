/* Collectible session cards: how one card looks, as HTML and as a PNG drawn on a canvas, and saving or sharing it.
   Shared by the student app (My cards, the session recap) and the parent app (the parent's copy). Load after
   js/flicky/i18n.js and student/kids-shared.js (the card wears the child's own world: F.kids.WORLDS). Exposes
   window.Flicky.sessionCard. No libraries: the image is drawn here, with the fonts the page has already loaded.

   A card (F.api.cards, docs/api/cards.md) holds one child's own facts only: the session question, their first name and
   avatar colour, Sparks, stand, one highlight, their squad's name, the date and the Season week. Nothing anyone said
   and no other child, so the image never holds them either. */
(() => {
'use strict';
const F = window.Flicky = window.Flicky || {};
const L = (s, v) => F.L(s, v), esc = s => F.esc(s), fmt = () => F.i18n.fmt;
const N = n => fmt().number(n);

const cc = () => F.config?.cards || {};
const worldOf = c => F.kids?.world ? F.kids.world(c.world) : { bg: '#e6f7ff', fg: '#22304a', head: '#b8f15a', headfg: '#22304a', font: '"Nunito",sans-serif', fw: 700, radius: '22px' };
const fontOf = w => (F.i18n?.lang === 'ar' ? "'Baloo Bhaijaan 2',sans-serif" : w.font);
const initial = s => Array.from(String(s || '?'))[0].toUpperCase();

/* ---------- words ---------- */
/* "+4" kept left-to-right inside Arabic (an isolate around the signed number), on the page and on the canvas. */
const ltrPlus = t => String(t).replace(/\+\s*([\d.,٠-٩]+)/, '\u2066+$1\u2069');
const sparksText = n => ltrPlus(n === 1 ? L('+1 ⚡ Spark') : L('+{n} ⚡ Sparks', { n: N(n) }));
const STANDS = () => ({ yes: L('Yes'), no: L('No'), depends: L('It depends') });
const standText = s => (s && STANDS()[s]) || '';
const highlight = c => { const h = (cc().highlights || []).find(x => x.id === c.highlight); return h ? { em: h.em || '', text: L(h.label) } : { em: '💬', text: L('Gave a reason') }; };
const rarity = c => { const r = (cc().rarities || []).find(x => x.id === c.rarity); return r ? L(r.label) : ''; };
const common = c => c.rarity === (cc().rarities?.[0]?.id || 'common');
const numberText = c => c.season ? L('Card {n} of Season {s}', { n: N(c.n), s: N(c.season.no) }) : L('Card {n}', { n: N(c.n) });
const dateText = c => { try { return fmt().date(c.at, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };
const whenText = c => c.season ? L('{date} · Week {n}', { date: dateText(c), n: N(c.season.week) }) : dateText(c);
const squadText = c => c.squadName ? L('{name} squad', { name: c.squadName }) : '';
const questionText = c => c.question ? L(c.question) : '';
const fileName = c => L('flicky-card-{n}.png', { n: c.n });
const label = c => L('Card {n}: {question}', { n: N(c.n), question: questionText(c) || highlight(c).text });

/* ---------- HTML ---------- */
/* The world's look as custom properties on the card itself, so a parent's page can show each child's own world. */
const vars = c => { const w = worldOf(c); return `--w-bg:${w.bg};--w-fg:${w.fg};--w-head:${w.head};--w-headfg:${w.headfg};--w-font:${fontOf(w)};--w-fw:${w.fw};--w-radius:${w.radius};--c:${c.colour || '#ffc93c'}`; };
/* opts.small: the grid tile (question clipped); opts.tag: the outer element (default article); opts.cls: more classes. */
function html(c, { small = false, tag = 'article', attrs = '', cls = '' } = {}) {
  const h = highlight(c), r = common(c) ? '' : rarity(c), stand = standText(c.stand);
  return `<${tag} class="scard r-${esc(c.rarity)} ${small ? 'sc-small' : ''} ${esc(cls)}" style="${esc(vars(c))}" data-world="${esc(c.world)}" aria-label="${esc(label(c))}" ${attrs}>
    <div class="sc-in">
      <div class="sc-top"><span class="sc-brand">flicky</span><span class="sc-no">${esc(small ? L('Card {n}', { n: N(c.n) }) : numberText(c))}</span></div>
      <div class="sc-who"><span class="sc-av" aria-hidden="true">${esc(initial(c.firstName))}</span><span class="sc-name"><b>${esc(c.firstName)}</b>${squadText(c) ? `<small>${esc(squadText(c))}</small>` : ''}</span>${r ? `<span class="sc-rar">${esc(r)}</span>` : ''}</div>
      ${c.question ? `<p class="sc-q"><bdi>${esc(questionText(c))}</bdi></p>` : ''}
      <p class="sc-hl"><span aria-hidden="true">${esc(h.em)}</span>${esc(h.text)}</p>
      <div class="sc-facts"><span><small>${esc(L('Sparks'))}</small><b><bdi>${esc(sparksText(c.earned || 0))}</bdi></b></span>${stand ? `<span><small>${esc(L('My stand'))}</small><b>${esc(stand)}</b></span>` : ''}</div>
      <p class="sc-foot">${esc(whenText(c))}</p>
    </div></${tag}>`;
}
/* An empty place in the set for a week still to come. */
const slot = week => `<div class="scard sc-slot sc-small" aria-label="${esc(L('Week {n}: still to come', { n: N(week) }))}"><span aria-hidden="true">${esc(N(week))}</span><small>${esc(L('Week {n}', { n: N(week) }))}</small></div>`;

/* ---------- PNG ---------- */
const W = 1080, H = 1350;
const rr = (x, X, Y, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); };
/* Lines of text that fit a width, by measuring (any script; long words are split by character). */
function wrap(x, text, max) {
  const out = []; let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (x.measureText(next).width <= max) { line = next; continue; }
    if (line) out.push(line);
    if (x.measureText(word).width <= max) { line = word; continue; }
    line = ''; for (const ch of Array.from(word)) { if (x.measureText(line + ch).width > max) { out.push(line); line = ch; } else line += ch; }
  }
  if (line) out.push(line);
  return out;
}
const fitLines = (x, text, max, lines) => { const all = wrap(x, text, max); if (all.length <= lines) return all; const kept = all.slice(0, lines); kept[lines - 1] = kept[lines - 1].replace(/\s*\S*$/, '') + '…'; return kept; };
async function fontsReady(fams) {
  try { await Promise.race([Promise.all(fams.map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* fall back to what is there */ }
}
function png(c) {
  return (async () => {
    const w = worldOf(c), rtl = F.i18n?.dir === 'rtl', head = fontOf(w), body = rtl ? "'IBM Plex Sans Arabic','Baloo Bhaijaan 2',sans-serif" : '"Nunito",system-ui,sans-serif';
    const hw = rtl ? 700 : (w.fw || 700);
    await fontsReady([`${hw} 64px ${head}`, `800 40px ${body}`]);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    x.direction = rtl ? 'rtl' : 'ltr'; x.textBaseline = 'alphabetic';
    const sx = v => (rtl ? W - v : v); /* a distance from the start edge */
    const text = (t, at, y, font, colour, align = 'start') => { x.font = font; x.fillStyle = colour; x.textAlign = align; x.fillText(t, at, y); };
    /* the frame: plain, bright (the world's colour) or rare (a calm foil of colours) */
    const F0 = common(c) ? 0 : 30;
    if (c.rarity === 'rare') { const g = x.createLinearGradient(0, 0, W, H); ['#ffd23f', '#ff8fb1', '#9b6dff', '#3dd6c6', '#ffd23f'].forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col)); x.fillStyle = g; }
    else x.fillStyle = F0 ? w.head : w.bg;
    x.fillRect(0, 0, W, H);
    const IX = F0 + 24, IY = F0 + 24, IW = W - 2 * IX, IH = H - 2 * IY, R = 44;
    rr(x, IX, IY, IW, IH, R); x.fillStyle = w.bg; x.fill(); x.lineWidth = 6; x.strokeStyle = w.fg; x.stroke();
    /* top band */
    x.save(); rr(x, IX, IY, IW, 130, [R, R, 0, 0]); x.clip(); x.fillStyle = w.head; x.fillRect(IX, IY, IW, 130); x.restore();
    const P = IX + 56, END = W - IX - 56, MAXW = END - P;
    text('flicky', sx(P), IY + 86, `800 54px "Bricolage Grotesque",${body}`, w.headfg);
    text(numberText(c), sx(END), IY + 84, `800 34px ${body}`, w.headfg, 'end');
    /* avatar, first name, squad */
    const AY = IY + 250, AR = 72, AX = sx(P + AR);
    x.beginPath(); x.arc(AX, AY, AR, 0, Math.PI * 2); x.fillStyle = c.colour || '#ffc93c'; x.fill(); x.lineWidth = 6; x.strokeStyle = w.fg; x.stroke();
    text(initial(c.firstName), AX, AY + 24, `900 68px ${body}`, '#172140', 'center');
    const NX = P + 2 * AR + 34;
    text(c.firstName, sx(NX), AY - 4, `${hw} 64px ${head}`, w.fg);
    if (squadText(c)) text(squadText(c), sx(NX), AY + 50, `700 36px ${body}`, w.fg);
    /* rarity, under the band at the end */
    if (!common(c)) {
      x.font = `800 30px ${body}`; const t = rarity(c), tw = x.measureText(t).width + 48, rx = rtl ? IX + 56 : END - tw;
      rr(x, rx, IY + 160, tw, 54, 27); x.fillStyle = w.head; x.fill(); x.lineWidth = 3; x.strokeStyle = w.fg; x.stroke();
      text(t, rx + tw / 2, IY + 197, `800 30px ${body}`, w.headfg, 'center');
    }
    /* bottom up: the date, Sparks and stand, the highlight; the question sits in the middle of the space left */
    const FY = IY + IH - 56, BY = FY - 70 - 150, HY = BY - 40 - 92;
    const top = AY + AR + 40;
    if (c.question) {
      x.font = `${hw} 66px ${head}`;
      const lines = fitLines(x, questionText(c), MAXW, 5), LH = 84, blockH = lines.length * LH;
      let y = top + Math.max(0, (HY - 40 - top - blockH) / 2) + 62;
      for (const line of lines) { text(line, sx(P), y, `${hw} 66px ${head}`, w.fg); y += LH; }
    }
    /* the highlight */
    const h = highlight(c), ht = `${h.em} ${h.text}`.trim();
    x.font = `800 44px ${body}`; const hwid = Math.min(MAXW, x.measureText(ht).width + 72);
    rr(x, rtl ? END - hwid : P, HY, hwid, 92, 46); x.fillStyle = w.head; x.fill(); x.lineWidth = 4; x.strokeStyle = w.fg; x.stroke();
    text(ht, sx(P + 36), HY + 61, `800 44px ${body}`, w.headfg);
    /* Sparks and stand */
    const boxes = [[L('Sparks'), sparksText(c.earned || 0)], ...(standText(c.stand) ? [[L('My stand'), standText(c.stand)]] : [])];
    const BW = (MAXW - 30 * (boxes.length - 1)) / boxes.length;
    boxes.forEach(([k, v], i) => {
      const bx = P + i * (BW + 30), X0 = rtl ? W - bx - BW : bx;
      rr(x, X0, BY, BW, 150, 28); x.lineWidth = 4; x.strokeStyle = w.fg; x.stroke();
      text(k, sx(bx + 30), BY + 52, `700 32px ${body}`, w.fg);
      x.font = `900 50px ${body}`; text(fitLines(x, v, BW - 60, 1)[0], sx(bx + 30), BY + 116, `900 50px ${body}`, w.fg);
    });
    /* date and Season week */
    text(whenText(c), sx(P), FY, `700 34px ${body}`, w.fg);
    return new Promise(res => cv.toBlob(res, 'image/png'));
  })();
}

/* ---------- save and share ---------- */
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
/* -> 'saved' */
async function save(c) { const b = await png(c); if (!b) throw new F.ApiError('invalid'); download(b, fileName(c)); return 'saved'; }
/* The device's share sheet with the PNG where it can take files, else a download. -> 'shared' | 'saved' | 'cancelled' */
async function share(c) {
  const b = await png(c); if (!b) throw new F.ApiError('invalid');
  let file = null; try { file = new File([b], fileName(c), { type: 'image/png' }); } catch (e) { /* old browser */ }
  if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: L('My Flicky card') }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  download(b, fileName(c)); return 'saved';
}

F.sessionCard = { html, slot, png, save, share, fileName, numberText, highlight, sparksText, standText, wrap };
})();
