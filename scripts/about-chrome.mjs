// Builds about/*.html. The header and footer are copied from index.html with paths fixed for about/.
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, ''); // the project folder
const index = readFileSync(`${ROOT}/index.html`, 'utf8');
const grab = re => { const m = index.match(re); if (!m) throw new Error('not found ' + re); return m[0]; };

const fixUrl = (u, attrCtx) => {
  if (/^(mailto:|https?:|tel:|data:|\.\.\/)/.test(u)) return u;
  if (u === '#main') return u;
  if (u === '#top') return '../index.html';
  if (u.startsWith('#')) return '../index.html' + u;
  if (u.startsWith('about/')) return u.slice(6);
  return '../' + u;
};
const fix = html => html
  .replace(/<a class="skip-link" href="#top">/g, '<a class="skip-link" href="#main">')
  .replace(/\b(href|src)="([^"]*)"/g, (m, a, u) => `${a}="${fixUrl(u)}"`)
  .replace(/\bsrcset="([^"]*)"/g, (m, s) => `srcset="${s.split(',').map(p => { const [u, w] = p.trim().split(/\s+/); return `${fixUrl(u)} ${w}`; }).join(', ')}"`);

const header = fix(grab(/<header class="nav">[\s\S]*?<\/header>/));
const footer = fix(grab(/<footer[\s\S]*?<\/footer>/));

/* tiny helpers: every visible string is data-i18n (or data-config, filled by about.js) */
const T = (tag, s, attrs = '') => `<${tag}${attrs} data-i18n>${s}</${tag}>`;
const P = s => T('p', s);
const H2 = s => T('h2', s);
const C = (key, tag = 'p', cls = '') => `<${tag}${cls ? ` class="${cls}"` : ''} data-config="${key}"></${tag}>`;
const UL = items => `<ul class="list">${items.map(i => i.startsWith('<li') ? i : T('li', i)).join('')}</ul>`;
const sec = (id, ...kids) => `<section${id ? ` id="${id}"` : ''}>\n${kids.join('\n')}\n</section>`;
const DRAFT = '<p class="draft-note" role="note" data-i18n>Draft — to be reviewed before launch.</p>';
const DRAFT_LEGAL = '<p class="draft-note" role="note" data-i18n>Draft — to be reviewed by a lawyer before launch.</p>';
const sticker = (s, rot, col) => `<p class="sticker" style="--rot:${rot};--st:${col}" data-i18n>${s}</p>`;

const pages = {
  safety: {
    title: 'Keeping kids safe · Flicky',
    desc: 'How Flicky keeps children safe: small squads, a grown-up in charge, first names only, no private messages and a safeguarding team that reads every concern.',
    draft: DRAFT,
    body: [
      sticker('🛡️ Safety', '-2deg', '#c8f0a8'),
      T('h1', 'Keeping kids safe'),
      T('p', 'Flicky is built for children, so safety shapes everything: how sessions run, who can see what, and how quickly a grown-up steps in.', ' class="t-lead"'),
      sec('squads', H2('Small squads, a grown-up in charge'), C('safety-squads'), C('safety-squadlive'), C('safety-playground'),
        P('Every session is watched, by its facilitator or by our safety filter and safeguarding team. Only the children in a squad, and the grown-ups who run it, can join its sessions.')),
      sec('names', H2('First name and avatar only'), C('safety-nick'),
        P('Other families see your child’s first name and the avatar they picked, nothing more. Never their surname, age, photo, school or where they live.')),
      sec('messages', H2('No private messages between children'),
        P('Children can’t send each other messages. Outside sessions they can only send a fixed set of friendly stickers, and nothing else.'),
        P('In a session, children speak to the whole squad, with the facilitator or Flick there.')),
      sec('sign-in', H2('Signing in without email or passwords'),
        P('Children don’t have an email address or a password with us. They sign in with your family’s 6-digit code, then tap their own name.'),
        C('safety-lock'),
        P('You can make a new code in the parent app at any time, for example if someone else has learned it.')),
      sec('flags', H2('Every flag reaches a grown-up'),
        P('A child can report anything that upset them with one tap. Facilitators report what they see, and our safety filter flags worrying words.'),
        P('Every report goes to our safeguarding team, trained grown-ups who read every concern the same day. Each one gets a reference number starting <b>FL-S</b>.')),
      sec('concern', `<div class="doc-card doc-card--sand">`, H2('How to raise a concern'),
        P('If anything worries you, tell us straight away. You don’t need to be sure.'),
        `<ol class="steps">${T('li', 'In the parent app, open <b>Safety</b> and choose <b>Raise a concern</b>.')}${T('li', 'Or email <a href="mailto:safety@meetflicky.com">safety@meetflicky.com</a>.')}</ol>`,
        P('If a child is in danger right now, call your local emergency number first.'), `</div>`),
      sec('chats', H2('What parents can see of chats'),
        P('Sessions work best without grown-ups in the room, so parents don’t watch them live. You read a weekly report instead.'),
        P('If your child is involved in a safety incident, you can see what was said: your own child’s words in full. Other children appear by first name only, and their words are not shown to you.'),
        C('safety-chat-days')),
      sec('religion', H2('Religion is optional'),
        P('At sign-up you can tell us your family’s religion, or skip the question. We use it only to choose suitable questions.'),
        P('It is never shown to children, other families or facilitators. On our team, only the safeguarding lead and the owner can see it.')),
      sec('more', H2('Read more'),
        `<ul class="list">${T('li', '<a href="privacy.html">Privacy policy</a>: what we keep, who sees it and for how long.')}${T('li', '<a href="terms.html">Terms</a>: including the rules children agree to.')}</ul>`),
    ],
  },

  privacy: {
    title: 'Privacy policy · Flicky',
    desc: 'What Flicky keeps about your family, why, who can see it, how long we keep it and how to get a copy or delete it.',
    draft: DRAFT_LEGAL,
    body: [
      sticker('🔒 Privacy', '2deg', '#fff'),
      T('h1', 'Privacy policy'),
      C('policy-version', 'p', 'doc__meta'),
      T('p', 'This policy explains what Flicky keeps about your family, why, who can see it and how long we keep it. We’ve written it in plain words. If anything is unclear, ask us.', ' class="t-lead"'),
      sec('who-we-are', H2('Who we are'),
        P('Flicky is a live online thinking club for children. In this policy, “we” means Flicky and “you” means the parent or guardian who signs up.'),
        P('Our company name and address will be added here before launch. For anything about privacy, write to <a href="mailto:privacy@meetflicky.com">privacy@meetflicky.com</a>.')),
      sec('collect', H2('What we collect'), UL([
        '<b>About you:</b> your name, email address, time zone and language.',
        '<b>About your child:</b> their first name, age and what they like.',
        '<b>Religion, only if you choose to tell us.</b> You can skip it, or change your answer later.',
        '<b>From sessions:</b> what children write in session chat, and their scores (points, Logic and Fair Play).',
        '<b>Your consent:</b> which version of this policy you agreed to, and when.',
        '<b>Payments:</b> you pay on the payment provider’s own page. We never see or keep your card details.',
      ])),
      sec('why', H2('Why we use it'), UL([
        'To place your child in a squad of the right age, language and time, and to run sessions.',
        'To choose suitable questions.',
        'To send you sign-in links, weekly reports and safety messages.',
        'To keep children safe: to check messages and act on every concern.',
        'To bill you for the plan you choose.',
      ]), P('We don’t sell your data. We don’t show ads, and we never use your child’s data for advertising.')),
      sec('who-sees', H2('Who sees what'),
        `<dl class="who">${[
          ['Your child', 'Their own record and their own messages. Other children appear to them by first name and avatar only.'],
          ['You', 'Your own family’s children, your family code and your billing. You see session chat only if your child is involved in a safety incident, and then only your own child’s words.'],
          ['Other families', 'Other children and other parents see your child’s first name and avatar only. Never their surname, age or photo.'],
          ['Facilitators', 'For children in their own squads: first name, age and the session chat. Never religion.'],
          ['Your child’s school', 'Only if your child joins through school: first name, squad and attendance.'],
          ['Our team', 'Only what each person’s job needs. Chat and safety reports: the safeguarding team and the owner. Billing: finance and the owner. Religion: only the safeguarding lead and the owner, and it is never included in exports.'],
        ].map(([a, b]) => `<div>${T('dt', a)}${T('dd', b)}</div>`).join('')}</dl>`),
      sec('keep', H2('How long we keep it'), `<ul class="list">${C('ret-chat', 'li')}${C('ret-trial', 'li')}${C('ret-cancel', 'li')}</ul>`,
        P('The payment provider keeps its own payment records, under its own policy.')),
      sec('rights', H2('Your rights'), UL([
        '<b>Get a copy.</b> On your account page, choose <b>Download my data</b> to get everything we keep about your family.',
        '<b>Delete it.</b> On your account page you can ask us to delete your family’s data. We confirm by email when it’s done.',
        '<b>Correct it.</b> You can change your child’s details at any time in the parent app.',
        '<b>Ask us.</b> Write to <a href="mailto:privacy@meetflicky.com">privacy@meetflicky.com</a> with any question.',
      ]), P('<a href="../account/">Go to your account</a>')),
      sec('cookies', H2('Cookies'), P('We use only what’s needed to sign you in and remember your language. <a href="cookies.html">Read about cookies</a>.')),
      sec('changes', H2('Changes to this policy'),
        P('When we change this policy, we tell you and ask you to agree to the new version. What changed most recently:'),
        C('policy-changes', 'ul', 'list')),
    ],
  },

  terms: {
    title: 'Terms · Flicky',
    desc: 'The terms for using Flicky: who can sign up, the free trial, plans and billing, pausing and cancelling, and the rules for children.',
    draft: DRAFT_LEGAL,
    body: [
      sticker('📜 Terms', '-2deg', '#fff'),
      T('h1', 'Terms of use'),
      T('p', 'These terms are the agreement between Flicky and the parent or guardian who signs up. Please read them with our <a href="privacy.html">privacy policy</a>.', ' class="t-lead"'),
      sec('who', H2('Who can sign up'),
        P('Only a parent or legal guardian can create an account. Children never sign up by themselves: they join through your family.'),
        C('terms-ages')),
      sec('trial', H2('The free trial'), C('terms-trial', 'ul', 'list')),
      sec('plans', H2('Plans and billing'), C('terms-plans', 'ul', 'list'),
        P('You pay on our payment provider’s secure page, then monthly on the same date. We never see your card details.'),
        P('You can switch plan from your account page. The change applies from your next payment.'),
        P('If a price changes, we tell you before it applies to you.')),
      sec('pause', H2('Pausing and cancelling'), C('terms-pause'),
        P('You can cancel at any time from your account page. You keep sessions until the end of the month you paid for.'),
        C('terms-cancel-data')),
      sec('rules', H2('Rules for children'), P('We ask every child to:'), UL([
        'Be kind. Argue with the idea, never the person.',
        'Give reasons, and listen to other people’s.',
        'Keep personal details private: no full names, addresses, schools or phone numbers.',
        'Use only their own family’s code, and never share it.',
        'Tell a grown-up, or use the report button, if anything feels wrong.',
      ]), P('A facilitator may pause a child’s turn, or ask them to leave a session, if they break these rules. We tell you if that happens.')),
      sec('you', H2('Your part'), UL([
        'Keep your family code private.',
        'Make sure the details you give us are correct.',
        'Sessions work best without grown-ups in the room, so please don’t join or record them.',
      ])),
      sec('ending', H2('Ending an account'),
        P('You can close your account at any time from your account page.'),
        P('We may close an account if these terms are seriously broken, or if a child’s safety is at risk. We tell you why.')),
      sec('contact', H2('Changes and contact'),
        P('If we change these terms, we tell you before the change applies.'),
        P('Questions about these terms: <a href="mailto:hello@meetflicky.com">hello@meetflicky.com</a>.')),
    ],
  },

  cookies: {
    title: 'Cookies · Flicky',
    desc: 'Flicky uses only what it needs to sign you in and remember your language. No tracking or advertising cookies.',
    draft: DRAFT_LEGAL,
    body: [
      sticker('🍪 Cookies', '2deg', '#ffd6e5'),
      T('h1', 'Cookies and browser storage'),
      T('p', 'Flicky uses only what it needs to sign you in and remember your language. No tracking cookies and no advertising cookies.', ' class="t-lead"'),
      sec('what', H2('What we keep in your browser'), UL([
        '<b>Signing in.</b> When you, your child or a facilitator signs in, we keep a sign-in token so you stay signed in. It goes when you sign out.',
        '<b>Your language.</b> We remember the language you pick (<code>flicky-lang</code>), so the site opens in it next time.',
        '<b>The game on our homepage.</b> If you play the sample round, your points are kept in that tab only (<code>flicky-zap</code>) and cleared when you close it. No names.',
      ])),
      sec('not', H2('What we don’t use'), UL([
        'No advertising cookies.',
        'No cookies that follow you to other websites.',
        'Nothing in your browser ever holds other children’s names.',
      ])),
      sec('payments', H2('Payments'), P('When you pay, you are on the payment provider’s own page. It may set its own cookies, under its own policy.')),
      sec('clear', H2('Clearing it'),
        P('You can clear this site’s data in your browser’s settings at any time. You’ll be signed out, and the site goes back to its usual language.'),
        P('Questions: <a href="mailto:privacy@meetflicky.com">privacy@meetflicky.com</a>.')),
    ],
  },

  schools: {
    title: 'For schools · Flicky',
    desc: 'Flicky in class or after school: live critical-thinking sessions in small squads, a pilot for your school and a simple school view.',
    draft: DRAFT,
    body: [
      sticker('🏫 For schools', '-2deg', '#fff'),
      T('h1', 'Flicky for schools'),
      C('schools-lead', 'p', 't-lead'),
      sec('how', H2('In class or after school'),
        P('Run Flicky as part of a lesson, or as an after-school club. Each session is one real question, argued live, with points for clear reasons and real examples.'),
        C('schools-session'),
        P('Flicky teaches thinking only: no homework help, tutoring or exam practice.')),
      sec('pilot', H2('Start with a pilot'),
        P('Try Flicky with one or two classes first. We set up the squads with you, agree how long the pilot runs, and give you a school view to follow along. At the end, you decide whether to carry on.')),
      sec('view', H2('What the school sees'),
        P('School staff see each pupil’s first name, their squad and whether they came. Nothing else: no session chat, no family details and nothing about other schools.'),
        P('Children from other schools and families appear in a squad by first name and avatar only.')),
      sec('safeguarding', H2('Safeguarding'), UL([
        'Facilitators pass a background check and safeguarding training before they lead a session.',
        'Children can’t message each other privately.',
        'Every concern reaches our safeguarding team, who read it the same day.',
        'If a concern involves one of your pupils, we contact your school’s safeguarding lead.',
      ]), P('<a href="safety.html">Read how we keep children safe</a>')),
      sec('talk', `<div class="doc-card">`, H2('Talk to us'),
        P('Tell us about your school and what you’d like to try. We’ll reply by email.'),
        `<div class="btn-row"><a class="btn btn--primary" href="mailto:schools@meetflicky.com" data-i18n>Talk to us</a></div>`,
        `<p class="t-small muted"><a href="mailto:schools@meetflicky.com">schools@meetflicky.com</a></p>`, `</div>`),
    ],
  },

  facilitate: {
    title: 'Become a facilitator · Flicky',
    desc: 'Lead small squads of children through a real question, live. Training, pay and the safeguarding checks you need.',
    draft: DRAFT,
    body: [
      sticker('🎙️ Facilitators', '2deg', '#c8f0a8'),
      T('h1', 'Become a Flicky facilitator'),
      T('p', 'Lead a small squad of children through a real question, live, and help them give better reasons.', ' class="t-lead"'),
      sec('what', H2('What you do'), C('fac-what'), UL([
        'Open the round with the week’s question.',
        'Ask “why?” and “for example?”, without giving answers.',
        'Bring in quiet voices and keep things fair.',
        'Run Face-offs, where the squad votes for the stronger reason.',
        'Write a short note about each child after the session.',
        'Report any safety concern in one tap.',
      ])),
      sec('training', H2('Training'),
        P('Before your first session you complete our training at your own pace, then a live practice with a coach:'),
        UL([
          'Welcome to Flicky',
          'Running a fair round',
          'Keeping children safe online (renewed every year)',
          '“Rethink” without giving answers',
          'Spotting weak reasons and tricks',
          'Bringing in quiet voices',
          'Face-offs and fair voting',
          'Live practice assessment, with a coach',
        ])),
      sec('pay', H2('Pay'), C('fac-pay'), P('Sessions are set around the times you say you’re free, and you can ask for cover when you can’t make one.')),
      sec('checks', H2('Safeguarding checks'),
        P('Before you lead a session, you need a background check for working with children and our safeguarding training. You renew the safeguarding training every year.')),
      sec('apply', `<div class="doc-card">`, H2('Apply'),
        P('Send us a short note about yourself and the times you could lead sessions.'),
        `<div class="btn-row"><a class="btn btn--primary" href="mailto:facilitators@meetflicky.com" data-i18n>Apply by email</a></div>`,
        `<p class="t-small muted"><a href="mailto:facilitators@meetflicky.com">facilitators@meetflicky.com</a></p>`, `</div>`),
    ],
  },
};

const page = (name, p) => `<!doctype html>
<html lang="en" data-type="software" data-radius="round" data-ground="sand" data-buttons="solid">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script src="../js/flicky/i18n.js"></script>
<title data-i18n>${p.title}</title>
<meta name="description" data-i18n-attr="content" content="${p.desc}">
<link rel="icon" href="../assets/flick-icon.svg" type="image/svg+xml">
<meta name="theme-color" content="#fffbf0">
<meta name="site-kind" content="software">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,400..700&family=Figtree:wght@400..600&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../css/flicky-shared.css">
<link rel="stylesheet" href="../assets/system.css">
<link rel="stylesheet" href="../assets/ui/cards.css">
<link rel="stylesheet" href="../css/flick.css?v=38">
<link rel="stylesheet" href="../css/home.css?v=32">
<link rel="stylesheet" href="about.css?v=1">
</head>
<body class="about about--${name}">
<!-- The header and footer are copied from index.html (paths fixed for about/). Keep them in step with it. -->
${header}

<main id="main" class="doc-page">
<article class="doc">
${p.draft}
${p.body.join('\n')}
</article>
</main>

${footer}

<script src="../js/flick-poses.js?v=2"></script>
<script src="../js/flicky/api.js"></script>
<!-- mock backend: replace with the real adapter -->
<script src="../mock/seed.js"></script>
<script src="../mock/adapter.js"></script>
<!-- /mock -->
<script src="about.js?v=1"></script>
</body>
</html>
`;

for (const [name, p] of Object.entries(pages)) writeFileSync(`${ROOT}/about/${name}.html`, page(name, p));
console.log('wrote', Object.keys(pages).join(', '));
