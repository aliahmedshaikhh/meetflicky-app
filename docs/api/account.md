# Account app API (`account/`, mocks in `mock/account.js` and `mock/onboarding.js`)

Phase 4 (payments, consent, data rights). The account app also uses core functions: `family.get`, `profile.get`,
`profile.update` (`firstName`, `lastName`, `tz`, `language`, `notify`), `profile.changeEmail`, `squads.get`, `auth.signOut`.
It no longer calls `family.newCode`, `family.exportData`, `family.requestDeletion`, `children.update` or `children.remove`:
they are replaced by `family.revealCode`/`rotateCode`, `family.exportPackage`, `family.scheduleDeletion` and
`children.correct` below, which check the email code first.

Other apps that show billing or consent (parent app, onboarding, about pages, portal) load `../mock/account.js` and
`../account/shared.js` (`Flicky.acct.confirm`, `Flicky.acct.guard`, `Flicky.acct.billing`), so there is one source for plan
state, one set of status words and one "Confirm it's you" dialog.

**Billing is Stripe on the backend.** The mock provider page (`account/#provider`, `onboarding/#verify-card`) stands in
for Stripe Checkout, the customer portal and the consent card check. It is marked "Prototype" and has no card fields.

Draft for the lead to merge into API-CONTRACT.md. Mocks: `mock/account.js` (billing, step-up, consent records, data
rights, data jobs) and `mock/onboarding.js` (sign-up with verified parental consent, adding children). All dates are
epoch ms. All functions return Promises and throw `Flicky.ApiError`. Callers are a signed-in **parent**, own family only,
unless marked *staff* or *anyone*. The server decides money, permissions, states and dates; the browser never does.

## New error codes and fields

| Code | When | Extra fields |
| --- | --- | --- |
| `reauth` | The call needs a fresh email code on this device (step-up) and there isn't one. | – |
| `locked` | Too many wrong codes. | `until` |
| `invalid` | As now, plus: `field:'code'` with `triesLeft` or `reason:'expired'`; `field:'currency'` (no price for the family's currency); `field:'consent', reason:'version'` (policy changed under you); `field:'agreed', missing:[items]`; `field:'age', reason:'age_range', index`; `field:'card', reason:'declined'`; `field:'invoice', reason:'window'` (refund too late); `field:'status'` (wrong state for this action). | as listed |
| `cancelled` | **Client only**: the parent closed the "Confirm it's you" dialog. Never sent by the server. `F.errorText` should treat it as silent. | – |

## New config (served by `config.get`; the mock sets them in `mock/account.js`)

```
billing:  { checkoutMinutes: 30, retryDays: [1, 3, 5] }
refunds:  { windowDays: 14, firstPaymentAuto: true, perYear: 1, reasonMax: 500 }
privacy:  { coolingOffDays: 7, exportLinkDays: 7, answerDays: 30, financeYears: 7, safetyYears: 3 }
security: { stepUpMinutes: 10, codeMinutes: 10 }
consent:  { methods: ['card_check', 'signed_form'], items: ['policy', 'child_data', 'sessions', 'reports'],
            cardCheck: { USD: 0.5 }, reviewHours: 24 }
links:    { kids: 'meetflicky.com/kids', site: 'meetflicky.com' }
contact:  { privacy: 'privacy@meetflicky.com', help: 'help@meetflicky.com', from: 'hello@meetflicky.com' }
```

## Step-up ("confirm it's you", for shared devices)

The server keeps `stepUps[userId + deviceId + purpose] = until`. **A confirmation is for one purpose only**: the code
emailed for `billing` unlocks billing calls, never the family code, an export, a deletion or consent (and the other way
round). Each step-up call names its purpose: billing (`choosePlan`, `checkout`, `manageMethod`, `retryPayment`, `cancel`,
`pause`, `resume`, `requestRefund`), `code` (`revealCode`, `rotateCode`), `export` (`exportPackage`), `delete`
(`scheduleDeletion`), `consent` (`renewConsent`, `withdrawConsent`), `children` (`addChildren`); `reauth` carries
`extra.purpose`. Device id: a random id the browser keeps (cookie / localStorage),
sent with every call. Calls marked **step-up** throw `reauth` unless `until > now`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `auth.sendCode({ purpose })` | `billing`, `code`, `export`, `delete`, `consent`, `children` | `{ sent:true, to: masked email, expiresAt }` (mock adds `mockCode`) | Parent only. 6 random digits, hashed at rest, valid `security.codeMinutes`. Rate limit (e.g. 5 per hour). Email names the purpose. Throws `locked` while locked. |
| `auth.confirmCode(code)` | 6 digits | `{ confirmed:true, purpose, until }` (for the purpose the code was sent for) | Compare in constant time. Wrong: `invalid` + `triesLeft`; after `limits.codeTries` → `locked` for `limits.codeLockMinutes`. Expired: `invalid`, `reason:'expired'`. Success sets `stepUps[user+device+purpose] = now + security.stepUpMinutes`. Audit. |
| `auth.stepUpStatus({ purpose })` | purpose (default `billing`) | `{ ok, until }` | For that purpose only. |

## Billing (Stripe)

`Summary` = `{ plan, status: 'trial'|'ended'|'active'|'paused'|'cancelled'|'past_due', trialEnds, nextPay, amount, currency,
hasMethod, children, pausedUntil, accessUntil, endedAt, endedFor: null|'unpaid'|'refund', keepUntil, since, autoRenew:false
during trial, pendingPlan: null|{ plan, from, amount }, pastDue: null|{ invoiceId, amount, due, nextTry, endsAt },
checkout: null|{ id, plan, amount, expiresAt }, deletion: null|{ requestId, executeAt } }`.
`amount` counts children that are not suspended (waiting to be deleted). **Billing is per child, by the kind of squad
the child is in** (`config.plans[squad.type]`: an Playground child pays the Playground price, a facilitated child the facilitated
price); a child with no squad yet pays the family's `plan` (or the plan being chosen). `Summary.lines` (and
`pendingPlan.lines`, `Invoice.lines`) = `[{ childId, firstName, plan, amount }]`; `amount` is their sum.
`trialEnds` is `null` until the first live session is known (the trial covers it: session end +
`config.trial.hoursAfterFirstSession`); `null` never ends a trial. Screens then say "Free until the day after your first session".
`Summary.owed` / `Invoice.owed`: a referral free month clawed back (see referral credit below), added after credits.

`Invoice` = `{ id, ref, date, amount, currency, status: 'paid'|'failed'|'refunded'|'refund_pending', plan, children,
period: { from, to }, refund: null|{ id, status, amount }, refundable }`.
`Refund` = `{ id, ref, invoiceId, amount, currency, reason, text, at, status: 'approved'|'review'|'refused', decidedAt,
decidedBy, note, endsAccess }`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `billing.summary()` | – | `Summary` | Scheduled jobs move time states on (trial → ended, paused → active, cancelled → ended, renewals, dunning); never the browser clock. Frozen while `deletion` is set. |
| `billing.invoices()` | – | `Invoice[]` newest first | Mirrored from Stripe. `refundable` = paid, within `refunds.windowDays`, no refund yet. |
| `billing.refunds()` | – | `Refund[]` | Own family. |
| `billing.invoiceText(id)` | invoice id | text (later PDF URL) | Own invoice. Says "Receipt" when paid, "Invoice" otherwise; includes period and any refund line. |
| `billing.choosePlan(planId)` **step-up** | plan id | `Summary` | Trial: changes the plan at once (nothing charged). Active/paused: stores `pendingPlan`, applied at the next charge (Stripe subscription schedule, `proration_behavior: none`). Choosing the current plan cancels a pending change. `invalid` (status) when ended/cancelled/past_due. |
| `billing.checkout(planId, { idempotencyKey })` **step-up** | plan id, key `^[\w-]{8,64}$` | `{ providerUrl, checkout }` | Only `trial`/`ended`. Price from config for the family's currency, else `invalid` `field:'currency'`. Same key, or an open session for the same plan, returns the same Stripe Checkout session (Stripe `idempotency_key`). Session expires after `billing.checkoutMinutes`. |
| `billing.manageMethod()` **step-up** | – | `{ providerUrl }` | Stripe customer-portal session. Card details never reach Flicky. |
| `billing.retryPayment()` **step-up** | – | `Summary` + `{ paid }` | Only `past_due`. Retries the open invoice now (Stripe `invoices.pay`). Declined → `invalid`, `reason:'declined'`. |
| `billing.cancel({ reason, text })` **step-up** | reason, text ≤ `limits.cancelReasonMax` | `Summary` | `active` → `cancelled` with `accessUntil = nextPay` (Stripe `cancel_at_period_end`). `paused`/`past_due` → access ends now. Audit. |
| `billing.pause(days)` **step-up** | one of `pauseOptions` | `Summary` | Only `active`. Stripe `pause_collection`. Seats kept. |
| `billing.resume()` **step-up** | – | `Summary` | From `paused`, or `cancelled` before `accessUntil` (undo). |
| `billing.endTrial()` | – | `Summary` | Only `trial`. Nothing to charge, so no step-up. |
| `billing.requestRefund({ invoiceId, reason, text })` **step-up** | invoice id, reason key, text ≤ `refunds.reasonMax` | `{ refund, summary }` | Own, paid invoice within `refunds.windowDays` (else `reason:'window'`), one request per invoice. Auto-approve (Stripe refund at once) if it's the family's first payment (`firstPaymentAuto`) or the first refund in 12 months (`perYear`); else `review` for finance. If the invoice period covers today, approval ends access (`status:'ended', endedFor:'refund'`). Audit. |
| Webhooks (no client function) | – | – | `checkout.session.completed` → `active`, `hasMethod`, `nextPay`, invoice. `invoice.payment_failed` → `past_due` + dunning on `billing.retryDays` (emails each time); after the last → `ended`, `endedFor:'unpaid'`. `invoice.paid` → `active`. `charge.refunded` → invoice `refunded`. All handlers idempotent on Stripe event id. |
| `billing.mockProviderInfo()`, `billing.confirmMockPayment({ outcome })` | – | – | **Mock only** (stand-in provider page). |

### Staff (portal)

| Function | Caller | Output | Backend must check / do |
| --- | --- | --- | --- |
| `admin.refundRequests({ status })` | finance, owner | `Refund[]` + family name, invoice ref | – |
| `admin.decideRefund(id, { approve, note })` | finance, owner | `Refund` | Only `review`. Approve → Stripe refund, apply `endsAccess`. Email the parent. Audit with staff id. |

## Sign-up with verified parental consent (`mock/onboarding.js`)

`SignUp` = `{ id, status: 'email_sent'|'email_ok'|'exists'|'review'|'verified'|'refused'|'done', email (masked), method,
reviewBy, children: [{ firstName, age }] }`. Tied to the device that started it (other devices get `not_found`).

| Function | Caller | Input | Output | Backend must check / do |
| --- | --- | --- | --- | --- |
| `family.signUp(d)` | anyone | `{ idempotencyKey, parent:{ firstName, email }, children:[{ firstName, age, likes, squadId, wait }], tz, language, plan, consent:{ version, agreed:[items] } }` | `SignUp` | Same key → same sign-up (no duplicates on retry). Ages within `ageBands` (`reason:'age_range'`, `index`); ≤ `limits.childrenPerFamily`; `consent.version === policy.version` (`reason:'version'`); every `consent.items` agreed. Nothing is created yet. Emails a 6-digit code. Rate limit per IP/email. |
| `family.signUpStatus(id)` | same device | – | `SignUp` | – |
| `family.resendSignUpCode(id)` | same device | – | `SignUp` | New code; old one invalid. Rate limit. |
| `family.confirmSignUpEmail(id, code)` | same device | code | `SignUp` (`email_ok` or `exists`) | Tries/lock as `auth.confirmCode`. `exists` if the email already has an account (don't reveal more). |
| `family.verifyConsent(id, { method, signature, form })` | same device | `card_check` or `signed_form` (+ full-name signature + uploaded file) | `SignUp` (+ `providerUrl` for card check) | Only after `email_ok`. Card check: Stripe SetupIntent/PaymentIntent for `consent.cardCheck[currency]`, refunded at once; nothing saved. Signed form: store the upload privately, `status:'review'`, `reviewBy = now + reviewHours`. |
| `family.finishSignUp(id)` | same device | – | `SignUp` + `family` and a parent session | Only `verified`. Creates user, family (trial, `trialEnds = now + trial.days`), children, squad places or waiting list, and the consent record. Idempotent (`done` returns the same family). |
| `family.addChildren({ children, consent, idempotencyKey })` **step-up** | parent | as sign-up | `Child[]` | Same checks; one consent record per call (`method:'reconfirm'`, based on the family's verified consent). Same key → same children. |
| `admin.consentReviews()` | safeguarding, owner | – | sign-ups in `review` | – |
| `admin.decideConsent(id, { approve, note })` | safeguarding, owner | – | `SignUp` | `verified` or `refused`; email the parent; audit. |
| Webhook: card check result | – | – | – | Sets `verified` (or keeps `email_ok` with a decline count). |

## Consent records

`Consent` = `{ id, version, at, method: 'card_check'|'signed_form'|'reconfirm', verification: { ref, at, basedOn },
emailConfirmedAt, agreed: [items], childIds, status: 'active'|'superseded'|'withdrawn', withdrawals: [{ childId, at }] }`.
Kept for the life of the account plus the safeguarding period (proof of consent).

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `family.consents()` | – | `{ currentVersion, changes, needsRenewal, list: Consent[] }` | Newest first. |
| `family.renewConsent({ agreed })` **step-up** | all `consent.items` | `Consent` | New record for `policy.version`, old one `superseded`; updates `family.consent`. Shown when the policy version changes (banner in parent and account). |
| `family.withdrawConsent({ childId })` **step-up** | child id | `DataRequest` | Same as `scheduleDeletion` with reason `consent_withdrawn`; last child → whole family. Collection stops at once. |

## Data rights

`DataRequest` = `{ id, type: 'export'|'delete', scope: 'family'|'child', childId, reason, at, executeAt, status:
'scheduled'|'done'|'cancelled'|'open' }`.

| Function | Input | Output | Backend must check / do |
| --- | --- | --- | --- |
| `family.revealCode()` **step-up** | – | `{ code }` | `family.get` should stop returning `code` (core change). |
| `family.rotateCode()` **step-up** | – | `{ code }` | Old code stops working; signed-in children stay signed in. Audit. |
| `children.correct(childId, { firstName, age })` | letters only, age in bands | `{ child, movedOut }` | New age band → leaves squad (`movedOut`), parent picks a new time. |
| `children.dataSummary(childId)` | – | `{ childId, sections:[{ key, count, keep:{ days|years|while } }], afterEnd }` | "What we store about your child". Counts from the same records the parent app shows (weeks of scores, weekly reports with recaps merged, attendance); retention from config. The export (`family.exportPackage`) holds the same scores, reports and attendance (`attendance[].weeks` and `.sessions`). |
| `children.trialRecap(childId)` | – | recap | (existing in mock) |
| `family.exportPackage()` **step-up** | – | `{ id, createdAt, expiresAt, fileName, manifest, data }` | Built server-side, logged as a request. Holds the family's own data only: never other children's names or words, never the family code or card data. Real: a background job writes the file to private storage and emails a link valid `privacy.exportLinkDays` days. |
| `family.scheduleDeletion({ scope, childId, reason })` **step-up** | `family` or `child` | `DataRequest` | Stops sessions and sign-in at once (children `suspended`, squad places released), billing frozen (Stripe subscription cancelled at once for family scope), `executeAt = now + privacy.coolingOffDays`. Child scope lowers the next charge. Email the parent. |
| `family.cancelDeletion(requestId)` | – | `DataRequest` + `{ waitingList }` | Before `executeAt`. Gives the squad place back if still free, else waiting list. |
| `family.dataRequests()` | – | `DataRequest[]` | – |
| Job: run deletions | – | – | At `executeAt`: delete profile, progress, reports, Ladder steps, attendance, waiting list, skips, chat; anonymise safety reports (keep `privacy.safetyYears`, no names/words); invoices keep `privacy.financeYears` with the family id replaced; delete users and threads; keep the consent record without personal fields. Audit (no personal data). |
| Job: retention | – | – | Chat after `retention.chatDays`; trial data after `retention.trialDataDays`; cancelled after `retention.cancelledDataDays`. |

## Portal pages needed (staff)

1. **Refunds** (finance, owner): list `admin.refundRequests({ status:'review' })`; approve/refuse with a note via `admin.decideRefund`; show invoice, family, reason, whether it ends access.
2. **Consent reviews** (safeguarding, owner): list `admin.consentReviews()`; view the uploaded form and signature; approve/refuse via `admin.decideConsent`; SLA = `consent.reviewHours`.
3. **Data requests** (owner, safeguarding): scheduled deletions and exports from `db.dataRequests` with `executeAt`, status, scope; a read-only consent record viewer per family; requests by email to the privacy lead logged by hand with the `privacy.answerDays` deadline.


## Phases 5–7: free months, gifts, local payment methods, family choices

### Credits on invoices
Before each charge the server applies, in order: **gift months** (one month of the gift's plan per month, for up to
`gift.children`), the **welcome discount** (`config.referral.discountPct`, the referred family's first paid month,
once), then **one referral free month** from `db.referralCredits[familyId]` (a credit is `status: 'held'` with
`availableAt` = the referred family's first payment + `config.refunds.windowDays`, and only then `available`; if that
payment is refunded the credit is voided, and if it was already used its value is added to the referrer's next invoice
as `owed`. `credits.referralHeld = [{ months, availableAt }]` in the summary) (`[{ id, referralId, months, left, at,
status: 'available'|'used'|'void', invoiceIds }]`). Invoices gain `subtotal`, `credits: [{ kind: 'gift'|'welcome'|
'referral', amount, pct?, ref? }]` and `method`. A €0 invoice is not refundable. `billing.summary` gains `method`,
`giftOnly` (active with no payment method) and `credits: { gifts, giftMonths, referralMonths, welcome, next (a preview of
the next invoice), coveredUntil }`. When gift months run out and there is no method, the plan ends (`endedFor: 'gift'`).

### Referral credit
When a referred family's first payment succeeds (`referral.creditOn: 'first_payment'`), its `familyReferrals` record
goes `pending → credited` and the referrer gets `config.referral.freeMonths`. More than `config.referral.maxPerYear`
months in 12 months: `capped`. Refunding that first payment voids the free month if unused
(`config.referral.voidOnRefund`). Repeated webhooks change nothing. The referrer's view is `referrals.mine` (parent app).

### Gifts — `gifts.*` (Phase 7)
- `buy({ idempotencyKey, plan, months, children?, recipientEmail, buyerEmail?, fromName, message?, sendAt?, tz? })` →
  `{ gift, providerUrl }`. Anyone; a signed-in parent's email is the buyer's. `months` from `config.gifts.months`.
- `mockProviderInfo(id)`, `confirmMockPayment(id, { outcome, method })`: stand-in provider page. Paid → `status:
  'scheduled'`, a code `GIFT-XXXX-XXXX`, `expiresAt = paidAt + gifts.validDays`; Tabby adds `instalments: { n, each }`.
- A scheduled job emails the code on `sendAt` (`status: 'sent'`).
- `peek(code)` (anyone): `{ code, plan, months, children, fromName, message, status: 'ready'|'redeemed'|'expired',
  expiresAt }` — never the buyer's email.
- `redeem(code)` (parent): a family in trial/ended whose children the gift covers starts the plan at once with a $0
  invoice and no card; otherwise the months wait as credit. Same family again: `{ again: true }`. Errors `invalid` with
  `reason: 'redeemed'|'expired'`.
- `mine()`, `refund(id)`: the buyer's gifts; refund only if unredeemed and within `gifts.refundDays` of paying.

### Payment methods (Phase 6)
`config.paymentMethods = { card: { regions: '*' }, apple_pay: { regions: '*' }, mada: { regions: ['sa'], currencies:
[…] }, tabby: { regions: ['gulf','sa'], currencies: […], instalments: 4, minMonths: 3 } }`. `M.methodsFor({ tz,
currency, months })` decides; the provider pages offer only those, and `confirmMockPayment({ method })` refuses others
(`invalid`, `field: 'method'`). Tabby is for gifts (or plans) of at least `minMonths`. Checkout has a `setup` mode for
a gift-only family: the method is saved and nothing is charged.

### Family choices (Phase 6)
- `family.prefs()` → `{ valuesPack, avoidPrayer, squadGender: { [childId]: 'boys'|'girls' }, singleGender (offered in
  this zone), prayerTimes (a table exists for this zone) }`.
- `family.updatePrefs({ valuesPack?, avoidPrayer? })`. Used for matching; children already in a squad are not moved.
- `children.correct(id, { squadGender })` (`null` clears it). A change that no longer fits the squad moves the child out
  (`movedOut: true`). Not offered in this region: `invalid`, `field: 'squadGender'`.

### Text from config
Reminder minutes (`notify.reminderMinutes`), report day and hour (`season.reportDay`, `notify.reportHour`), news emails
(`notify.newsPerMonth`), pause reminder (`billing.pauseReminderDays`), bank refund days (`refunds.bankDays`) and help reply
hours (`contact.replyHours`).
