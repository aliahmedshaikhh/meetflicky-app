/* Emails (Phase B5). The rules decide who gets which email and what goes in it; the server renders and sends it
   (server/emails.js), in each person's language.
   - The wording is config (config.emails: { kind: { subject, body } }), in English with {placeholders}; Arabic and French
     come from i18n/<lang>/emails.js, keyed by the English text, like every other screen.
   - Something to email goes into db.outbox as { id, kind, at, ...fields } (M.mail). The server reads new entries,
     asks M.emailsFor(entry) for the letters, and sends them.
   - Only what the reader needs: first names of the reader's own children, never another child's name or words, never a
     safety quote. Staff-written messages (broadcasts) are sent as written.
   Loaded on the server only (server/lib/sandbox.js). */
(() => {
'use strict';
const F = window.Flicky, M = F.mock;
const day = 864e5;

M.CONFIG.emails = M.CONFIG.emails || {
  footer: { body: 'You get this email because you have a Flicky account. Questions? Reply to this email.' },
  signup_code: { subject: 'Your Flicky code', body: 'Your code to confirm your email for Flicky is {code}.\n\nIt works for {minutes} minutes. If you didn’t ask for it, you can ignore this email.' },
  confirm_code: { subject: 'Confirm it’s you on Flicky', body: 'Your Flicky code is {code}. It works for {minutes} minutes.\n\nNothing changes on your account without this code. If you didn’t ask for it, you can ignore this email.' },
  welcome: { subject: 'Welcome to Flicky, {name}', body: 'Hi {name},\n\nYour family account is ready. You can see {children}’s squad, sessions and weekly reports in the parent app:\n{link}\n\nYour children sign in with your family code. You can see it in the account app at any time.' },
  squad_open: { subject: 'A squad place is ready for {child}', body: 'Good news: {child} now has a place in the {squad} squad.\n\nTheir first session is {when}. See the schedule in the parent app:\n{link}' },
  report_ready: { subject: '{child}’s weekly Flicky report', body: '{child}’s report for this week is ready: what they worked on, their best reason, and a question to talk about at dinner.\n\nRead it in the parent app:\n{link}' },
  session_recap: { subject: 'A note from {facilitator} about today’s session', body: '{facilitator} wrote a note about {children} after today’s session.\n\nRead it in the parent app:\n{link}' },
  facilitator_message: { subject: 'New message from {facilitator}', body: '{facilitator}, your child’s facilitator, sent you a message on Flicky.\n\nRead and reply in the parent app:\n{link}' },
  broadcast: { subject: '{subject}', body: '{body}' },
  family_message: { subject: '{subject}', body: '{body}' },
  consent_reminder: { subject: 'Please confirm your consent for Flicky', body: 'We updated our privacy policy. Please read it and confirm your consent in the account app, so {children} can keep taking part:\n{link}' },
  facilitator_invite: { subject: 'You’re invited to lead a Flicky squad', body: 'Flicky has invited you to become a facilitator. Sign in with this email address to start your training:\n{link}' },
  referral_credit: { subject: 'A free month is on its way', body: 'A family you invited has joined Flicky and made their first payment. Thank you!\n\nA free month will be added to your plan on {date}.' },
  gift_email: { subject: '{fromName} has given you Flicky', body: '{fromName} has given your family {months} months of Flicky, the thinking sport for kids.\n\n{message}\n\nYour gift code: {code}\nUse it by {date}:\n{link}' },
  payment_receipt: { subject: 'Your Flicky receipt {ref}', body: 'Thank you. We received {amount} on {date}.\n\nReceipt {ref}. You can download it in the account app:\n{link}' },
  payment_failed: { subject: 'Your Flicky payment didn’t go through', body: 'We couldn’t take {amount} for your Flicky plan. We’ll try again on {date}.\n\nTo keep sessions going, check your card in the account app:\n{link}' },
  refund_done: { subject: 'Your Flicky refund {ref}', body: 'We have refunded {amount}. It usually reaches your card within 5 to 10 days.' },
  trial_ending: { subject: 'Your Flicky trial ends on {date}', body: 'Your free trial ends on {date}. To keep {children}’s place in their squad, choose a plan in the account app:\n{link}' },
  export_ready: { subject: 'Your Flicky data is ready', body: 'The copy of your family’s data that you asked for is ready. The link works until {date}:\n{link}\n\nIf you didn’t ask for it, tell us straight away by replying to this email.' },
  deletion_scheduled: { subject: 'Your Flicky deletion is scheduled', body: '{what} will be deleted on {date}. Until then you can undo this in the account app:\n{link}' },
  deletion_done: { subject: 'Your Flicky data has been deleted', body: 'As you asked, {what} was deleted on {date}.\n\nInvoices are kept without names for {years} years, because tax law requires it.' },
  safety_flag: { subject: 'Safety flag {ref} needs a person ({priority})', body: 'A {priority} safety flag needs someone from safeguarding to look at it.\n\nReference: {ref}\nType: {category}\n\nOpen it in the staff portal:\n{link}' },
};

const arr = k => { const db = M.db(); return db[k] = db[k] || []; };
/* Puts an email in the outbox. The server sends it (and the browser prototype just keeps it). */
M.mail = (kind, fields = {}) => { arr('outbox').push({ id: M.id('ob'), kind, at: Date.now(), ...fields }); };

const cfg = () => M.fullConfig();
const langOf = u => u?.language || 'en';
const who = u => u?.email ? [{ to: u.email, lang: langOf(u), tz: u.tz || null, name: u.firstName || '', notify: u.notify || {} }] : [];
/* Emails a parent can turn off in their settings (profile notify); everything else is about their account and always goes. */
const PREF = { report_ready: 'reports', session_recap: 'reports' };
const guardians = (db, fid) => (db.families[fid]?.guardians || []).flatMap(id => who(db.users[id]));
const kidsOf = (db, fid) => Object.values(db.children).filter(c => c.familyId === fid && !c.suspended);
const names = list => list.map(c => c.firstName).filter(Boolean);
/* Values the server formats in the reader's language: { date: ms }, { when: ms, tz }, { money: [amount, currency] },
   { list: [...] }, { t: 'English text' } (translated). */
const whatOf = o => o.childName ? { t: '{name}’s data', vars: { name: o.childName } } : { t: 'Your family’s account and data' };
const D = t => ({ date: t }), MONEY = (a, c) => ({ money: [a, c] }), LIST = a => ({ list: a }), T = s => ({ t: s });

/* entry -> [{ to, lang, kind, vars, link }] */
M.emailsFor = o => {
  const db = M.db(), out = [];
  const each = (people, vars, link, kind = o.kind) => { for (const p of people) if (!(PREF[kind] && p.notify?.[PREF[kind]] === false)) out.push({ to: p.to, lang: p.lang, tz: p.tz || null, kind, vars: typeof vars === 'function' ? vars(p) : vars, link }); };
  const fam = fid => guardians(db, fid);
  switch (o.kind) {
    case 'signup_code': { const su = db.signups?.[o.signupId]; if (su) each([{ to: su.data?.parent?.email, lang: su.data?.language || 'en' }], { code: o.code, minutes: cfg().security?.codeMinutes || 10 }); break; }
    case 'confirm_code': each(who(db.users[o.userId]), { code: o.code, minutes: cfg().security?.codeMinutes || 10 }); break;
    case 'welcome': each(fam(o.familyId), p => ({ name: p.name, children: LIST(names(kidsOf(db, o.familyId))) }), '/parent/'); break;
    case 'squad_open': { const c = db.children[o.childId], t = db.squads[o.squadId]; if (c && t) each(fam(c.familyId), { child: c.firstName, squad: t.name, when: o.at2 ? { when: o.at2, tz: t.tz } : T('soon') }, '/parent/#schedule'); break; }
    case 'report_ready': { const c = db.children[o.childId]; if (c) each(fam(c.familyId), { child: c.firstName }, '/parent/#reports'); break; }
    case 'session_recap': {
      const by = db.users[o.by] || {};
      for (const fid of o.familyIds || []) { const kids = (o.childIds || []).map(id => db.children[id]).filter(c => c?.familyId === fid); each(fam(fid), { facilitator: by.firstName || '', children: LIST(names(kids)) }, '/parent/#reports'); }
      break;
    }
    case 'facilitator_message': each(fam(o.familyId), { facilitator: db.users[o.by]?.firstName || '' }, '/parent/#messages'); break;
    case 'broadcast': {
      const a = o.audience || {}, fams = new Set();
      if (a.kind === 'facilitators') { each(Object.values(db.users).filter(u => u.role === 'facilitator').flatMap(who), { subject: o.subject, body: o.body }); break; }
      for (const c of Object.values(db.children)) {
        if (c.suspended) continue;
        if (a.kind === 'squad' && c.squadId !== a.squadId) continue;
        if (a.kind === 'inactive') { const p = db.progress?.[c.id]; if (!p || Date.now() - p.lastAt <= (cfg().portal?.inactiveDays ?? 14) * day) continue; }
        fams.add(c.familyId);
      }
      for (const fid of fams) each(fam(fid), { subject: o.subject, body: o.body });
      break;
    }
    case 'family_message': for (const fid of o.familyIds || []) each(fam(fid), { subject: o.subject, body: o.body }); break;
    case 'consent_reminder': each(fam(o.familyId), { children: LIST(names(kidsOf(db, o.familyId))) }, '/account/#privacy'); break;
    case 'facilitator_invite': if (o.to) each([{ to: o.to, lang: 'en' }], {}, '/facilitator/'); break;
    case 'referral_credit': { const rc = (db.referralCredits?.[o.familyId] || []).slice(-1)[0]; each(fam(o.familyId), { date: D(rc?.availableAt || Date.now() + (cfg().refunds?.windowDays || 14) * day) }); break; }
    case 'gift_email': {
      const g = db.gifts?.[o.giftId]; if (!g?.recipientEmail) break;
      const lang = db.users[g.buyerUserId]?.language || 'en';
      each([{ to: g.recipientEmail, lang }], { fromName: g.fromName, months: g.months, message: g.message || '', code: g.code, date: D(g.expiresAt) }, `/onboarding/?gift=${encodeURIComponent(g.code)}#redeem`);
      break;
    }
    case 'payment_receipt': { const x = (db.invoices || []).find(i => i.id === o.invoiceId); if (x) each(fam(o.familyId), { amount: MONEY(x.amount, x.currency), date: D(x.paidAt || x.date), ref: x.ref }, '/account/#billing'); break; }
    case 'payment_failed': { const x = (db.invoices || []).find(i => i.id === o.invoiceId), f = db.families[o.familyId]; if (x) each(fam(o.familyId), { amount: MONEY(x.amount, x.currency), date: D(f?.dunning?.nextTry || Date.now() + day) }, '/account/#billing'); break; }
    case 'refund_done': { const r = (db.refunds || []).find(z => z.id === o.refundId); if (r) each(fam(o.familyId), { amount: MONEY(r.amount, r.currency), ref: r.ref }); break; }
    case 'trial_ending': { const f = db.families[o.familyId]; if (f?.trialEnds) each(fam(o.familyId), { date: D(f.trialEnds), children: LIST(names(kidsOf(db, o.familyId))) }, '/account/#billing'); break; }
    case 'export_ready': each(fam(o.familyId), { date: D(o.expiresAt) }, o.link); break;
    case 'deletion_scheduled': each(fam(o.familyId), { what: whatOf(o), date: D(o.executeAt) }, '/account/#privacy'); break;
    /* the family is gone by now: the addresses were kept on the entry when the deletion was scheduled */
    case 'deletion_done': each(o.to || [], { what: whatOf(o), date: D(o.doneAt || Date.now()), years: cfg().privacy?.financeYears ?? 7 }); break;
    case 'safety_flag': {
      const staff = Object.values(db.users).filter(u => u.role === 'admin' && u.staffRole === 'safeguarding' && !u.disabled).flatMap(who);
      each(staff, { ref: o.ref, priority: T(o.priority || 'high'), category: T(String(o.category || 'other').replace(/_/g, ' ')) }, '/portal/#safety');
      break;
    }
    default: break;
  }
  return out;
};
})();
