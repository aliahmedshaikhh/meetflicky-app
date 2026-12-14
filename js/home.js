/* Homepage (the marketing site). A plain script, not a module.

   Order of work:
     1. Flicky.boot({ app: 'home' }) loads config and the translations, and translates the static HTML
        (elements marked data-i18n / data-i18n-attr, see js/flicky/i18n.js).
     2. fill() writes every number that comes from config (prices, plan details, minutes, squad size, trial terms,
        Sparks, ages, Season length) into the elements marked data-config="<key>" (the keys are listed in docs/api/home.md).
     3. The interactive pieces start (the sample round, the Sparks flip cards, the Season slider and its Ladder,
        the Character points and badges from config, the tabs).
     4. Only then are the kit modules imported (assets/system.js, motion.js, layout.js). They split the hero h1 and
        the word-highlight statement into words, so they must see the translated text. */
(function () {
  'use strict';
  var Fl = window.Flicky;
  var L = Fl.L, fmt = Fl.i18n.fmt, RTL = Fl.i18n.dir === 'rtl';
  var POSES = window.FLICK || {};
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function flick(el, pose) { if (el) el.innerHTML = POSES[pose] || ''; }
  var esc = Fl.esc;
  var num = function (n) { return fmt.number(n); };

  /* ---------- texts built from config ---------- */
  function texts(cfg) {
    var sc = cfg.scoring, tr = cfg.trial, playground = cfg.plans.playground || {}, squadlive = cfg.plans.squadlive || {};
    var season = cfg.season || { weeks: 12, reportDay: 6 }, practice = cfg.practice || { minutes: { min: 3, max: 5 } };
    var catchPts = (cfg.flick && cfg.flick.catchFlick && cfg.flick.catchFlick.points) || 2;
    var faceoffAt = sc.faceoffAt || sc.meterFull;
    var mins = cfg.ageBands.map(function (b) { return b.min; }), maxs = cfg.ageBands.map(function (b) { return b.max; });
    var ages = L('{min}–{max}', { min: num(Math.min.apply(null, mins)), max: num(Math.max.apply(null, maxs)) });
    var freq = function (n) { return n === 1 ? L('once a week') : n === 2 ? L('twice a week') : L('{n} times a week', { n: num(n) }); };
    var Freq = function (n) { return n === 1 ? L('Once a week') : n === 2 ? L('Twice a week') : L('{n} times a week', { n: num(n) }); };
    /* Sparks: the number, then ⚡, then the word */
    var sparks = function (n) { return n === 1 ? L('1 ⚡ Spark') : L('{n} ⚡ Sparks', { n: num(n) }); };
    var both = sc.reason + sc.example;
    /* session lengths and how often, across the plans config has */
    var plans = Object.keys(cfg.plans).map(function (k) { return cfg.plans[k]; });
    var lens = plans.map(function (p) { return p.minutes; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
    var minutes = lens.length === 2 ? L('{a} or {b} minutes', { a: num(lens[0]), b: num(lens[1]) }) : L('{n} minutes', { n: num(lens[0] || 0) });
    var perWeek = (squadlive.perWeek || playground.perWeek || 2);
    var steps = function (n) { return n === 1 ? L('one step') : L('{n} steps', { n: num(n) }); };
    var weekday = fmt.date(new Date(2024, 0, 7 + (season.reportDay == null ? 6 : season.reportDay)), { weekday: 'long' });
    /* the trial: it covers the first session (config.trial.coversFirstSession), or a number of days */
    var free = tr.coversFirstSession
      ? (tr.cardRequired ? L('Your first session is free.') : L('Your first session is free, no card needed.'))
      : tr.days === 1
        ? (tr.cardRequired ? L('Try a day free.') : L('Try a day free, no card needed.'))
        : (tr.cardRequired ? L('Try {n} days free.', { n: num(tr.days) }) : L('Try {n} days free, no card needed.', { n: num(tr.days) }));
    var terms = free + (tr.autoRenew ? '' : ' ' + L('Nothing renews unless you pick a plan.'));
    var pack = cfg.valuesPacks && cfg.valuesPacks.akhlaq;
    return {
      ages: ages, freq: freq, Freq: Freq, both: both, sparks: sparks, faceoffAt: faceoffAt,
      page: {
        'title': L('Flicky: the thinking sport for kids {ages}', { ages: ages }),
        'description': L('{freq} your child argues a real question with a small squad, and Flick scores every reason. They learn to give reasons, back them with examples and judge what AI tells them.', { freq: Freq(perWeek) }),
        'menu-session': L('A live session<span>Five rounds, {minutes}</span>', { minutes: minutes }),
        'menu-season': L('The Season<span>{n} weeks, the Ladder, a finale</span>', { n: num(season.weeks) }),
        'menu-report': L('The {day} report<span>One short read a week</span>', { day: weekday }),
        'ages-pill': L('Ages {ages}', { ages: ages }),
        'live-squads': L('{freq}, in small squads', { freq: Freq(perWeek) }),
        'hero-h1': L('The <span class="squig">thinking sport</span> for kids growing up with AI'),
        'hero-lead': L('{Freq}, kids argue real questions in a small online squad. Flick scores their reasons and asks why. It never gives the answer.', { Freq: Freq(perWeek) }),
        'trial-short': tr.coversFirstSession ? (tr.cardRequired ? L('First session free.') : L('First session free. No card needed.')) : free,
        'session-lead': L('{Freq}, a small squad plays one question in five rounds. Good reasons earn ⚡ Sparks and move kids up the Ladder.', { Freq: Freq(perWeek) }),
        'season-h': L('One Season: {n} weeks to a finale', { n: num(season.weeks) }),
        'season-line': L('A Season lasts {n} weeks and ends in a finale. Flick scores each child’s Logic and Character along the way.', { n: num(season.weeks) }),
        'spot-q': L('A squad was asked: “Should kids have phones at school?” Tap each answer to see how many <b>⚡ Sparks</b> Flick gives it.'),
        'flip-0': L('<b>{n} ⚡</b>An opinion. It says what you think, with no why yet.', { n: num(sc.opinionOnly) }),
        'flip-1': L('<b>+{n} ⚡</b>A reason. Now it says why.', { n: num(sc.reason) }),
        'flip-2': L('<b>+{n} ⚡</b>A reason +{reason}, a real example +{example}.', { n: num(both), reason: num(sc.reason), example: num(sc.example) }),
        'session-sticker': L('⏱ {minutes}, {freq}', { minutes: minutes, freq: freq(perWeek) }),
        's2-plus': L('+{n}', { n: num(both) }),
        's5-catch': L('🔎 A made-up fact! +{n} ⚡', { n: num(catchPts) }),
        's4-badge': L('+{n} ⚡ and a Humility point', { n: num(sc.changedMind) }),
        'season-sticker': L('🏆 One Season, {n} weeks', { n: num(season.weeks) }),
        'season-lead': L('A Season is {n} weeks of sessions, {freq}. Every session moves the Ladder, and the Season ends in a finale. Drag through the weeks to see one child grow.', { n: num(season.weeks), freq: freq(perWeek) }),
        'season-ladder': L('Good reasons move you up. Miss a session and you drop {steps} at most.', { steps: steps(sc.maxDropPerSession) }),
        'season-streak': L('{n}-day streak', { n: num(9) }),
        'season-practice': L('{min}–{max} minute puzzles keep the streak going between sessions.', { min: num(practice.minutes.min), max: num(practice.minutes.max) }),
        'pack-note': pack ? L('Arabic-language squads play with the {pack} values pack.', { pack: esc(L(pack.name)) }) : '',
        'report-h': L('A report every {day}', { day: weekday }),
        'trial-sticker': tr.coversFirstSession ? L('🎁 First session free') : tr.days === 1 ? L('🎁 1 day free') : L('🎁 {n} days free', { n: num(tr.days) }),
        'plans-lead': L('Both plans: ages {ages}, the {n}-week Season and the Ladder, a parent report every {day} and small private squads.', { ages: ages, n: num(season.weeks), day: weekday }),
        'trial-terms': terms,
        'faq-what': L('A thinking sport for kids {ages}. Kids join a squad, argue real questions {freq} and earn Sparks for good reasons.', { ages: ages, freq: freq(perWeek) }),
        'faq-drop': L('No problem. Your child keeps their place in the squad and drops {steps} on the Ladder at most.', { steps: steps(sc.maxDropPerSession) }),
        'footer-lede': L('A thinking sport for kids {ages}.', { ages: ages }),
      },
      plan: function (p) {
        return {
          'plan-name': esc(L(p.name)),
          'plan-led': p.ledBy === 'flick' ? L('Flick runs the session') : L('A certified facilitator plus Flick'),
          'plan-price': esc(Fl.price(p.id, cfg)),
          'plan-try': L('Try {plan}', { plan: esc(L(p.name)) }),
          'plan-mode': p.mode === 'text' ? L('Text sessions, {n} minutes', { n: num(p.minutes) }) : L('Voice and video, {n} minutes', { n: num(p.minutes) }),
          'plan-freq': Freq(p.perWeek),
          'plan-squad': p.ledBy === 'flick' ? L('Squads of up to {n}, {freq}', { n: num(p.squadMax), freq: freq(p.perWeek) }) : L('Squads of {n}, {freq}', { n: num(p.squadMax), freq: freq(p.perWeek) }),
        };
      },
    };
  }

  /* Writes config texts into [data-config]. Inside [data-plan="<id>"] the plan keys use that plan. */
  function fill(cfg, root) {
    var t = texts(cfg);
    $$('[data-config]', root).forEach(function (el) {
      var key = el.getAttribute('data-config'), box = el.closest('[data-plan]');
      var v = box ? (cfg.plans[box.getAttribute('data-plan')] ? t.plan(cfg.plans[box.getAttribute('data-plan')])[key] : undefined) : t.page[key];
      if (v == null) { console.warn('[home] no config text for', key); return; }
      var attr = el.getAttribute('data-config-attr');
      if (attr) el.setAttribute(attr, v.replace(/<[^>]+>/g, ''));
      else if (el.tagName === 'TITLE') el.textContent = v;
      else el.innerHTML = v;
    });
    /* the plan cards: a plan that config no longer has is hidden rather than shown with old numbers */
    $$('[data-plan]', root).forEach(function (el) { el.hidden = !cfg.plans[el.getAttribute('data-plan')]; });
    return t;
  }

  function confetti(host, n) {
    if (RM || !host) return;
    var cols = ['#ffc93c', '#ff8fb8', '#7fb2ff', '#8ee05a', '#c9a7ff', '#ff5a4e'];
    for (var i = 0; i < (n || 40); i++) {
      var c = document.createElement('i');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + '%';
      c.style.background = cols[i % cols.length];
      c.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
      c.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      c.style.animationDelay = (Math.random() * .3) + 's';
      host.appendChild(c);
      setTimeout(function (x) { return function () { x.remove(); }; }(c), 2200);
    }
  }
  function pips(host, n, before) { $$('i', host).forEach(function (i) { i.remove(); }); for (var k = 0; k < n; k++) host.insertBefore(document.createElement('i'), before || null); }

  /* ---------- Sparks that follow you (only a number in this tab's sessionStorage, no names) ---------- */
  var total = 0;
  try { total = +sessionStorage.getItem('flicky-zap') || 0; } catch (e) {}
  function paint() {
    var yes = $('.recap--yes'), no = $('.recap--no');
    if (yes && no) {
      var was = yes.hidden; yes.hidden = total < 1; no.hidden = total > 0;
      $$('.recap__num b, .recap__n', yes).forEach(function (el) { el.textContent = num(total); });
      if (was && total > 0) { yes.classList.remove('is-new'); yes.offsetWidth; yes.classList.add('is-new'); }
    }
  }
  function award(n) {
    if (!n) return; total += n; try { sessionStorage.setItem('flicky-zap', total); } catch (e) {}
    paint();
  }

  /* ---------- a Ladder: one kid per step, step 1 at the top ----------
     people: [{ k: key, name, c: colour, me: bool }] in Ladder order. set() reorders and slides each kid to their new step. */
  function ladder(ol, people) {
    function li(p) { return '<li class="lad__step' + (p.me ? ' is-me' : '') + '" data-k="' + esc(p.k) + '"><span class="lad__n"></span><b class="kid" style="--c:' + esc(p.c) + '">' + esc(p.name.charAt(0)) + '</b><em>' + esc(p.name) + '</em></li>'; }
    ol.innerHTML = people.map(li).join('');
    /* data-step places a kid in the room version (.lad--room): step 1 at the front, the room widening behind */
    function number() { $$('.lad__step', ol).forEach(function (el, i) { $('.lad__n', el).textContent = num(i + 1); el.setAttribute('data-step', i + 1); }); }
    number();
    return {
      set: function (keys) {
        var items = $$('.lad__step', ol), before = {};
        items.forEach(function (el) { var r = el.getBoundingClientRect(); before[el.getAttribute('data-k')] = [r.left, r.top]; });
        keys.forEach(function (k) { var el = $('[data-k="' + k + '"]', ol); if (el) ol.appendChild(el); });
        number();
        if (RM) return;
        items.forEach(function (el) {
          var r = el.getBoundingClientRect(), b = before[el.getAttribute('data-k')], dx = b[0] - r.left, dy = b[1] - r.top;
          if (!dx && !dy) return;
          el.style.transition = 'none'; el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; el.offsetWidth;
          el.style.transition = ''; el.style.transform = '';
        });
      },
      stepOf: function (k) { return $$('.lad__step', ol).map(function (el) { return el.getAttribute('data-k'); }).indexOf(k) + 1; },
    };
  }

  /* ---------- 1. the playable sample round: Take a stand, Give your reason, Sparks, a Face-off ---------- */
  function playRound(cfg) {
    var play = $('#play');
    if (!play) return;
    var SC = cfg.scoring, FULL = SC.faceoffAt || SC.meterFull, BOTH = SC.reason + SC.example;
    var sparks = function (n) { return n === 1 ? L('1 ⚡ Spark') : L('{n} ⚡ Sparks', { n: num(n) }); };
    var SIDES = ['Yes', 'No', 'It depends'];
    var REASONS = {
      Yes: { weak: L('Because it’s boring.'), mid: L('Because kids need time to play.'), strong: L('Kids need time to play. For example, my brother has no time for football after homework.') },
      No: { weak: L('Because teachers say so.'), mid: L('Because it helps you remember.'), strong: L('It helps you remember. For example, my times tables got faster when I practised.') },
      'It depends': { weak: L('Because I don’t know.'), mid: L('Because a little helps but a lot is too much.'), strong: L('A little helps, like spelling practice. But three hours a night is too much for anyone.') }
    };
    var SQUAD = [{ k: 'kavya', name: 'Kavya', c: '#8ee05a' }, { k: 'aiko', name: 'Aiko', c: '#c9a7ff' }, { k: 'hugo', name: 'Hugo', c: '#7fb2ff' }, { k: 'me', name: L('You'), c: '#ff8fb8', me: true }, { k: 'bea', name: 'Bea', c: '#ffd23f' }, { k: 'tariq', name: 'Tariq', c: '#ffa36b' }];
    var START = SQUAD.map(function (p) { return p.k; }), UP = ['kavya', 'aiko', 'me', 'hugo', 'bea', 'tariq'];
    var say = $('#play-say'), opts = $('#play-opts'), step = $('#play-step'), fl = $('#play-flick'), pts = $('#play-pts');
    var big = $('#play-flick-big'), room = $('.room', play), toast = $('#play-toast');
    var lad = ladder($('#play-lad'), SQUAD);
    pips($('.dock .meter', play), FULL, pts);
    var bars = $$('.dock .meter i', play);
    var side, meter = 0, tries = 0, timer = null;
    function setMeter(n) { meter = Math.min(FULL, n); bars.forEach(function (p, i) { p.classList.toggle('on', i < meter); }); pts.textContent = L('{n}/{max}', { n: num(meter), max: num(FULL) }); }
    function talk(pose, html) { flick(fl, pose); say.innerHTML = html; if (big) { flick(big, pose); big.classList.remove('pop'); big.offsetWidth; big.classList.add('pop'); } }
    function opt(v, label, cls) { return '<button type="button" class="opt' + (cls ? ' ' + cls : '') + '" data-v="' + esc(v) + '"><span>' + esc(label) + '</span></button>'; }
    function lowerFirst(s) { return s.charAt(0).toLocaleLowerCase(Fl.i18n.locale) + s.slice(1); }
    function shuffle(a) { return a.map(function (x) { return [Math.random(), x]; }).sort(function (p, q) { return p[0] - q[0]; }).map(function (p) { return p[1]; }); }
    function start() {
      clearTimeout(timer); side = null; tries = 0; setMeter(0); lad.set(START);
      step.textContent = L('Round 1 · Take a stand');
      talk('idle', L('Hi! I’m <b>Flick</b>. Good reasons earn <b>⚡ Sparks</b>. Reach {sparks} and you can go into a Face-off. First, take a stand: should homework be banned?', { sparks: sparks(FULL) }));
      opts.innerHTML = '<span class="k">' + esc(L('Your stand')) + '</span><div class="row3">' + SIDES.map(function (x) { return opt(x, L(x), 'center'); }).join('') + '</div>';
    }
    function ask() {
      step.textContent = L('Round 2 · Give your reason');
      var r = REASONS[side];
      var list = meter === 0 ? shuffle([['weak', r.weak], ['mid', r.mid], ['strong', r.strong]]) : [['strong', r.strong]];
      opts.innerHTML = '<span class="k">' + esc(meter === 0 ? L('Pick your reason') : L('Add a real example')) + '</span>' + list.map(function (x) { return opt(x[0], L('{side}, {reason}', { side: L(side), reason: lowerFirst(x[1]) })); }).join('');
    }
    function faceoff() {
      step.textContent = L('Round 3 · Face-off');
      talk('wonder', L('Reason <b>+{reason} ⚡</b>, example <b>+{example} ⚡</b>: that’s {sparks}! Hugo reached {sparks} on the other side, so it’s a <b>Face-off</b>. The squad is voting…', { reason: num(SC.reason), example: num(SC.example), sparks: sparks(BOTH) }));
      opts.innerHTML = '<span class="k">' + esc(L('The squad votes')) + '</span><div class="votes" aria-hidden="true"><i style="--c:#8ee05a"></i><i style="--c:#c9a7ff"></i><i style="--c:#ffd23f"></i></div>';
      timer = setTimeout(climb, RM ? 0 : 1400);
    }
    function climb() {
      step.textContent = L('You won the Face-off!');
      lad.set(UP);
      confetti($('.burst', room), 50);
      toast.textContent = L('↑ Step {n}!', { n: num(lad.stepOf('me')) });
      toast.classList.add('show'); setTimeout(function () { toast.classList.remove('show'); }, 1800);
      talk('cheer', L('The squad picked your reason, so you <b>move up a step on the Ladder</b>. In a real session, Catch Flick and Rethink come next.'));
      opts.innerHTML = '<span class="k">' + esc(L('Like it?')) + '</span><div class="cta-row"><a class="opt go" href="onboarding/">' + esc(L('Start free trial')) + '</a>' + opt('again', L('Play again'), 'center') + '</div>';
    }
    opts.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]'); if (!b) return;
      var v = b.getAttribute('data-v');
      if (v === 'again') return start();
      if (!side) { side = v; talk('idle', L('<b>{side}</b>, nice. Taking a stand earns no Sparks. <b>Your reason does.</b> Why?', { side: esc(L(v)) })); return ask(); }
      if (v === 'weak') {
        tries++; b.classList.add('is-weak'); b.disabled = true;
        talk('think', side === 'No' ? L('“Teachers say so” tells us who said it, not <b>why</b>. It earns no Sparks. Try another!') : L('That’s a feeling. Feelings are OK, but they don’t earn Sparks. <b>Try another!</b>'));
        return;
      }
      if (v === 'mid') { award(SC.reason); setMeter(SC.reason); talk(tries ? 'wink' : 'idle', L('That’s a reason: <b>+{sparks}</b>. What makes you sure? Add a real example.', { sparks: sparks(SC.reason) })); return ask(); }
      if (v === 'strong') { award(meter === 0 ? BOTH : SC.example); setMeter(FULL); return faceoff(); }
    });
    start();
  }

  /* ---------- 2. how many Sparks does each reason earn ---------- */
  function flipCards(cfg) {
    var spot = $('#spot');
    if (!spot) return;
    var SC = cfg.scoring;
    var sfl = $('.fl-holder', spot), ssay = $('.spot__say', spot), flips = $$('.flip', spot);
    var CALL = [
      L('An opinion is fine, it just earns no Sparks. Try the next one.'),
      L('A reason! That’s +{n} ⚡. Now look at the last one.', { n: num(SC.reason) }),
      L('A real example on top: +{n} ⚡ in all. Reasons like that win Face-offs.', { n: num(SC.reason + SC.example) })
    ];
    flick(sfl, 'think');
    flips.forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.classList.contains('is-on')) return;
        b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true');
        var lvl = +b.getAttribute('data-lvl');
        var left = flips.filter(function (x) { return !x.classList.contains('is-on'); }).length;
        if (!left) {
          flick(sfl, 'cheer'); confetti(spot, 30);
          ssay.innerHTML = L('That’s Flick’s rule in every round: <b>a reason +{reason} ⚡, a real example +{example} ⚡.</b> Opinions are welcome, they just don’t earn Sparks.', { reason: num(SC.reason), example: num(SC.example) });
          if (!spot.dataset.paid) { spot.dataset.paid = 1; award(SC.example); }
        } else { flick(sfl, lvl ? 'idle' : 'think'); ssay.textContent = CALL[lvl]; }
      });
    });
  }

  /* ---------- 3. the Season: one child's answer and Ladder step over 12 weeks ---------- */
  /* ---------- the Season track: one child's answer at four weeks of a Season (js/flicky/season-stops.js). When it
     scrolls into view Flick hops from stop to stop and each card lights up; with reduced motion all show at once. */
  function seasonTrack(cfg) {
    var box = $('[data-season-track]'), ol = box && $('[data-season-stops]', box), stops = Fl.seasonStops || [];
    if (!ol || !stops.length) return;
    var W = (cfg.season && cfg.season.weeks) || 12;
    ol.innerHTML = stops.map(function (s, i) {
      var w = s.at(W), last = i === stops.length - 1;
      return '<li class="st__stop"><span class="st__wk">' + L('Week {n}', { n: num(w) }) + (last ? ' <small>' + L('· the finale') + '</small>' : '') + '</span>' +
        '<q>' + esc(L(s.q)) + '</q><span class="st__what">' + L(s.what, { step: num(s.step) }) + '</span>' +
        '<span class="st__bar">' + L('Logic') + ' <i style="--w:' + s.logic + '%"></i> ' + num(s.logic) + '</span></li>';
    }).join('');
    var cards = $$('.st__stop', ol), n = cards.length;
    function go(k) {   /* Flick on stop k (0..n-1), the stops up to k lit */
      box.style.setProperty('--at', k / (n - 1));
      cards.forEach(function (c, i) { c.classList.toggle('is-on', i <= k); });
      box.classList.toggle('is-final', k === n - 1);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) { go(n - 1); return; }
    go(0);
    /* phones: the cards stack and the list is taller than the screen, so each card lights as it scrolls into view */
    if (matchMedia('(max-width: 820px)').matches) {
      var ioc = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { go(Math.max(cards.indexOf(e.target), cards.filter(function (c) { return c.classList.contains('is-on'); }).length - 1)); ioc.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -25% 0px' });
      cards.forEach(function (c) { ioc.observe(c); });
      return;
    }
    var io = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      io.disconnect();
      var k = 0, t = setInterval(function () { k++; go(k); if (k >= n - 1) clearInterval(t); }, 750);
    }, { threshold: .45 });
    io.observe(box);
  }

  function weeks(cfg) {
    var wk = $('#weeks');
    if (!wk) return;
    var W = (cfg.season && cfg.season.weeks) || 12;
    /* Level names come from config.levels (the names children see in the app), level n = levels[n - 1]. */
    var names = (cfg && cfg.levels) || [];
    var lvl = function (n) { var nm = names[Math.min(names.length, n) - 1]; return nm ? L('Level {n} · {name}', { n: num(n), name: L(nm) }) : L('Level {n}', { n: num(n) }); };
    /* marketing copy: one made-up child's answer as it grows over a Season; at = her step on the Ladder */
    var STOPS = [
      { w: 1, at: 6, lvl: lvl(1), q: L('Homework should be banned because it’s boring.'), tags: [[L('An opinion'), 1], [L('No reason yet'), 1]], logic: 31, character: 38 },
      { w: Math.round(W / 3), at: 4, lvl: lvl(3), q: L('Homework should be banned because kids need time to play.'), tags: [[L('A reason'), 0]], logic: 46, character: 52 },
      { w: Math.round(W * 2 / 3), at: 2, lvl: lvl(4), q: L('Too much homework is bad. For example, my brother has no time for football.'), tags: [[L('A reason'), 0], [L('A real example'), 0]], logic: 61, character: 64 },
      { w: W, at: 1, lvl: lvl(5), q: L('Some homework helps, like my times tables. But too much takes time from sport, so I’d limit it.'), tags: [[L('A reason'), 0], [L('A real example'), 0], [L('Both sides'), 0]], logic: 74, character: 79 }
    ];
    var SAY = [
      L('Week {n}: near the bottom of the Ladder. Opinions don’t earn Sparks yet.', { n: num(STOPS[0].w) }),
      L('Week {n}: a real reason. Up to step {step}!', { n: num(STOPS[1].w), step: num(STOPS[1].at) }),
      L('Week {n}: reasons with examples. Step {step}!', { n: num(STOPS[2].w), step: num(STOPS[2].at) }),
      L('Week {n}: both sides, fairly. Top of the Ladder, and off to the finale!', { n: num(STOPS[3].w) })
    ];
    var range = $('input', wk), ticks = $$('.slider__ticks button', wk);
    ticks.forEach(function (b, j) { b.textContent = L('Week {n}', { n: num(STOPS[j].w) }); });
    var climbEl = $('#climb'), cfl = climbEl && $('.climb__flick', climbEl), csay = climbEl && $('.climb__say', climbEl), lastPose = '';
    var OTHERS = [{ k: 'kavya', name: 'Kavya', c: '#8ee05a' }, { k: 'aiko', name: 'Aiko', c: '#c9a7ff' }, { k: 'hugo', name: 'Hugo', c: '#7fb2ff' }, { k: 'bea', name: 'Bea', c: '#ffd23f' }, { k: 'tariq', name: 'Tariq', c: '#ffa36b' }];
    var MAYA = { k: 'maya', name: 'Maya', c: '#ff8fb8', me: true };
    var order = function (at) { var keys = OTHERS.map(function (p) { return p.k; }); keys.splice(at - 1, 0, 'maya'); return keys; };
    var lad = climbEl && ladder($('#season-lad', climbEl), OTHERS.concat([MAYA]));
    function moveStep(i) {
      if (!lad) return;
      lad.set(order(STOPS[i].at));
      csay.textContent = SAY[i];
      var pose = i === 3 ? 'cheer' : i === 0 ? 'think' : 'idle';
      if (pose !== lastPose) { flick(cfl, pose); lastPose = pose; }
      if (i === 3 && climbEl.dataset.cheered !== '1') { climbEl.dataset.cheered = '1'; confetti(climbEl, 24); }
      if (i !== 3) climbEl.dataset.cheered = '0';
    }
    function count(el, to) {
      var from = parseInt(el.textContent, 10) || 0; if (RM) { el.textContent = num(to); return; }
      var t0 = performance.now();
      (function f(t) { var k = Math.min(1, (t - t0) / 500); el.textContent = num(Math.round(from + (to - from) * k)); if (k < 1) requestAnimationFrame(f); })(t0);
    }
    function show(i) {
      var s = STOPS[i];
      $('.weeks__wk', wk).textContent = L('Week {n}', { n: num(s.w) });
      $('.weeks__lvl', wk).textContent = s.lvl;
      $('q', wk).textContent = s.q;
      $('.tags', wk).innerHTML = s.tags.map(function (t) { return '<span' + (t[1] ? ' class="no"' : '') + '>' + esc(t[0]) + '</span>'; }).join('');
      count($('#sc-logic'), s.logic); count($('#sc-char'), s.character);
      $('#bar-logic').style.width = s.logic + '%'; $('#bar-char').style.width = s.character + '%';
      range.value = i; range.setAttribute('aria-valuetext', L('Week {n}', { n: num(s.w) }));
      moveStep(i);
      ticks.forEach(function (b, j) { b.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
    }
    function maybePay(i) { if (i === 3 && !wk.dataset.paid) { wk.dataset.paid = 1; award(1); } }
    range.addEventListener('input', function () { show(+range.value); maybePay(+range.value); });
    ticks.forEach(function (b, j) { b.addEventListener('click', function () { show(j); maybePay(j); }); });
    show(0);
    /* nudge: the first time it comes on screen, it plays through once so people see it moves */
    if ('IntersectionObserver' in window && !RM) {
      var io = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return; io.disconnect();
        var i = 0, t = setInterval(function () { i++; if (i > 3 || wk.dataset.touched) { clearInterval(t); return; } show(i); }, 1100);
      }, { threshold: .6 });
      io.observe(wk);
      ['pointerdown', 'keydown'].forEach(function (ev) { wk.addEventListener(ev, function () { wk.dataset.touched = 1; }); });
    }
  }

  /* ---------- 3b. lists from config: the Character points and the badges ---------- */
  function lists(cfg) {
    var cp = $('#char-points'), bd = $('#badges');
    var points = (cfg.character && cfg.character.points) || [];
    if (cp) cp.innerHTML = points.map(function (p) { return '<li><b>' + esc(L(p.name)) + '</b> ' + esc(L(p.means)) + '</li>'; }).join('');
    if (bd) bd.innerHTML = (cfg.badges || []).map(function (b) { return '<li><span aria-hidden="true">' + esc(b.em || '') + '</span> ' + esc(L(b.name)) + '</li>'; }).join('');
    /* the Season board: badge stickers take the config's emoji and name; block labels follow the language */
    $$('#season [data-badge]').forEach(function (t) {
      var b = (cfg.badges || []).filter(function (x) { return x.id === t.getAttribute('data-badge'); })[0];
      if (b) { if (b.em) $('span', t).textContent = b.em; $('i', t).textContent = L(b.name); }
    });
    $$('#season [data-weeks]').forEach(function (t) { var w = t.getAttribute('data-weeks').split(','); t.textContent = L('Weeks {a}–{b}', { a: num(+w[0]), b: num(+w[1]) }); });
  }

  /* ---------- 3c. the problem section: three sourced figures ----------
     Each card is one plain sentence with its figure in bold ({fig}), a small picture of the figure, one line on what
     Flicky does about it, and its source. Two sets: the default (US and UK research) and the Gulf set, shown to Arabic
     readers and to visitors whose time zone is in the Gulf (config.home.problemRegions). The Gulf set leads with the OECD
     2025 student survey figures on how 15-year-olds use AI (the exception in CLAUDE.md §3). No regional figure
     exists yet on checking AI answers, so the Gulf set keeps the UK and US ones for that.
     Config: config.home.problemSets = { default: [...], gulf: [...] } (or the older config.home.problemStats array for
     the default set). Figures checked 11 Dec 2026 on each publisher's own page. tests/unit/home.test.js checks the domains.
     pic: { people: n, of: total } draws figures; { bar: percent, more: true } a bar that runs on past the figure;
     { bar: percent, under: true } a bar that stops short of the "half" mark. */
  var FL_HOW = 'Flicky trains one habit: <b>“how do you know?”</b>';
  var FL_BECAUSE = 'In Flicky, no answer counts without a <b>“because”</b>.';
  /* three worrying facts, in order: AI gets things wrong, few kids check, and some trust it with serious things
     (Hassan, 11 Dec 2026: at least three boxes, and they should sound concerning). Checked 11 Dec 2026 on each
     publisher's own page. The Gulf set swaps the third for the OECD figure on how often Saudi 15-year-olds use AI. */
  var EBU = { id: 'ebu-news', c: '#ff8fb8', pic: { bar: 45 }, figure: '45%',
    say: '{fig} of AI chatbot answers about the news had at least one serious problem.',
    flick: 'In <b>Catch Flick</b>, kids hunt for the mistake Flick hid.',
    source: 'EBU and BBC', year: 2025, url: 'https://www.ebu.ch/news/2025/10/ai-s-systemic-distortion-of-news-is-consistent-across-languages-and-territories-international-study-by-public-service-broadcaste' };
  var NLT = { id: 'nlt-check', c: '#ffc93c', pic: { bar: 46, under: true }, figure: 'Fewer than half',
    say: '{fig} of UK teens aged 13–18 who use AI say they check its answers.',
    flick: FL_HOW,
    source: 'National Literacy Trust', year: 2025, url: 'https://literacytrust.org.uk/research-services/research-reports/young-people-and-teachers-use-of-generative-ai-to-support-literacy-in-2025/' };
  var CSM = { id: 'csm-serious', c: '#7fb2ff', pic: { people: 1, of: 3 }, figure: '1 in 3',
    say: '{fig} US teens aged 13–17 who use AI companions have taken serious matters to AI instead of a real person.',
    flick: 'In Flicky, big questions go to a squad of <b>real kids</b>.',
    source: 'Common Sense Media', year: 2025, url: 'https://about.commonsensemedia.org/press-room/press-releases/nearly-3-in-4-teens-have-used-ai-companions-new-national-survey-finds' };
  var PROBLEM_STATS = [EBU, NLT, CSM];
  var PROBLEM_GULF = [
    { id: 'oecd-sa-weekly', c: '#7fb2ff', pic: { bar: 54 }, figure: '54%',
      say: '{fig} of 15-year-olds in Saudi Arabia use AI chatbots to help them learn at least once a week.', flick: FL_BECAUSE,
      source: 'OECD', year: 2026, url: 'https://www.oecd.org/en/publications/pisa-2025-results-volume-i-country-notes_2d4ff9ea-en/saudi-arabia_5948545b-en.html' },
    EBU, NLT
  ];
  var PROBLEM_REGIONS = { gulf: { langs: ['ar'], timeZones: ['Asia/Dubai', 'Asia/Riyadh', 'Asia/Qatar', 'Asia/Bahrain', 'Asia/Kuwait', 'Asia/Muscat'] } };
  /* which set this visitor sees: a region whose language or time zone matches, else the default */
  function problemRegion(regions, lang, tz) {
    for (var r in regions) {
      var g = regions[r] || {};
      if ((g.langs || []).indexOf(lang) > -1 || (g.timeZones || []).indexOf(tz) > -1) return r;
    }
    return 'default';
  }
  var zone = function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
  function statPic(p, c) {
    if (!p) return '';
    if (p.people) {
      var kid = function (on) { return '<svg viewBox="0 0 26 36"><circle cx="13" cy="8" r="6.5" fill="' + (on ? c : '#ece6d4') + '" stroke="#172140" stroke-width="2"/><path d="M2.5 34v-6a10.5 10.5 0 0 1 21 0v6z" fill="' + (on ? c : '#ece6d4') + '" stroke="#172140" stroke-width="2" stroke-linejoin="round"/></svg>'; };
      var out = ''; for (var i = 0; i < p.of; i++) out += kid(i < p.people);
      return '<span class="pstat__pic' + (p.of > 4 ? ' is-many' : '') + '" aria-hidden="true">' + out + '</span>';
    }
    var pct = Math.max(0, Math.min(100, +p.bar || 0));
    return '<span class="pstat__pic pstat__bar' + (p.more || p.under ? ' is-fuzzy' : '') + '" aria-hidden="true"><i style="width:' + pct + '%"></i>' +
      (p.under ? '<b></b><em>' + esc(L('half')) + '</em>' : '') + '</span>';
  }
  /* only <b> survives from the copy; everything else is escaped */
  var bold = function (t) { return esc(t).replace(/&lt;(\/?)b&gt;/g, '<$1b>'); };
  function problem(cfg, opts) {
    var ul = $('#problem-stats'), src = $('#problem-sources');
    if (!ul) return;
    var home = (cfg && cfg.home) || {};
    var sets = home.problemSets || { default: home.problemStats || PROBLEM_STATS, gulf: PROBLEM_GULF };
    var region = problemRegion(home.problemRegions || PROBLEM_REGIONS, Fl.i18n.lang, opts && 'tz' in opts ? opts.tz : zone());
    var stats = sets[region] || sets.default || PROBLEM_STATS;
    /* config.home.problemPick (indexes into the set) can show fewer; by default every figure in the set shows */
    var pick = home.problemPick || null;
    if (pick) stats = pick.map(function (k) { return stats[k]; }).filter(Boolean);
    ul.setAttribute('data-region', region);
    var year = function (y) { return fmt.number(y, { useGrouping: false }); };
    var safeUrl = function (u) { return /^https:\/\//.test(u || '') ? u : '#'; };
    ul.innerHTML = stats.map(function (s) {
      var c = s.c || '#ffc93c';
      var say = s.say ? esc(L(s.say)).replace('{fig}', '<b class="pstat__fig">' + esc(L(s.figure)) + '</b>')
        : '<b class="pstat__fig">' + esc(L(s.figure)) + '</b> ' + esc(L(s.text || ''));
      /* only the source is a link (Hassan, 12 Dec 2026); the card itself is not clickable */
      return '<li class="pstat" style="--c:' + esc(c) + '"><div class="pstat__a">' +
        '<span class="pstat__top">' + statPic(s.pic, c) + '<span class="pstat__say">' + say + '</span></span>' +
        (s.flick ? '<span class="pstat__fl">' + bold(L(s.flick)) + '</span>' : '') +
        '<a class="pstat__src" href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener">' + esc(L('{source}, {year}', { source: L(s.source), year: year(s.year) })) +
        ' <span aria-hidden="true">↗</span><span class="sr-only"> ' + esc(L('(opens in a new tab)')) + '</span></a></div></li>';
    }).join('');
    if (src) {
      var seen = {}, list = [];
      stats.forEach(function (s) { var k = s.source + '|' + s.year; if (seen[k]) return; seen[k] = 1; list.push(L('{source} ({year})', { source: L(s.source), year: year(s.year) })); });
      src.textContent = L('Sources: {list}.', { list: list.join(L('; ')) });
    }
  }

  /* ---------- 4. Flick around the page ---------- */
  function flickAround() {
    $$('[data-flick-pose]').forEach(function (el) { flick(el, el.getAttribute('data-flick-pose')); });
    var peek = $('.peek--session');
    if (peek && 'IntersectionObserver' in window) {
      var po = new IntersectionObserver(function (es) { peek.classList.toggle('is-in', es[0].isIntersecting); }, { threshold: .35 });
      po.observe($('#session'));
    }
    var cta = $('.closing__cta');
    if (cta) {
      var cheerOn = function () { cta.classList.add('is-cheer'); }, cheerOff = function () { cta.classList.remove('is-cheer'); };
      $$('.btn--primary, .recap__btn', cta).forEach(function (el) {
        ['mouseenter', 'focus'].forEach(function (e) { el.addEventListener(e, cheerOn); });
        ['mouseleave', 'blur'].forEach(function (e) { el.addEventListener(e, cheerOff); });
      });
      var perch = $('.perch', cta), yy = $('.fword__y', cta);
      var place = function () { if (perch && yy) perch.style.left = (yy.offsetLeft + yy.offsetWidth / 2 - perch.offsetWidth / 2) + 'px'; };
      place(); window.addEventListener('resize', place); if (document.fonts) document.fonts.ready.then(place);
    }
  }

  /* ---------- 5. round cards: the scenes play on their own (Hassan, 11 Dec 2026) ----------
     Wider screens: while the row is on screen, each round's scene plays in turn, 1 to 5, then round again, so one
     card moves at a time. Hovering or focusing a card plays it too. Phones: the scroll carousel below.
     With reduced motion nothing plays by itself. */
  function roundCards() {
    sessionCarousel();
    var steps = $$('#session .mo-pc__step');
    if (!steps.length || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var phone = matchMedia('(max-width: 640px)'), k = -1, timer = null, seen = false;
    function next() {
      if (phone.matches || !seen) return;
      steps.forEach(function (s) { s.classList.toggle('is-auto', false); });
      k = (k + 1) % steps.length;
      void steps[k].offsetWidth;            // restart its animations
      steps[k].classList.toggle('is-auto', true);
    }
    function run(on) {
      clearInterval(timer); timer = null;
      if (on && !phone.matches) { next(); timer = setInterval(next, 3600); }
      else if (!phone.matches) steps.forEach(function (s) { s.classList.toggle('is-auto', false); });
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { seen = es[0].isIntersecting; run(seen); }, { threshold: .35 }).observe($('#session .mo-pc__steps'));
    } else { seen = true; run(true); }
  }

  /* ---------- 5b. phones: the five rounds as a carousel that moves on page scroll ----------
     The block sticks under the nav; each stretch of scroll (STEP px) brings in the next round, which plays.
     With reduced motion it stays a swipe carousel. Dots jump to a round. */
  function sessionCarousel() {
    var sec = $('#session'), ol = sec && $('.mo-pc__steps', sec);
    if (!ol || !window.matchMedia) return;
    var steps = $$('.mo-pc__step', ol), n = steps.length, wrap = $('.mo-pc__grid', sec), text = $('.mo-pc__text', sec);
    var phone = matchMedia('(max-width: 640px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
    var dots = document.createElement('div'); dots.className = 'car-dots';
    dots.innerHTML = steps.map(function (s, i) { return '<button type="button" aria-label="' + (i + 1) + '"></button>'; }).join('');
    ol.after(dots);
    var STEP = 0, idx = -1, on = false;
    function gap() { return parseFloat(getComputedStyle(ol).columnGap) || 14; }
    function show(i) {
      if (i === idx) return; idx = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); s.classList.toggle('is-auto', k === i); });
      $$('button', dots).forEach(function (b, k) { b.setAttribute('aria-current', k === i); });
      var w = steps[0].getBoundingClientRect().width + gap();
      var dir = steps[1] && steps[1].offsetLeft < steps[0].offsetLeft ? 1 : -1; // RTL lays the cards out leftwards
      sec.style.setProperty('--car-x', dir * i * w + 'px');
    }
    function carTop() { return parseFloat(sec.style.getPropertyValue('--car-top')) || 72; }
    function tick() {
      if (!on) return;
      var p = (carTop() - wrap.getBoundingClientRect().top) / STEP;
      show(Math.max(0, Math.min(n - 1, Math.floor(p + .35))));
    }
    function setup() {
      on = phone.matches && !still.matches;
      sec.classList.toggle('is-pinned', on);
      wrap.style.minHeight = '';
      if (!on) { sec.style.removeProperty('--car-x'); steps.forEach(function (s) { s.classList.remove('is-on'); }); idx = -1; return; }
      var nav = $('header.nav'), navH = nav ? nav.getBoundingClientRect().height : 64, h = text.getBoundingClientRect().height;
      sec.style.setProperty('--car-top', Math.max(navH + 8, (innerHeight - h) / 2 + navH / 2) + 'px');
      STEP = Math.max(220, innerHeight * .45);
      wrap.style.minHeight = (h + STEP * (n - 1) + 40) + 'px';
      idx = -1; tick();
    }
    $$('button', dots).forEach(function (b, k) {
      b.addEventListener('click', function () {
        if (!on) { steps[k].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); return; }
        scrollTo({ top: scrollY + wrap.getBoundingClientRect().top - carTop() + k * STEP + 2, behavior: 'smooth' });
      });
    });
    ol.addEventListener('scroll', function () {
      if (on) return;
      var w = steps[0].getBoundingClientRect().width + gap(), k = Math.round(Math.abs(ol.scrollLeft) / w);
      $$('button', dots).forEach(function (b, j) { b.setAttribute('aria-current', j === k); });
    }, { passive: true });
    addEventListener('scroll', function () { requestAnimationFrame(tick); }, { passive: true });
    addEventListener('resize', setup);
    setup();
    if (!on) $$('button', dots)[0].setAttribute('aria-current', 'true');
  }

  /* ---------- 6. parents | safety | schools ---------- */
  function whoTabs() {
    var tabs = $$('.who-tabs [role="tab"]');
    function pick(t, focus) {
      tabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; });
      if (focus) t.focus();
    }
    /* #for-kids, #for-parents, #safety and #for-schools (the menu's links, from any page) open their tab in #who */
    function fromHash() {
      var h = decodeURIComponent(location.hash.slice(1)), t = h && tabs.filter(function (x) { return x.getAttribute('data-hash') === h; })[0];
      if (!t) return;
      pick(t);
      var sec = $('#who'); if (sec) requestAnimationFrame(function () { sec.scrollIntoView({ block: 'start' }); });
    }
    addEventListener('hashchange', fromHash);
    fromHash();
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { pick(t); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var fwd = (e.key === 'ArrowRight') !== RTL;   /* in right-to-left the next tab is to the left */
        pick(tabs[(i + (fwd ? 1 : tabs.length - 1)) % tabs.length], true);
      });
    });
  }

  /* ---------- the kit modules, after the page is translated ---------- */
  function loadKit() {
    var mods = ['assets/system.js', 'assets/motion/motion.js', 'assets/layout/layout.js'];
    return mods.reduce(function (p, m) {
      return p.then(function () { return import(new URL(m, document.baseURI).href); }).catch(function (e) { console.warn('[home] could not load', m, e); });
    }, Promise.resolve()).then(function () {
      /* system.js labels the phone menu's expand buttons in English */
      $$('.nav__expand').forEach(function (b) {
        var w = b.closest('.nav__item'), l = w && $('.nav__link', w);
        if (l) b.setAttribute('aria-label', L('Show {label} links', { label: l.textContent.trim() }));
      });
    });
  }

  Fl.home = { texts: texts, fill: fill, problem: problem, PROBLEM_STATS: PROBLEM_STATS, PROBLEM_GULF: PROBLEM_GULF, PROBLEM_REGIONS: PROBLEM_REGIONS, problemRegion: problemRegion };

  paint();
  flickAround();
  whoTabs();
  roundCards();
  Fl.boot({ app: 'home' }).then(function (r) {
    fill(r.config);
    pips($('.s2__meter'), r.config.scoring.reason + r.config.scoring.example, $('.s2__meter b'));
    playRound(r.config);
    flipCards(r.config);
    weeks(r.config);
    seasonTrack(r.config);
    lists(r.config);
    problem(r.config);
    document.querySelectorAll('#session .car-dots button').forEach(function (b, i) { b.setAttribute('aria-label', L('Round {n}', { n: num(i + 1) })); }); // labels again once the language has loaded
  }).catch(function (err) {
    console.error('[home] boot failed', err);
    problem(null); // the figures still show, from the defaults, in English
    var say = $('#play-say'); if (say) say.textContent = Fl.errorText(err);
  }).then(loadKit);
})();
