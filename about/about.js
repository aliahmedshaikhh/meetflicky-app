/* The about pages (safety, privacy, terms, cookies, schools, facilitate). A plain script, not a module.

   1. Flicky.boot({ app: 'about' }) loads config and i18n/<lang>/about.js, and translates the static text
      (elements marked data-i18n / data-i18n-attr).
   2. fill() writes every sentence that holds a number from config (ages, squad sizes, minutes, prices, trial terms,
      retention days, policy version, facilitator pay…) into the elements marked data-config="<key>".
      Nothing in the HTML holds those numbers.
   3. Flick appears in the logo and on the footer wordmark, and the kit's assets/system.js runs the phone menu. */
(function () {
  'use strict';
  var Fl = window.Flicky;
  var L = Fl.L, fmt = Fl.i18n.fmt;
  var POSES = window.FLICK || {};
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var esc = Fl.esc;
  var num = function (n) { return fmt.number(n); };
  /* "14, 30 or 61": a list of choices */
  var orList = function (a) { try { return new Intl.ListFormat(Fl.i18n.locale, { type: 'disjunction' }).format(a); } catch (e) { return a.join(', '); } };
  var li = function (a) { return a.map(function (s) { return '<li>' + s + '</li>'; }).join(''); };
  var day = function (iso) { var p = String(iso).split('-'); return fmt.date(new Date(+p[0], +p[1] - 1, +p[2]), { day: 'numeric', month: 'long', year: 'numeric' }); };

  /* ---------- every config sentence on the six pages ---------- */
  function texts(cfg) {
    var plans = Object.keys(cfg.plans).map(function (k) { return cfg.plans[k]; });
    var playground = cfg.plans.playground, squadlive = cfg.plans.squadlive;
    var tr = cfg.trial, ret = cfg.retention, lim = cfg.limits;
    var mins = cfg.ageBands.map(function (b) { return b.min; }), maxs = cfg.ageBands.map(function (b) { return b.max; });
    var ages = L('{min}–{max}', { min: num(Math.min.apply(null, mins)), max: num(Math.max.apply(null, maxs)) });
    var bands = fmt.list(cfg.ageBands.map(function (b) { return L('{min}–{max}', { min: num(b.min), max: num(b.max) }); }));
    var sizes = plans.map(function (p) { return p.squadMax; });
    var sMin = Math.min.apply(null, sizes), sMax = Math.max.apply(null, sizes);
    var squadSize = sMin === sMax ? num(sMin) : L('{min}–{max}', { min: num(sMin), max: num(sMax) });
    var minutes = orList(plans.map(function (p) { return p.minutes; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; }).map(num));
    var freq = function (n) { return n === 1 ? L('once a week') : n === 2 ? L('twice a week') : L('{n} times a week', { n: num(n) }); };
    var Freq = function (n) { return n === 1 ? L('Once a week') : n === 2 ? L('Twice a week') : L('{n} times a week', { n: num(n) }); };
    var days = function (n) { return n === 1 ? L('1 day') : L('{n} days', { n: num(n) }); };
    var planName = function (p) { return esc(L(p.name)); };
    var pay = cfg.payouts && cfg.payouts.perSession;
    var cur = cfg.currency || 'USD';
    var con = cfg.consent, pv = cfg.privacy, rf = cfg.refunds;
    var sc = cfg.scoring || {};
    var sparks = function (n) { return n === 1 ? L('1 ⚡ Spark') : L('{n} ⚡ Sparks', { n: num(n) }); };
    var W = (cfg.season && cfg.season.weeks) || 12, perWeek = (squadlive && squadlive.perWeek) || (playground && playground.perWeek) || 2;
    var fl = cfg.flick, fhItem = fl && fl.rubric && fl.rubric.filter(function (r) { return r.id === 'fairHearing'; })[0];
    var t = {
      /* footer (the same sentences as the homepage's) */
      'trial-terms': (function () {
        var terms = [tr.days === 1 ? L('1 free day') : L('{n} free days', { n: num(tr.days) })];
        if (!tr.cardRequired) terms.push(L('no card needed'));
        if (!tr.autoRenew) terms.push(L('nothing renews by itself'));
        return L('{terms}.', { terms: terms.join(L(', ')) });
      })(),
      'footer-lede': L('A live thinking club for kids {ages}.', { ages: ages }),
      /* the header's menu (the same sentence as the homepage's) */
      'menu-session': L('A live session<span>Five rounds, {minutes} minutes</span>', { minutes: minutes }),
      'menu-season': L('The Season<span>{n} weeks, the Ladder, a finale</span>', { n: num(W) }),
      'menu-report': L('The {day} report<span>One short read a week</span>', { day: fmt.date(new Date(2024, 0, 7 + (cfg.season && cfg.season.reportDay != null ? cfg.season.reportDay : 6)), { weekday: 'long' }) }),

      /* safety */
      'safety-squads': L('Each child joins a small squad of {size} children of a similar age ({bands}). The same squad meets every week, so the faces stay familiar.', { size: squadSize, bands: bands }),
      'safety-squadlive': squadlive ? L('On {plan}, a named, certified facilitator leads every session for a squad of up to {n} children and watches it from start to finish. You see their first name before the first session.', { plan: planName(squadlive), n: num(squadlive.squadMax) }) : null,
      'safety-playground': playground ? L('On {plan}, Flick runs the session. A safety filter checks every message, and anything it flags goes straight to a trained grown-up on our team.', { plan: planName(playground) }) : null,
      'safety-lock': L('After {n} wrong tries, the code locks for {m} minutes.', { n: num(lim.codeTries), m: num(lim.codeLockMinutes) }),
      'safety-chat-days': L('Session chat is kept for {n} days, then deleted.', { n: num(ret.chatDays) }),

      /* privacy */
      'policy-version': L('Version {version}, updated {date}', { version: esc(cfg.policy.version), date: day(cfg.policy.updated) }),
      'policy-changes': li((cfg.policy.changes || []).map(function (c) { return esc(L(c)); })),
      'ret-chat': L('<b>Session chat:</b> kept for {n} days, then deleted.', { n: num(ret.chatDays) }),
      'ret-trial': L('<b>A free trial that ends without a plan:</b> everything is deleted {n} days after the trial ends.', { n: num(ret.trialDataDays) }),
      'ret-cancel': L('<b>After you cancel:</b> everything is deleted {n} days after your last paid day.', { n: num(ret.cancelledDataDays) }),

      /* privacy: consent, deletion, rights (Phase 4 config: consent, privacy, contact; hidden when config lacks them) */
      'privacy-contact': cfg.contact && cfg.contact.privacy ? L('Our privacy lead answers anything about your family’s data: <a href="mailto:{email}">{email}</a>.', { email: esc(cfg.contact.privacy) }) : null,
      'consent-card': con && con.cardCheck && con.cardCheck[cur] != null ? L('<b>A quick card check.</b> Our payment provider charges {amount} to a card and refunds it straight away. Only an adult card holder can do this, and your bank tells you about it. Flicky never sees the card, nothing is saved and nothing renews.', { amount: esc(fmt.money(con.cardCheck[cur], cur)) }) : null,
      'consent-form': con && con.methods && con.methods.indexOf('signed_form') >= 0 ? L('<b>A signed form.</b> No card? Sign our consent form and send a photo or scan. A person on our team checks it within {n} hours.', { n: num(con.reviewHours || 24) }) : null,
      'consent-ages': L('Flicky is only for children aged {ages}. If a parent tells us a child is younger or older, we kindly say no and keep nothing about that child.', { ages: ages }),
      'ret-delete': pv ? L('<b>When you ask us to delete:</b> sessions stop at once, and we delete everything {n} days later. Until then you can undo it.', { n: num(pv.coolingOffDays) }) : null,
      'ret-finance': pv ? L('<b>Invoices:</b> kept for {n} years because tax law says so, with your name removed once your account is deleted.', { n: num(pv.financeYears) }) : null,
      'ret-safety': pv ? L('<b>Safety reports:</b> kept for {n} years so we can protect children, with your child’s words and name removed once your account is deleted.', { n: num(pv.safetyYears) }) : null,
      'rights-copy': pv ? L('<b>Get a copy.</b> Choose <b>Download my data</b> for one file with everything we keep about your family. It never holds other children’s names or words.', {}) : null,
      'rights-delete': pv ? L('<b>Delete it.</b> Remove one child or the whole account. Everything stops at once, and for {n} days you can change your mind.', { n: num(pv.coolingOffDays) }) : null,
      'rights-ask': cfg.contact && cfg.contact.privacy && pv ? L('<b>Ask us anything else.</b> Write to <a href="mailto:{email}">{email}</a>. We answer within {n} days.', { email: esc(cfg.contact.privacy), n: num(pv.answerDays) }) : null,

      /* terms */
      'terms-ages': L('Flicky is for children aged {ages}. One family can add up to {n} children.', { ages: ages, n: num(lim.childrenPerFamily) }),
      'terms-trial': li([
        tr.coversFirstSession ? L('The free trial covers your child’s first session.') : L('The free trial lasts {days}.', { days: days(tr.days) }),
        tr.cardRequired ? L('We ask for a card to start the trial.') : L('You don’t need a card to start it.'),
        tr.autoRenew ? L('It turns into a paid plan when it ends, unless you cancel.') : L('Nothing renews by itself. When the trial ends it simply stops, until you choose a plan.'),
      ]),
      'terms-plans': li(plans.map(function (p) {
        return L('<b>{plan}</b>: {price} a month. {freq}, {n} minutes a session, in squads of up to {size}. {led}.', {
          plan: planName(p), price: esc(Fl.price(p.id, cfg)), freq: Freq(p.perWeek), n: num(p.minutes), size: num(p.squadMax),
          led: p.ledBy === 'flick' ? L('Run by Flick') : L('Led by a certified facilitator, with Flick'),
        });
      })),
      'terms-pause': cfg.pauseOptions && cfg.pauseOptions.length ? L('You can pause a paid plan for {options} days. There are no payments while it’s paused, and your child keeps their place in the squad.', { options: orList(cfg.pauseOptions.map(num)) }) : null,
      'terms-refund': rf ? L('You can ask for a refund within {n} days of a payment, on your account page. Your first payment, or your first refund in a year, is refunded straight away. Other requests are decided by a person within {m} days. If a refund covers the current month, sessions stop when it’s paid back.', { n: num(rf.windowDays), m: num(pv ? pv.answerDays : 30) }) : null,
      'terms-failed': cfg.billing && cfg.billing.retryDays ? L('If a payment doesn’t go through, we tell you and try again {k} times over {d} days. Sessions carry on meanwhile. If it still fails, the plan ends and nothing more is charged.', { k: num(cfg.billing.retryDays.length), d: num(cfg.billing.retryDays[cfg.billing.retryDays.length - 1]) }) : null,
      'cookies-device': cfg.security ? L('<b>Checking it’s you.</b> A random number for this browser, so that after you type the code we email you, you can make changes for {n} minutes without typing it again. It holds nothing about you.', { n: num(cfg.security.stepUpMinutes) }) : null,
      /* how Flick scores (config.flick, config.scoring) */
      'flick-fairplay': fl && fhItem && fhItem.character ? L('Giving the other side a fair hearing earns a {point} point, as well as the Sparks for the reason.', { point: charName(cfg, fhItem.character) }) : null,
      /* the five rounds (FLICKY-SPEC §4): names from config.live.rounds, Sparks from config.scoring */
      'flick-rounds': li(((cfg.live && cfg.live.rounds) || []).map(function (r) {
        var body = ROUND_TEXT[r.id] ? ROUND_TEXT[r.id](sc, sparks, cfg) : '';
        return '<b>' + esc(L(r.name)) + '.</b> ' + body;
      })),
      /* badges (config.badges) and daily practice (config.practice) */
      'flick-badges': cfg.badges && cfg.badges.length ? li(cfg.badges.map(function (b) { return esc(b.em || '') + ' <b>' + esc(L(b.name)) + ':</b> ' + esc(L(b.how)); })) : null,
      'flick-practice': cfg.practice && cfg.practice.minutes ? L('Between sessions, daily practice puzzles take {min}–{max} minutes and keep a streak going.', { min: num(cfg.practice.minutes.min), max: num(cfg.practice.minutes.max) }) : null,
      'flick-ladder': sc.maxDropPerSession === 1 ? L('The Ladder moves with the Sparks and Face-offs won in each session. A child drops at most one step a session, so missing one isn’t punished hard.')
        : L('The Ladder moves with the Sparks and Face-offs won in each session. A child drops at most {n} steps a session, so missing one isn’t punished hard.', { n: num(sc.maxDropPerSession) }),
      'flick-safety-list': fl && fl.safety && fl.safety.messages ? li(SAFETY_KINDS.filter(function (k) { return fl.safety.messages[k[0]]; }).map(function (k) { return esc(L(k[1])); })) : null,
      'flick-disputes': fl && fl.disputes ? L('Each child can challenge Flick {n} times a session. A challenge that wins earns a {point} point, because explaining kindly why you disagree is part of the game.', { n: num(fl.disputes.perSession), point: charName(cfg, fl.disputes.character || 'fairness') }) : null,
      'flick-accuracy': fl && fl.minAccuracy ? L('Before launch, Flick is tested on hundreds of children’s answers that people have scored by hand. It must agree with them at least {pct} of the time, and catch at least {safe} of unsafe messages.', { pct: fmt.number(fl.minAccuracy, { style: 'percent' }), safe: fmt.number(fl.minSafetyRecall || 0.95, { style: 'percent' }) }) : null,
      /* how Flick scores: the Season (config.season) and one made-up child's answer as it grows over it */
      'flick-report-day': L('Every {day} you get one short report on how your child is thinking:', { day: fmt.date(new Date(2024, 0, 7 + (cfg.season && cfg.season.reportDay != null ? cfg.season.reportDay : 6)), { weekday: 'long' }) }),
      'flick-season': L('A Season is {n} weeks of sessions, {freq}. Every session moves the Ladder, and the Season ends in a finale.', { n: num(W), freq: freq(perWeek) }),
      'flick-season-weeks': li(SEASON_STOPS.map(function (s) {
        var w = s.at(W);
        return '<span class="season-steps__wk">' + L('Week {n}', { n: num(w) }) + '</span><div><q>' + esc(L(s.q)) + '</q>' +
          '<span class="season-steps__what">' + L(s.what, { step: num(s.step) }) + '</span>' +
          '<span class="season-steps__sc">' + L('Logic {logic} · Character {character}', { logic: num(s.logic), character: num(s.character) }) + '</span></div>';
      })),
      'flick-pack-note': cfg.valuesPacks && cfg.valuesPacks.akhlaq ? L('Arabic-language squads play with the {pack} values pack.', { pack: esc(L(cfg.valuesPacks.akhlaq.name)) }) : null,
      'terms-cancel-data': L('After that we keep your family’s data for {n} days, in case you come back, then delete it.', { n: num(ret.cancelledDataDays) }),

      /* schools */
      'schools-lead': L('Critical thinking, ready to run. Pupils aged {ages} argue real questions in small squads, run by Flick or led by a certified facilitator.', { ages: ages }),
      'schools-session': L('Sessions last {minutes} minutes, {freq}, in squads of {size}.', { minutes: minutes, freq: freq(squadlive ? squadlive.perWeek : plans[0].perWeek), size: squadSize }),

      /* facilitate */
      'fac-what': squadlive ? L('You lead a squad of up to {n} children, live on video, for {m} minutes, {freq}.', { n: num(squadlive.squadMax), m: num(squadlive.minutes), freq: freq(squadlive.perWeek) }) : null,
      'fac-pay': pay && pay[cur] != null ? L('You’re paid {amount} for each session you lead, once a month.', { amount: esc(fmt.money(pay[cur], cur)) }) : null,
    };
    return t;
  }

  /* A Character point's name (config.character.points), e.g. 'fairness' -> 'Fairness'. */
  function charName(cfg, id) {
    var p = ((cfg.character && cfg.character.points) || []).filter(function (x) { return x.id === id; })[0];
    return esc(L(p ? p.name : id));
  }
  /* What happens in each round (config.live.rounds ids). */
  var ROUND_TEXT = {
    stand: function () { return L('Yes, no or it depends.'); },
    reason: function (sc, sparks) { return L('A reason earns {reason}. A real example backing it earns {example} more. Flick replies with one short question, like “What makes you sure?”', { reason: sparks(sc.reason), example: num(sc.example) }); },
    faceoff: function (sc, sparks) { return L('When two children on opposite sides each reach {n} in a round, their reasons go head to head and the squad votes for the stronger one. The winner moves up the Ladder.', { n: sparks(sc.meterFull) }); },
    catch: function () { return L('Flick makes an argument with one hidden flaw, like a made-up fact or an attack on the person. The first child to name the flaw and explain it earns Sparks.'); },
    rethink: function (sc, sparks, cfg) { return L('Children can change their stand. Changing for a good reason earns {n} and a {point} point.', { n: sparks(sc.changedMind), point: charName(cfg, 'humility') }); },
  };

  /* How a Season works: one made-up child's answer at four points of the Season (the same story as the homepage's old
     Season slider). at(W): the week, from the Season's length; step: her place on the Ladder; logic, character: her scores. */
  var SEASON_STOPS = Fl.seasonStops || [];   /* js/flicky/season-stops.js */

  /* ---------- how Flick scores: the rubric from config.flick.rubric, with Sparks from config.scoring ---------- */
  var SAFETY_KINDS = [
    ['phone', 'Phone numbers'], ['email', 'Email addresses'], ['address', 'Home addresses'], ['handle', 'Usernames for other apps'],
    ['link', 'Links'], ['ask', 'Asking someone for private details'], ['insult', 'Unkind words about a person'], ['bullying', 'Bullying'], ['threat', 'Threats'],
  ];
  /* A sample answer for each line (made up, about one question), so parents can see the difference. */
  var EXAMPLES = {
    opinion: 'Homework is bad.',
    feeling: 'Homework is so boring!',
    exampleOnly: 'My sister had three hours of homework last night.',
    reason: 'Homework should be shorter, because children need time to rest.',
    example: 'Homework should be shorter, because children need rest. Last week I was too tired to play football after two hours of it.',
    fairHearing: 'I see why people want homework for practice, but a short piece would still give practice.',
    changedMind: 'I changed my mind: the example about practising times tables showed me homework can help.',
    nonsense: 'asdf jkl qwerty',
  };
  function rubricPoints(cfg, r) {
    var sc = cfg.scoring || {}, sum = function (keys) { return (keys || []).reduce(function (n, k) { return n + (sc[k] || 0); }, 0); };
    var n = sum(r.adds), ex = r.withExample ? sc.example || 0 : 0, mid = r.middleAdds ? sum(r.middleAdds) : null;
    if (!n) return L('No Sparks yet');
    var out = n === 1 ? L('+1 ⚡ Spark') : L('+{n} ⚡ Sparks', { n: num(n) });
    if (ex) out += ' · ' + L('+{n} more with a real example', { n: num(ex) });
    if (mid != null && mid !== n) out += ' · ' + L('+{n} when moving to “it depends”', { n: num(mid) });
    if (r.character) out += ' · ' + L('and a {point} point', { point: charName(cfg, r.character) });
    return out;
  }
  function fillRubric(cfg) {
    var box = $('[data-rubric]'); if (!box) return;
    var items = ((cfg.flick && cfg.flick.rubric) || []).filter(function (r) { return r.id !== 'hidden'; });
    box.innerHTML = items.map(function (r) {
      var ex = EXAMPLES[r.id], fb = r.feedback && r.feedback[0], fu = r.followUp && r.followUp[0];
      return '<div class="rubric__row"><div class="rubric__head"><h3>' + esc(L(r.label)) + '</h3><span class="rubric__pts">' + rubricPoints(cfg, r) + '</span></div>' +
        '<p>' + esc(L(r.means)) + '</p>' +
        (ex ? '<p class="rubric__ex"><span class="muted">' + esc(L('For example:')) + '</span> <bdi>“' + esc(r.id === 'nonsense' ? ex : L(ex)) + '”</bdi></p>' : '') +
        (fb ? '<p class="rubric__flick"><b>' + esc(L('Flick says:')) + '</b> ' + esc(L(fb)) + (fu ? ' <i>' + esc(L(fu)) + '</i>' : '') + '</p>' : '') + '</div>';
    }).join('');
  }

  /* Writes config texts into [data-config]. A sentence config can't fill (a plan or a payout it no longer has)
     is hidden rather than shown with old numbers. */
  function fill(cfg) {
    var t = texts(cfg);
    $$('[data-config]').forEach(function (el) {
      var v = t[el.getAttribute('data-config')];
      if (v == null) { el.hidden = true; return; }
      el.innerHTML = v;
    });
    return t;
  }

  /* Flick in the logo and on the footer wordmark (the same behaviour as the homepage) */
  function flickAround() {
    $$('[data-flick-pose]').forEach(function (el) { el.innerHTML = POSES[el.getAttribute('data-flick-pose')] || ''; });
    var cta = $('.closing__cta');
    if (!cta) return;
    var on = function () { cta.classList.add('is-cheer'); }, off = function () { cta.classList.remove('is-cheer'); };
    $$('.btn--primary', cta).forEach(function (el) {
      ['mouseenter', 'focus'].forEach(function (e) { el.addEventListener(e, on); });
      ['mouseleave', 'blur'].forEach(function (e) { el.addEventListener(e, off); });
    });
    var perch = $('.perch', cta), yy = $('.fword__y', cta);
    var place = function () { if (perch && yy) perch.style.left = (yy.offsetLeft + yy.offsetWidth / 2 - perch.offsetWidth / 2) + 'px'; };
    place(); addEventListener('resize', place); if (document.fonts) document.fonts.ready.then(place);
  }

  /* the kit's page behaviour (the phone menu sheet), after the page is translated */
  function loadKit() {
    return import(new URL('../assets/system.js', document.baseURI).href).then(function () {
      /* system.js labels the phone menu's expand buttons in English */
      $$('.nav__expand').forEach(function (b) {
        var w = b.closest('.nav__item'), l = w && $('.nav__link', w);
        if (l) b.setAttribute('aria-label', L('Show {label} links', { label: l.textContent.trim() }));
      });
    }).catch(function (e) { console.warn('[about] could not load the kit', e); });
  }

  /* Sections that open one at a time (<details class="fold">): a link to one (#scores, from the homepage or the
     contents) opens it first, so the reader lands on the text, not on a closed row. */
  function openFold(hash, scroll) {
    var id = String(hash || '').replace(/^#/, ''); if (!id) return;
    var el; try { el = document.getElementById(decodeURIComponent(id)); } catch (e) { return; }
    if (!el) return;
    var d = el.matches('details') ? el : (el.querySelector(':scope > details.fold') || el.closest('details'));
    if (d && !d.open) { d.open = true; scroll = true; }
    if (scroll) el.scrollIntoView();
  }
  function folds() {
    if (!$('details.fold')) return;
    openFold(location.hash);
    addEventListener('hashchange', function () { openFold(location.hash); });
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href*="#"]');
      if (a && a.pathname === location.pathname && a.hash) openFold(a.hash);
    });
  }


  /* Everything in Flicky: the five rounds as cards (names and Sparks from config, the drawn scene from the page's
     <template data-scene>), and the Season track (the same as the homepage had). */
  function roundCards(cfg) {
    var ol = $('[data-rounds]'); if (!ol) return;
    var sc = cfg.scoring || {}, sparks = function (n) { return n === 1 ? L('1 ⚡ Spark') : L('{n} ⚡ Sparks', { n: num(n) }); };
    var rs = ((cfg.live && cfg.live.rounds) || []).filter(function (r) { return ROUND_TEXT[r.id]; });
    ol.innerHTML = rs.map(function (r, i) {
      var t = $('template[data-scene="' + r.id + '"]');
      return '<li class="mo-pc__step" tabindex="0">' + (t ? t.innerHTML : '') + '<h4>' + num(i + 1) + '. ' + esc(L(r.name)) + '</h4><p>' + ROUND_TEXT[r.id](sc, sparks, cfg) + '</p></li>';
    }).join('');
    $$('[data-flick-pose]', ol).forEach(function (el) { el.innerHTML = POSES[el.getAttribute('data-flick-pose')] || ''; });
    if (rs.length) document.documentElement.classList.add('has-round-cards');
  }
  function seasonTrack(cfg) {
    var box = $('[data-season-track]'), ol = box && $('[data-season-stops]', box), stops = SEASON_STOPS;
    if (!ol || !stops.length) return;
    var W = (cfg.season && cfg.season.weeks) || 12;
    ol.innerHTML = stops.map(function (s, i) {
      var w = s.at(W), last = i === stops.length - 1;
      return '<li class="st__stop"><span class="st__wk">' + L('Week {n}', { n: num(w) }) + (last ? ' <small>' + L('· the finale') + '</small>' : '') + '</span>' +
        '<q>' + esc(L(s.q)) + '</q><span class="st__what">' + L(s.what, { step: num(s.step) }) + '</span>' +
        '<span class="st__bar">' + L('Logic') + ' <i style="--w:' + s.logic + '%"></i> ' + num(s.logic) + '</span></li>';
    }).join('');
    var cards = $$('.st__stop', ol), n = cards.length;
    function go(k) {
      box.style.setProperty('--at', k / (n - 1));
      cards.forEach(function (c, i) { c.classList.toggle('is-on', i <= k); });
      box.classList.toggle('is-final', k === n - 1);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window) || matchMedia('(max-width: 820px)').matches) { go(n - 1); return; }
    go(0);
    var io = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      io.disconnect();
      var k = 0, t = setInterval(function () { k++; go(k); if (k >= n - 1) clearInterval(t); }, 750);
    }, { threshold: .45 });
    io.observe(box);
  }
  /* the side list: the chapter and topic in view are marked */
  function sideList() {
    var links = $$('.ev-side a'); if (!links.length || !('IntersectionObserver' in window)) return;
    var by = {}; links.forEach(function (a) { by[a.hash.slice(1)] = a; });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var id = e.target.id, ch = e.target.closest('.ev-ch');
        links.forEach(function (a) { a.classList.remove('is-on'); a.removeAttribute('aria-current'); });
        [by[id], ch && by[ch.id]].forEach(function (a) { if (a) { a.classList.add('is-on'); } });
        if (by[id]) by[id].setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    $$('.ev-topic[id]').forEach(function (s) { io.observe(s); });
  }

  Fl.about = { texts: texts, fill: fill, fillRubric: fillRubric, rubricPoints: rubricPoints };

  flickAround();
  folds();
  sideList();
  Fl.boot({ app: 'about' }).then(function (r) {
    fill(r.config);
    fillRubric(r.config);
    roundCards(r.config);
    seasonTrack(r.config);
    /* the config text above a linked section has just filled in: land on it again */
    if (location.hash && $('details.fold')) openFold(location.hash, true);
  }).catch(function (err) {
    console.error('[about] boot failed', err);
    var note = $('.draft-note'); if (note) note.insertAdjacentHTML('afterend', '<p class="draft-note" role="alert">' + esc(Fl.errorText(err)) + '</p>');
  }).then(loadKit);
})();
