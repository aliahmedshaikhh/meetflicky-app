// Flicky homepage interactions
document.documentElement.classList.remove('no-js');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const swap = (el, cls = 'swap') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const esc = (t) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const wait = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms));

// mobile menu
const nav = $('.nav');
const toggle = $('.nav-toggle');
const setMenu = (open) => {
  nav.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Close' : 'Menu';
};
toggle?.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
$$('.nav-links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

// ---------- thinking card: earned at the end of the hero match ----------
const FLICK_SVG = $('.play .fl-cheer')?.outerHTML.replace('fl-state fl-cheer', '') || '';
const SKILLS = ['Logic', 'Spot the flaw', 'Order puzzle'];
const thinkingCard = (score, ticks) => {
  const tier = score === 3 ? 'gold' : score === 2 ? 'silver' : 'bronze';
  return `<div class="tcard ${tier}"><div class="tc-in"><div class="tc-top"><span>Thinking card</span><em>${tier.toUpperCase()}</em></div><div class="tc-art">${FLICK_SVG}<span class="tc-score">${score}/3</span></div><div class="tc-rows">${ticks.map((t, n) => `<p><i class="${t ? '' : 're'}">${t ? '✓' : '↻'}</i>${SKILLS[n]}${t ? '' : ' · thought again'}</p>`).join('')}<span class="tc-foot">Card #001 · Rookie</span></div></div></div>`;
};
// ---------- 1. hero mini match, played live with a tribe ----------
const MATCH = [
  { kind: 'Logic battle', q: 'All cats in town are black. Milo is black. Is Milo a cat?', a: ['Yes, definitely', 'Not necessarily', 'No, never'], ok: 1,
    nudge: ['Think again! Is every black thing a cat?', null, 'Think again. Could Milo be a cat?'], yes: 'Nice thinking. Being black doesn’t prove Milo is a cat.' },
  { kind: 'Spot the flaw', q: '“Everyone in my class has this game, so it must be the best game ever.” What’s wrong?', a: ['Nothing, it’s true', 'Popular isn’t the same as best', 'Games are bad'], ok: 1,
    nudge: ['Think again. Does lots of people liking something make it the best?', null, 'Think again. Is that about the argument, or about games?'], yes: 'Sharp! Lots of fans doesn’t prove it’s the best.' },
  { kind: 'Logic battle', q: 'Lia is taller than Sam. Sam is taller than Ben. Who is the shortest?', a: ['Lia', 'Sam', 'Ben'], ok: 2,
    nudge: ['Think again. Lia is taller than Sam, so can she be the shortest?', 'Think again. Is there anyone shorter than Sam?'], yes: 'Spot on. Ben is shorter than Sam, who is shorter than Lia.' }
];
const MATE_NAMES = ['Maya', 'Ben', 'Lia'];
const play = $('.play');
let speak = () => {};
if (play) {
  const say = $('.say', play), body = $('.qbody', play), dots = $$('.dots i', play), label = $('.qlabel', play);
  const scoreEl = $('.tscore', play), scoreNum = $('.tscore b', play), mates = $$('.mate', play);
  let i = 0, firstTry = true, score = 0, ticks = [], tribe = 0;
  speak = (txt, state) => { say.textContent = txt; say.classList.toggle('long', txt.length > 24); if (state) play.dataset.flick = state; swap(say, 'pop'); };
  const addPoints = (n) => {
    if (!n) return;
    const from = tribe; tribe += n;
    const plus = document.createElement('span'); plus.className = 'plus'; plus.textContent = '+' + n;
    scoreEl.append(plus); setTimeout(() => plus.remove(), 900);
    swap(scoreEl, 'bump');
    if (calm) { scoreNum.textContent = tribe; return; }
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 500); scoreNum.textContent = Math.round(from + n * k); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const matesThinking = () => mates.forEach((m) => { m.className = 'mate thinking'; $('em', m).textContent = 'thinking'; });
  const matesReveal = async () => {
    for (const [k, m] of mates.entries()) {
      await wait(350);
      const right = Math.random() < 0.72;
      m.className = 'mate ' + (right ? 'ok' : 're');
      $('em', m).textContent = right ? '✓ got it' : '↻ thought again';
      addPoints(right ? 15 : 5);
    }
  };
  const paintDots = () => dots.forEach((d, n) => { d.className = n < i ? 'done' : n === i ? 'now' : ''; });
  const render = () => {
    const m = MATCH[i];
    firstTry = true; paintDots(); matesThinking();
    label.textContent = `Question ${i + 1} of 3 · ${m.kind}`;
    body.innerHTML = `<div class="qbody-in swap"><p class="qtext">${m.q}</p><div class="answers">${m.a.map((t, n) => `<button type="button" class="ans" data-n="${n}">${t}</button>`).join('')}</div><p class="ref" aria-live="polite">Your tribe is thinking too. Pick an answer, and if it’s not right, I’ll help you think again.</p></div>`;
    $$('.ans', body).forEach((b) => b.addEventListener('click', () => answer(b)));
  };
  const answer = async (b) => {
    const m = MATCH[i], n = +b.dataset.n, ref = $('.ref', body);
    if (n === m.ok) {
      if (firstTry) score++;
      ticks.push(firstTry);
      b.classList.add('ok');
      $$('.ans', body).forEach((x) => { x.disabled = true; });
      ref.textContent = 'Flick: ' + m.yes;
      speak(firstTry ? 'Nice thinking!' : 'You got there!', 'cheer');
      addPoints(firstTry ? 15 : 5);
      await matesReveal();
      const next = document.createElement('button');
      next.type = 'button'; next.className = 'btn btn-ink btn-sm qnext';
      next.textContent = i < 2 ? 'Next question' : 'Full time!';
      next.addEventListener('click', () => { i++; if (i < 3) { render(); speak('Next one!', 'idle'); } else finish(); });
      $('.qbody-in', body)?.append(next);
      next.focus({ preventScroll: true });
    } else {
      firstTry = false;
      b.classList.remove('no'); void b.offsetWidth; b.classList.add('no');
      b.disabled = true;
      ref.textContent = 'Flick: ' + (m.nudge[n] || 'Think again!');
      speak('Think again!', 'think');
    }
  };
  const confetti = () => {
    if (calm) return;
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#ffc93c', '#ff5a4e', '#3d8bff', '#2fbf71', '#ff4f9a', '#14a89a', '#172140'];
    for (let k = 0; k < 70; k++) {
      const c = document.createElement('i');
      c.style.left = (20 + Math.random() * 60) + '%';
      c.style.background = cols[k % cols.length];
      c.style.setProperty('--x', ((Math.random() - .5) * 520).toFixed(0) + 'px');
      c.style.setProperty('--y', (200 + Math.random() * 380).toFixed(0) + 'px');
      c.style.setProperty('--r', ((Math.random() - .5) * 900).toFixed(0) + 'deg');
      c.style.animationDelay = (Math.random() * .25).toFixed(2) + 's';
      box.append(c);
    }
    play.append(box); setTimeout(() => box.remove(), 2200);
  };
  const finish = () => {
    i = 3; paintDots();
    label.textContent = 'Full time';
    mates.forEach((m) => { m.className = 'mate ok'; $('em', m).textContent = 'GG!'; });
    const line = score === 3 ? 'Sharp thinking!' : 'Thinking again is the whole skill.';
    body.innerHTML = `<div class="result swap">${thinkingCard(score, ticks).replace('class="tcard ', 'class="tcard pop ')}<div class="res-text"><p class="res-kicker">You earned a thinking card!</p><p><b>${score} of 3 right first time.</b> ${line}</p><p class="res-small">Tribe Orion scored ${tribe}.</p><div class="actions"><a class="btn btn-ink btn-sm" href="#pricing">Start free trial</a><button type="button" class="btn btn-line btn-sm again">Play again</button></div></div></div>`;
    speak(score === 3 ? 'Superstar!' : 'Great match!', 'cheer');
    if (score === 3) confetti();
    $('.again', body).addEventListener('click', () => { i = 0; score = 0; ticks = []; tribe = 0; scoreNum.textContent = '0'; render(); speak('Ready? 3 questions!', 'idle'); });
  };
  render();
}

// ---------- 2. Flick is alive: eyes follow the cursor, tap for jokes ----------
const heroIdle = $('.play .fl-idle');
if (heroIdle && !calm && matchMedia('(pointer: fine)').matches) {
  const pupils = $$('.pupil', heroIdle);
  let raf = 0, mx = 0, my = 0;
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const r = heroIdle.getBoundingClientRect();
      if (!r.width) return;
      const cx = r.left + r.width * .46, cy = r.top + r.height * .36;
      const a = Math.atan2(my - cy, mx - cx), d = Math.min(1, Math.hypot(mx - cx, my - cy) / 300);
      pupils.forEach((p) => { p.style.transform = `translate(${(Math.cos(a) * 5 * d).toFixed(2)}px, ${(Math.sin(a) * 6 * d).toFixed(2)}px)`; });
    });
  }, { passive: true });
}
const JOKES = [
  'Why was the maths book sad? It had too many problems.',
  'Riddle: what has keys but can’t open locks? Think about it… I won’t tell!',
  'I’m a yellow card, but I only ever say “think again”.',
  'Riddle: the more you take, the more you leave behind. What are they? Hint: you make them walking.',
  'Why did the student eat their homework? The teacher said it was a piece of cake.',
  'Riddle: what gets wetter the more it dries? No answers from me. That’s my rule!'
];
let jokeN = 0;
$('.flick-tap')?.addEventListener('click', () => { speak(JOKES[jokeN++ % JOKES.length], 'cheer'); });

// ---------- why now: chatbot vs Flick, typed out once ----------
const LINES = {
  bot: 'No, copying and changing words is still plagiarism. Here is a fair way to do it instead: read the topic, write your own summary in 3 steps…',
  flick: 'Good question! What do you think your friend would say if they saw it? And what was the homework trying to help you practise?'
};
const typeOut = (el, text) => {
  if (calm) { el.textContent = text; return; }
  el.textContent = ''; el.classList.add('typing');
  let n = 0;
  const t = setInterval(() => { el.textContent = text.slice(0, ++n); if (n >= text.length) { clearInterval(t); el.classList.remove('typing'); } }, 22);
};
const runVersus = () => $$('#why [data-type]').forEach((el, k) => setTimeout(() => typeOut(el, LINES[el.dataset.type]), k * 500));

// ---------- 3. argue with Flick ----------
const DILEMMAS = [
  { q: 'Should kids get a vote on school rules?', sides: ['Yes', 'No'],
    reasons: [
      [{ t: 'Because kids hate some rules.', weak: 'That’s a feeling, not a reason. Hating a rule doesn’t show it’s a bad rule. Why might the rule exist?' },
       { t: 'Rules work better when the people following them understand them.', push: 'Good reason! But should a 6-year-old’s vote count the same on fire-drill rules?', defend: 'Kids could vote on rules about them, and adults decide the safety ones.' }],
      [{ t: 'Kids are too young to know anything.', weak: '“Know anything” is a big jump. Do kids really know nothing about their own school?' },
       { t: 'Some rules are about safety, and adults know the risks better.', push: 'Strong point. But what about rules that aren’t about safety, like what games are allowed at break?', defend: 'Then kids could vote on those ones, but not on safety rules.' }]
    ] },
  { q: 'Is it OK to tell a small lie to protect a friend’s feelings?', sides: ['Yes', 'No'],
    reasons: [
      [{ t: 'Everyone does it.', weak: 'That’s the “everyone thinks so” trap. Is something right just because lots of people do it?' },
       { t: 'Kindness matters, and some truths only hurt without helping.', push: 'Kind thinking! But what if your friend needs the truth to fix something?', defend: 'Then I’d tell them, kindly. The small lie is only for things they can’t change.' }],
      [{ t: 'Lying is always bad, end of story.', weak: 'That’s a rule, not a reason. Why might a lie hurt a friendship?' },
       { t: 'If friends can’t trust what I say, my nice words stop meaning anything.', push: 'Great point about trust. But do you have to choose between a lie and a hurtful truth?', defend: 'No. I can find something kind that’s also true.' }]
    ] }
];
const argue = $('.argue');
if (argue) {
  const q = $('.argue-q', argue), sayEl = $('.argue-say', argue), box = $('.argue-choices', argue), pts = $('.argue-pts', argue), label = $('.argue-label', argue);
  let d = 0, side = 0;
  const flick = (txt, state) => { sayEl.textContent = txt; argue.dataset.flick = state; swap(sayEl); };
  const mine = (txt) => { const p = document.createElement('p'); p.className = 'mine'; p.textContent = txt; box.before(p); };
  const clearMine = () => $$('.mine', argue).forEach((x) => x.remove());
  const btn = (txt, fn, cls = 'ans') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = txt; b.addEventListener('click', fn); return b; };
  const choices = (lbl, list, sides) => {
    box.innerHTML = lbl ? `<span class="step-label">${lbl}</span>` : '';
    const wrap = document.createElement('div'); if (sides) wrap.className = 'sides';
    list.forEach((b) => wrap.append(b)); box.append(wrap);
  };
  const award = (list) => { pts.innerHTML = list.map(([n, txt, fp]) => `<span class="${fp ? 'fp' : ''}">+${n} ${txt}</span>`).join(''); };
  const start = () => {
    const D = DILEMMAS[d];
    clearMine(); pts.innerHTML = '';
    label.textContent = `Dilemma ${d + 1} of ${DILEMMAS.length}`;
    q.textContent = D.q;
    flick('No right answer here. Pick a side, then tell me why.', 'idle');
    choices('Your side', D.sides.map((s, k) => btn(s, () => pickSide(k))), true);
  };
  const pickSide = (k) => {
    side = k; const D = DILEMMAS[d];
    mine(D.sides[k] + '!');
    flick('OK! Now the important bit. Why?', 'idle');
    choices('Your reason', D.reasons[k].map((r) => btn(r.t, () => pickReason(r))));
  };
  const pickReason = (r) => {
    mine(r.t);
    if (r.weak) {
      flick(r.weak, 'think');
      const strong = DILEMMAS[d].reasons[side].find((x) => !x.weak);
      choices('What now?', [
        btn('Find a better reason', () => { mine(strong.t); flick('Much stronger! That’s a reason someone can actually argue with.', 'cheer'); award([[15, 'reasoning'], [5, 'Fair Play', true]]); end('You upgraded your reason. That’s what a session is for.'); }),
        btn('Stick with it', () => { flick('A reason has to hold up when someone pushes. Have another go?', 'think'); choices('Your reason', DILEMMAS[d].reasons[side].map((x) => btn(x.t, () => pickReason(x)))); })
      ]);
    } else {
      flick(r.push, 'think');
      choices('Flick pushed back. What do you say?', [
        btn(r.defend, () => { mine(r.defend); flick('Brilliant. You answered the challenge and made your idea better.', 'cheer'); award([[20, 'reasoning']]); end('You stood your ground with a better argument.'); }),
        btn('Hmm, you’ve changed my mind.', () => { mine('Hmm, you’ve changed my mind.'); flick('Changing your mind for a good reason takes courage. That’s Fair Play.', 'cheer'); award([[10, 'reasoning'], [10, 'Fair Play', true]]); end('Changing your mind is a skill, not a loss.'); })
      ]);
    }
  };
  const end = (line) => {
    box.innerHTML = `<span class="step-label">${line}</span>`;
    const again = btn(d < DILEMMAS.length - 1 ? 'Try another dilemma' : 'Start again', () => { d = (d + 1) % DILEMMAS.length; start(); }, 'btn btn-ink btn-sm');
    again.style.alignSelf = 'flex-start';
    box.append(again);
  };
  start();
}

// ---------- worlds: same question, different look, Flick in costume ----------
const COSTUMES = {
  creatures: '<path d="M120 36V8" stroke="#172140" stroke-width="5" stroke-linecap="round"/><ellipse cx="106" cy="10" rx="14" ry="8" transform="rotate(-25 106 10)" fill="#8edb4f" stroke="#172140" stroke-width="4"/><ellipse cx="134" cy="6" rx="14" ry="8" transform="rotate(25 134 6)" fill="#6cc63a" stroke="#172140" stroke-width="4"/>',
  detective: '<ellipse cx="120" cy="38" rx="72" ry="11" fill="#6b4f2a" stroke="#172140" stroke-width="5"/><path d="M80 38Q82 2 120 2Q158 2 160 38Z" fill="#8a6a3a" stroke="#172140" stroke-width="5"/><rect x="82" y="24" width="76" height="9" fill="#2a1a10"/>',
  club: '<rect x="62" y="44" width="116" height="16" fill="#3d8bff" stroke="#172140" stroke-width="5"/><path d="M66 52h108" stroke="#fff" stroke-width="3"/>',
  show: '<rect x="98" y="-6" width="44" height="38" rx="3" fill="#172140"/><rect x="98" y="18" width="44" height="7" fill="#c8102e"/><rect x="84" y="29" width="72" height="8" rx="4" fill="#172140"/><path d="M120 176L96 164V188ZM120 176L144 164V188Z" fill="#c8102e" stroke="#172140" stroke-width="4" stroke-linejoin="round"/><circle cx="120" cy="176" r="6" fill="#ffd23f" stroke="#172140" stroke-width="3"/>',
  trial: [[72, 34], [92, 26], [112, 22], [132, 22], [152, 26], [170, 34], [60, 58], [58, 82], [60, 106], [180, 58], [182, 82], [180, 106]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="#f5f1e6" stroke="#172140" stroke-width="4"/>`).join('')
};
const WORLDS = {
  creatures: { bg: '#e6f7ff', fg: '#22304a', head: '#b8f15a', headfg: '#22304a', font: '"Fredoka",sans-serif', fw: 700, size: '24px', up: 'none', radius: '28px', border: '4px solid #22304a', shadow: '0 10px 0 #22304a', ansBg: '#fff', ansBorder: '3px solid #22304a', ansRadius: '18px', refBg: '#ff8fa3', refFg: '#22304a', title: 'Pip is hungry for a good reason', ref: 'Pip', line: 'Feed me a good reason and I grow a little!' },
  detective: { bg: '#f3e6c4', fg: '#1d1a16', head: '#1d1a16', headfg: '#f3e6c4', font: '"Alfa Slab One",serif', fw: 400, size: '22px', up: 'none', radius: '10px', border: '3px solid #1d1a16', shadow: '10px 10px 0 #c69a6a', ansBg: '#fffaf0', ansBorder: '2px solid #1d1a16', ansRadius: '6px', refBg: '#d7263d', refFg: '#fff', title: 'Case 014 · The black cat', ref: 'Detective Flick', line: 'A clue isn’t proof, detective. Check it.' },
  club: { bg: '#0e1630', fg: '#fff7e0', head: '#ffb000', headfg: '#0e1630', font: '"Big Shoulders Display",sans-serif', fw: 900, size: '28px', up: 'uppercase', radius: '14px', border: '2px solid #ffb000', shadow: '0 10px 0 #070b1a', ansBg: '#1b2650', ansBorder: '2px solid #33407a', ansRadius: '10px', refBg: '#ffc93c', refFg: '#0e1630', title: 'Match · Orion 2 : 1 Kestra · 0:42', ref: 'Flick', line: 'Good reasons score. Speed doesn’t.' },
  show: { bg: '#1d0f14', fg: '#fff', head: '#c8102e', headfg: '#ffd23f', font: '"Bungee",sans-serif', fw: 400, size: '22px', up: 'none', radius: '22px', border: '4px solid #3a1a22', shadow: '0 0 40px rgba(200,16,46,.45)', ansBg: '#2b1a20', ansBorder: '2px solid #00c2ff', ansRadius: '999px', refBg: '#ffd23f', refFg: '#121014', title: 'Round 2 · for 300 points', ref: 'Host Flick', line: 'Lock it in only if you can say why!' },
  trial: { bg: '#f5ecd9', fg: '#1e2a44', head: '#5a3a22', headfg: '#f5ecd9', font: '"Bowlby One SC",sans-serif', fw: 400, size: '22px', up: 'none', radius: '16px', border: '3px solid #5a3a22', shadow: '0 10px 0 #3b2414', ansBg: '#fff', ansBorder: '2px solid #1e2a44', ansRadius: '10px', refBg: '#1e2a44', refFg: '#e8b23a', title: 'Court is in session', ref: 'Judge Flick', line: 'Is that evidence, or a guess? Make your case.' }
};
const wcard = $('.wcard');
if (wcard) {
  const whead = $('.whead', wcard), wref = $('.wref', wcard);
  const cardG = $('.world-flick .card > g');
  const paint = (id, animate) => {
    const w = WORLDS[id];
    const vars = { bg: w.bg, fg: w.fg, head: w.head, headfg: w.headfg, font: w.font, fw: w.fw, size: w.size, up: w.up, radius: w.radius, border: w.border, shadow: w.shadow, 'ans-bg': w.ansBg, 'ans-border': w.ansBorder, 'ans-radius': w.ansRadius, 'ref-bg': w.refBg, 'ref-fg': w.refFg };
    Object.entries(vars).forEach(([k, v]) => wcard.style.setProperty('--w-' + k, v));
    whead.textContent = w.title;
    wref.innerHTML = '<b>' + w.ref + ':</b> ' + w.line;
    $('#worlds').dataset.world = id;
    if (cardG) {
      cardG.querySelector('.costume')?.remove();
      cardG.insertAdjacentHTML('beforeend', `<g class="costume">${COSTUMES[id]}</g>`);
    }
    if (animate) swap(wcard, 'flip');
  };
  $$('.chip').forEach((c) => c.addEventListener('click', () => {
    $$('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === c)));
    paint(c.dataset.world, true);
  }));
  paint('detective', false);
}

// ---------- 5. what would my child get? ----------
const LOVES = {
  creatures: { world: 'Thought creatures', c: '#8edb4f', q: ['Pip ate 3 berries. Each berry made Pip grow 2 cm. How much did Pip grow, and how do you know?', 'Pip only eats good reasons. Which is better: “I want it” or “It helps the whole team”?', 'If every creature that glows can swim, and Nim glows, what do we know about Nim?'] },
  detective: { world: 'The detective agency', c: '#d7263d', q: ['The cookie jar is empty and Sam has crumbs on his shirt. Is that proof Sam ate them?', 'All cats in town are black. Milo is black. Is Milo a cat?', 'Two witnesses disagree about the time. How could you check who is right?'] },
  club: { world: 'The thinking club', c: '#3d8bff', q: ['Our team won when Jo played. Does that mean Jo makes us win?', 'Is it fair if the best player always takes the penalties?', '“We lost twice since the new coach arrived, so the coach is bad.” What’s wrong with that?'] },
  show: { world: 'The game show', c: '#ff4f9a', q: ['For 100 points: which one doesn’t belong, and why? Apple, banana, carrot, cherry.', 'For 300 points: “Everyone in my class has this game, so it’s the best.” Spot the flaw!', 'For 500 points: if it rains, the pitch is wet. The pitch is wet. Did it rain?'] },
  trial: { world: 'The courtroom', c: '#14a89a', q: ['Sam scored the winning goal, so Sam picks the team’s game forever. Fair?', 'The whole class gets detention because one person won’t own up. Fair?', 'An app shows the best job adverts only to people who click more. Fair?'] }
};
const out = $('.build-out');
if (out) {
  const nameIn = $('#kid'), ageIn = $('#kid-age'), ageOut = $('output[for="kid-age"]');
  let love = 'detective';
  const paintBuild = (anim) => {
    const raw = nameIn.value.trim();
    const name = raw ? esc(raw) : 'Your child';
    const poss = raw ? esc(raw) + '’s' : 'Your child’s';
    const age = +ageIn.value; ageOut.textContent = age;
    const band = age <= 10 ? 0 : age <= 13 ? 1 : 2;
    const L = LOVES[love];
    const plan = age <= 10 ? 'Short, playful rounds, one step at a time' : age <= 13 ? 'Puzzles with more pieces to hold at once' : 'Real-world dilemmas and tricky logic';
    out.innerHTML = `<h3>${poss} first week</h3>
      <p class="bo-world"><i style="--c:${L.c}"></i>World: ${L.world}</p>
      <p class="bo-row"><b>Sessions</b><span>Tuesday and Thursday, with the same tribe of 8 or 12</span></p>
      <p class="bo-row"><b>Level</b><span>Age ${age}: ${plan}</span></p>
      <p class="bo-row"><b>A question</b><span class="bo-q">${L.q[band]}</span></p>
      <p class="bo-row"><b>Saturday</b><span class="bo-report">“${name} spotted 3 weak arguments this week and asked the best question in the tribe on Thursday.”</span></p>`;
    if (anim) swap(out);
  };
  nameIn.addEventListener('input', () => paintBuild(false));
  ageIn.addEventListener('input', () => paintBuild(false));
  $$('[data-love]').forEach((b) => b.addEventListener('click', () => {
    $$('[data-love]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    love = b.dataset.love; paintBuild(true);
  }));
  paintBuild(false);
}

// ---------- 4. week 1 vs week 12 ----------
const glow = $('.glow');
if (glow) {
  const range = $('.glow-range', glow), rB = $('.gbar b'), fB = $('.gbar.fp b'), rO = $('.g-r'), fO = $('.g-fp');
  const wk = $$('[data-wk]');
  const set = (p) => {
    glow.style.setProperty('--p', p);
    glow.classList.toggle('at-end', p > 96);
    glow.classList.toggle('at-start', p < 4);
    range.value = p;
    const t = 1 - p / 100;
    const r = Math.round(38 + 48 * t), f = Math.round(50 + 40 * t);
    rB.style.setProperty('--v', r); fB.style.setProperty('--v', f);
    rO.textContent = r; fO.textContent = f;
    wk.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wk === (t > .5 ? '12' : '1'))));
    range.setAttribute('aria-valuetext', t > .5 ? 'Week 12' : 'Week 1');
  };
  let anim = 0;
  const go = (to) => {
    cancelAnimationFrame(anim);
    const from = +range.value;
    if (calm) { set(to); return; }
    const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 900); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; set(from + (to - from) * e); if (k < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  };
  range.addEventListener('input', () => { cancelAnimationFrame(anim); set(+range.value); });
  wk.forEach((b) => b.addEventListener('click', () => go(b.dataset.wk === '12' ? 0 : 100)));
  set(100);
  // a one-time hint: peek at week 12, then settle
  if ('IntersectionObserver' in window && !calm) {
    const go2 = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { go2.disconnect(); setTimeout(() => go(62), 300); setTimeout(() => go(100), 1600); } }), { threshold: .6 });
    go2.observe(glow);
  }
}

// ---------- scroll reveal (+ start the chatbot/Flick typing when it comes into view) ----------
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    if (e.target.classList.contains('vs-bot')) runVersus();
    io.unobserve(e.target);
  });
}, { threshold: 0.2 }) : null;
$$('.reveal').forEach((el) => io ? io.observe(el) : el.classList.add('in'));
if (!io) runVersus();

// ---------- phone carousels: dots under each swipe row ----------
$$('.versus, .steps, .duo, .plans').forEach((track) => {
  const items = [...track.children];
  if (items.length < 2) return;
  const nav = document.createElement('div');
  nav.className = 'dots-nav';
  nav.setAttribute('aria-label', 'Choose a card');
  const dots = items.map((it, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Card ${n + 1} of ${items.length}`);
    b.addEventListener('click', () => track.scrollTo({ left: it.offsetLeft - track.offsetLeft - parseFloat(getComputedStyle(track).paddingLeft), behavior: calm ? 'auto' : 'smooth' }));
    nav.append(b);
    return b;
  });
  track.after(nav);
  const paint = () => {
    const x = track.scrollLeft, w = items[0].offsetWidth + 14;
    const k = Math.max(0, Math.min(items.length - 1, Math.round(x / w)));
    dots.forEach((d, n) => d.setAttribute('aria-current', String(n === k)));
  };
  track.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true });
  paint();
});
// end phone carousels

// footer newsletter: no backend yet, so just confirm on the page
$('.news')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#news-email'), done = $('.news-done');
  if (!input.checkValidity()) { done.textContent = 'Please enter a valid email.'; input.focus(); return; }
  done.textContent = 'You’re in! The first question arrives on Friday.';
  input.value = '';
});
