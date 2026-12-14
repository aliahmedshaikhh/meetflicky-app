# Admin portal API (`admin.*`)

Functions the admin portal (`portal/`) calls. Today they live in the mock backend (`mock/portal.js`, data in
`mock/portal-seed.js`). The real backend must implement the same names, inputs and outputs, and enforce every rule in
the "Backend must" column on the server: the portal hides nothing with CSS; it only renders what the API returns.

All functions return a Promise and reject with `Flicky.ApiError` codes: `signed_out`, `forbidden`, `not_found`,
`invalid` (with `field`), `unavailable`. Every write is recorded in the audit log (`db.audit`, `Flicky.mock.audit`).

## Who may do what

Staff accounts have `role: 'admin'` and a `staffRole`. The matrix below is the single source of truth (it is
`MATRIX` in `mock/portal.js` and is served to the portal by `admin.permissions()`; Settings > Team and roles shows it).

| Permission key | Meaning | owner | safeguarding | support | finance | programme |
| --- | --- | :-: | :-: | :-: | :-: | :-: |
| `students` | See students and scores (children's first names, ages, scores, guardians) | ✓ | ✓ | ✓ | – | ✓ |
| `transcripts` | See session transcripts (Phase 2) | ✓ | ✓ | – | – | – |
| `safety` | See and act on safety flags, incidents, consent, data requests | ✓ | ✓ | – | – | – |
| `billing` | Billing, plans, referral codes, facilitator pay | ✓ | – | – | ✓ | – |
| `programme` | Edit questions and squads (place/move children, assign facilitators, schools) | ✓ | – | – | – | ✓ |
| `message` | Message families, reply to support tickets | ✓ | ✓ | ✓ | – | ✓ |
| `observe` | Observe a live session (read-only; may only flag a child, mark a flag seen (`flagSeen`) or end the session). Same roles as `live.join` for staff | ✓ | ✓ | – | – | ✓ |
| `settings` | Change settings and roles, see the audit log and staff security | ✓ | – | – | – | – |
| `juniors` | Approve or decline junior facilitator applications (Phase 7) | ✓ | ✓ | – | – | ✓ |

Pages each role may open (owner: all 17):

| Page | Roles besides owner |
| --- | --- |
| overview | all staff |
| sessions | safeguarding, support, programme |
| safety | safeguarding |
| students | safeguarding, support, programme |
| guardians | safeguarding, support, finance |
| facilitators | safeguarding, programme |
| schools, squads, placement | safeguarding, support, programme |
| questions, flick | safeguarding, programme |
| billing, referrals | finance |
| analytics | finance, programme |
| messages | safeguarding, support, programme |
| events (squad vs squad, finales, seasons, tournaments) | safeguarding, support, programme |
| settings | (owner only) |

Page keys stay stable; the portal shows some under spec §9 names: `students` = **Kids**, `guardians` = **Families**,
`questions` = **Content** (question bank by age, language and values pack; Catch Flick arguments; the rubric),
`analytics` = **Reports** (attendance, average Logic and Character gains, renewals), `referrals` = **Partners**
(codes, commission and payouts). Billing has **Plans and prices** (read from config) and **Discount codes** tabs.

The `school` role (a partner school's contact) only has `admin.schoolView()`.

Privacy rules the backend must keep:
- **No religion, ethnicity or health fields** (CLAUDE.md §4). The family and child records have no such keys, there is no
  permission or API for them, and no export holds them. Values packs (e.g. Character (Akhlaq)) are a squad setting, not a
  fact about a family.
- **Guardian gender and emergency contacts are not collected.** There are no fields for them.
- **CSV exports** are built by the server (`exportStudents`) and contain only the columns listed there.
- Staff two-step sign-in cannot be switched off (`saveSettings({ staffTwoFactor: false })` and
  `profile.update({ twoFactor: false })` both reject with `forbidden`).
- Reference numbers use `FL-` (safety items: `FL-S-1234`).

## Functions

Notation: `→` output. "Who" is the permission key or page from the tables above.

### Session and overview
| Function | Input | Output | Who | Backend must / notes |
| --- | --- | --- | --- | --- |
| `permissions()` | – | `{ roles, matrix:[{key, roles}], pages:{page:[roles]}, me:{staffRole, perms, pages}, idleMinutes }` | any staff | Derive from the stored role on every call; never trust the client. |
| `overview()` | – | `{ counts:{guardians, students, squads, reportsWeek}, newThisWeek, trend:{guardians:[8], students:[8]}, squads?, sessions?:[{squadId, at, holiday}], movers?, latest?, attention:{noSquad?, inactive?, openSeats?, highFlags?, checks?} }` | any staff | Each optional part only when the role has the matching page/permission (`squads` page, `students`, `safety`, `facilitators` page). `sessions` (with `squads`): every squad's sessions from a day ago to two days ahead, from the shared schedule (`M.slots`; holidays marked, skips left out, `schoolHours:true` when a session falls in school hours for the squad's age band: the page shows it with a warning; session rows from `squad()` and `sessions()` carry the same flag). The page never works out a schedule itself. |
| `search(q)` | text | `[{kind, id, label, …}]` (max 12; kinds: student, guardian, squad, facilitator, school, question, ticket) | any staff | Search only record types the role may see. |
| `notifications()` | – | `[{id, kind:'flag'\|'check'\|'ticket'\|'request', ref, at, read, …}]` | any staff | Built per role (flags/requests: `safety`; checks: facilitators page; tickets: messages page). |
| `markNotificationsRead(ids)` | `[id]` | `{ok}` | any staff | Per user. |

### People
| Function | Input | Output | Who | Backend must / notes |
| --- | --- | --- | --- | --- |
| `students()` | – | `[{id, firstName, age, colour, familyId, guardianName, squad, logic, character, evidence, lastAt, since, gain}]` | `students` | First names only; no surnames for children. |
| `student(id)` | child id | row + `{language, world, tz, plan, guardian:{familyId, name, email}, squad:{…, days, time, tz, facilitator, question}, next, history:[{at, logic, character, evidence}], attended, booked, badges, rank, note, siblings, reports, flags?}` | `students` | `flags` only with `safety`. `next`: the squad's next session (ms) from the shared schedule, holidays skipped. History comes from session results (Phase 2). |
| `guardians()` | – | `[{id: familyId, name, email, colour, plan, status, since, childCount, children?}]` | guardians page | `children` (first names) only with `students`. |
| `guardian(familyId)` | family id | `{…, language, tz, pausedUntil, nextPay, trialEnds, consent:{status, version, at}, referral, children?, tickets?}` | guardians page | `tickets` only with messages page. |
| `setPlan(familyId, plan)` | plan id | `{plan}` | `billing` | Phase 4: also change the subscription at the payment provider. |
| `pausePlan(familyId, days)` | one of `config.pauseOptions` | `{status, pausedUntil}` | `billing` | Phase 4: pause billing at the provider. |
| `resumePlan(familyId)` | – | `{status}` | `billing` | |
| `messageFamilies({childIds?, familyIds?, subject, body})` | | `{n}` families | `message` | Sends email to each family's guardians; queue in outbox. |

### Squads and placement
| Function | Input | Output | Who | Backend must / notes |
| --- | --- | --- | --- | --- |
| `squads()` | – | `[{id, name, colour, ageBand, type, tz, language, days, time, max, count, facilitator, question, nextQuestionId, avgLogic, avgCharacter}]` | squads page | `days` are weekdays (0 = Sunday) and `time` is local to the squad's own `tz`. |
| `createSquad({name, type, ageBand, language, valuesPack, tz, days, time})` | | squad row | `programme` | Name unique (`invalid`, `exists`); `days` must number the plan's `perWeek`; `max` is the plan's `squadMax`; starts empty, no facilitator. |
| `squad(id)` | | row + `{members:[{id, firstName, colour, logic, character}], waitlistMatches, upcoming:[session], past:[session + rows]}` | squads page | `upcoming`: next 6 sessions (holidays included) plus a running demo. `past`: up to 8 sessions with attendance, newest first; `rows: [{childId, firstName, colour, attended, minutes, late}]`. |
| `sessions({days = 7})` | | `[session]` from 3 h ago for `days` days, every squad | sessions page | session = `{id, squad:{id, name, colour, tz, type}, date, at, minutes, holiday, demo, facilitator, sample, attendance:{came, of, late}\|null, status:'planned'\|'open'\|'live'\|'ended'\|'holiday', round?, roundName?, online?}`. Status comes from the live session row (prototype: localStorage `flicky-live:<id>`). |
| `attendance(sessionId)` | | `[{childId, firstName, colour, attended, minutes, late}]` | sessions page | Staff see first names. |
| `moveChildren(childIds, squadId)` | | `{moved}` | `programme` | The squads.match rules: same age band (`invalid`, `field:'squadId'`, `ageBand`), same plan as the family (`invalid`, `plan`), not during school hours for the child's age band in the family's zone (`invalid`, `reason:'schoolHours'`, `ageBand`, `children`; `config.matching.schoolHours`), seats up to `config.plans[type].squadMax` (a squad's own `max` can only be lower; `invalid`, `free`). The portal asks the person to confirm (child, squad, first session in the child's time) before it calls this. |
| `placement()` | – | `{waitlist:[{id, firstName, age, ageBand, colour, plan, tz, language, world, since, source, matches:[{squad, local:{time, days, tz, next}, reasons:[{k:'age'\|'plan'\|'lang'\|'langDiff'\|'local'\|'seats' (places free), …}]}]}], squads:[row + {free, fits:[childId]}]}` | placement page | Matches are `squads.match` (rules in docs/api/onboarding.md) minus squads that meet during school hours for the child's age band (`config.matching.schoolHours: {days:[weekday], bands:{'<band>':{from:'HH:MM', to:'HH:MM'}}}`, school days and times in the family's zone), top 3. `local.next` is the first real session (holidays skipped). `fits`: waiting children (oldest first) who match the squad, up to its free seats; the page's "Fill gaps" button moves them with `moveChildren`. |

**Observing a live session** uses the core `live.join(sessionId)` as staff (owner, safeguarding, programme). The portal shows
the round, rows (first names) and feed, and sends only `{type:'flag', childId}` and `{type:'end'}`; the server rejects
anything else from an observer. Leaving the drawer calls `room.leave()`.

### Referral codes (`billing`)
| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `referrals()` | – | `{currency, kinds, codes:[{code, kind, partner, email, discountPct, commissionPct, months, link, signups:{planId:n}, uses, active}], totals:{uses, discount, commission}}` | Totals use each plan's price from config, per month. `link` = `config.links.partner/CODE`. |
| `createReferral({code, kind, partner, email, discountPct, commissionPct?})` | | code + `link` | `code` 3–20 of A–Z 0–9 -, unique (`invalid` + `exists`); `kind` one of `config.partners.kinds` (school, tutoring, community, other); discount 0–`partners.maxDiscountPct`, commission 0–`partners.maxCommissionPct`, default the kind's `commissionPct`. Partners refer families only. |
| `toggleReferral(code)` | | `{active}` | Only affects new checkouts. |

### Safety (`safety`)
Records use the shared `db.safety` shape (see the brief): `{ id, ref:'FL-S-…', at, squadId, childIds, category, severity, quotes, actions, note, by, source, status:'open'|'handled'|'escalated', handledBy?, outcome? }`.
| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `safetyFlags()` / `safetyFlag(id)` | | `[{id, ref, at, category, severity, priority:'urgent'\|'high'\|'medium'\|'low', kinds, sessionId, status, source:'flick'\|'child'\|'facilitator'\|'parent', note, actions, outcome, handledBy, squad, about:[{id, firstName}], children:[{id, firstName, age, colour, guardianName}], quotes:[{childName, text}]}]` | Open first, then priority (urgent first), then newest. `priority` falls back to `severity` for older records. `about` = children a child's report is about (`aboutIds`); they are not repeated in `children`. |
| `actOnFlag(id, action, note)` | action: warn, guardian, mute, remove, escalate, dismiss | flag | Adds an incident record; `escalate` sets `escalated`, others `handled`. The real backend also notifies the safeguarding lead / guardian. |
| `incidents()` | | `[{id, at, by, text?, action?, note, flagRef, childName}]` | |
| `consents()` | | `{currentVersion, list:[{familyId, guardianName, children, status:'given'\|'missing'\|'renew', version, at}]}` | Version compared with `config.policy.version`. |
| `remindConsent(familyId)` | | `{sent}` | Emails the guardian. |
| `dataRequests()` | | `{answerDays, coolingOffDays, types, list:[{id, familyId, guardianName, type:'export'\|'delete'\|'correct'\|'other', scope:'family'\|'child', child, reason, via:'app'\|'email', at, executeAt, dueAt, status:'open'\|'scheduled'\|'done'\|'cancelled', doneAt, note}]}` | Shared `db.dataRequests`. `dueAt` = `executeAt` when scheduled, else `at + privacy.answerDays`. Open first, then scheduled. |
| `completeDataRequest(id, {note})` | | `{status:'done'}` | Only `open` requests (`invalid` otherwise; `again:true` if already done). Scheduled deletions run by themselves after the cooling-off period. |
| `logDataRequest({familyId, type, note, receivedAt, key})` | | request row | A request that came by email or letter. `receivedAt` within the last `answerDays`. Safe to retry with `key`. |
| `familyConsents(familyId)` | | `{familyId, guardianName, currentVersion, items, status, list:[{id, version, at, method, verification:{ref,at}, agreed, children, status, withdrawnAt}], shared}` | Proof of consent, read-only. `shared` = number of share consents (`db.shareConsents`). |
| `consentReviews()` / `decideConsent(id, {approve, note})` | | (mock/onboarding.js) | Signed forms waiting; deadline `consent.reviewHours`. |
| `consentForm(signupId)` | | `{id, fileName, signature, at, reviewBy, url, children:[{firstName, age}]}` | Audited (`consent.viewForm`). The real backend returns a short-lived private `url`. |

### Facilitators
| Function | Input | Output | Who | Notes |
| --- | --- | --- | --- | --- |
| `facilitators()` | – | `{stages, team:[{id, name, email, country, since, avail, rating, reviews, sessionsThisMonth, late, missed, check:{validTo, status:'ok'\|'expiring'\|'expired'}, quotes, squads, owed?}], applications:[{id, name, country, stage, at, note}]}` | facilitators page | `owed` only with `billing`: sessions × `config.payouts.perSession`. Payouts are Phase 4. |
| `facilitator(id)` | user or application id | `{kind:'team', …}` or `{kind:'application', …, stages}` | facilitators page | |
| `advanceApplication(id)` | | `{stage}` | facilitators page | Reaching `certified` creates the facilitator account (with two-step sign-in). |
| `declineApplication(id)` | | `{declined}` | facilitators page | Emails the applicant. |
| `assignSquad(userId, squadId)` | | squad row | `programme` | Only squads with `type: 'squadlive'`. |
| `inviteFacilitator(email)` | | `{sent}` | facilitators page | |

### Schools
| Function | Input | Output | Who | Notes |
| --- | --- | --- | --- | --- |
| `schools()` | – | `[{id, name, city, status:'active'\|'pilot'\|'setup', seats, used, classes, avgLogic, avgCharacter, until}]` | schools page | |
| `school(id)` | | `{…, contactName, contactEmail, classes:[{id, name, teacher, day, time, size, logic, character}]}` | schools page | |
| `addSchool({name, city, contactEmail})` | | `{id}` | `programme` | Emails the contact an invite. |
| `extendPilot(id, days)` | | `{until}` | `programme` | Pilot schools only. |
| `schoolView()` | – | `{school:{name, city, status, until}, classes:[{id, name, teacher, day, time, size, pupils:[{firstName, squad, attended, booked}]}]}` | `school` role | Their own school only (`session.schoolId`); pupils by first name; nothing about other schools or families. |

### Questions
| Function | Input | Output | Who |
| --- | --- | --- | --- |
| `questions()` | – | `{list:[{id, text, type:'dilemma'\|'logic'\|'flaw'\|'order', ageBand, language, pack ('all' or a values pack id), world, level, uses, reasons, minds, status:'live'\|'draft'}], plan:[{squad, ageBand, current, next}]}` | questions page |
| `question(id)` | | question | questions page |
| `createQuestion({text, type, ageBand, language, pack, world, level})` | | question (draft) | `programme` (`language` from the language list, `pack` `'all'` or a values pack id) |
| `content()` | – | `{rubric:[{id, label, means, sparks, withExample}], flaws:[{id, label}], arguments:[{id, question, flaw, text}], sparks, packs:[{id, name}]}` | questions page (staff only: Catch Flick arguments carry their hidden `flaw`, which the public config strips) |
| `publishQuestion(id)` / `archiveQuestion(id)` | | question | `programme` |
| `setNextQuestion(squadId, questionId\|null)` | | `{current, next}` | `programme` (live questions only; `null` = Flick picks) |

`uses`, `reasons`, `minds` come from session results (Phase 2/3).

### Messages and support
Support tickets are `db.threads` records with a `status` (`open`, `waiting`, `closed`) and `staffUnread`.
| Function | Input | Output | Who |
| --- | --- | --- | --- |
| `tickets()` | – | `{list:[{id, subject, familyId, guardianName, status, unread, lastAt}], stats:{open, firstReplyHours, emailsThisMonth}}` | messages page |
| `ticket(id)` | | `{…, children (first names, only with students), messages:[{by, fromFamily, at, text}]}`; marks it read | messages page |
| `replyTicket(id, text, status)` | | `{status}` | `message` |
| `audiences()` | – | `[{id:'all'\|'squad:<id>'\|'inactive'\|'facilitators', kind, name?, n}]` | messages page |
| `templates()` | – | `[{id, name, desc, subject, body}]` | messages page |
| `broadcast({audience, subject, body, inApp})` | | `{n}` | `message` |
| `sent()` | – | `[{id, at, subject, audience:{kind, name?}, n, by}]` | messages page |

### Billing (`billing`)
| Function | Output | Notes |
| --- | --- | --- |
| `subscriptions()` | `{currency, list:[{familyId, guardianName, plan, status, children, monthly, nextPay, trialEnds, pausedUntil}]}` | `monthly` = plan price × children for active/trial plans. |

**Phase 4 (payments):** invoices, failed payments and retries, refunds (the portal will use its in-app confirm dialog),
facilitator and partner payouts. The portal shows a designed empty state for these tabs until then. Invoice numbers
must use `FL-`.

### Students CSV
| Function | Input | Output | Who |
| --- | --- | --- | --- |
| `exportStudents(ids?)` | child ids (all if empty) | `{columns:['firstName','age','guardian','squad','logic','character','evidence','lastSession'], rows}` | `students` (no private field) |

### Settings, team, security, audit (`settings`, owner only)
| Function | Input | Output | Notes |
| --- | --- | --- | --- |
| `settings()` | – | `{currency, prices:{plan:amount}, minutes:{plan:n}, trialDays, perSession, chatDays, idleMinutes, taxPct, worlds:{world:bool}}` | Prices, trial, pay and chat retention are config values (`config.plans`, `config.trial`, `config.payouts`, `config.retention`). |
| `saveSettings(patch)` | any of the above; `staffTwoFactor:false` is refused | `{saved}` | The mock stores config changes in `db.configPatch` and applies them on load of the portal; the real backend updates config for every app. |
| `team()` | – | `{roles, staff:[{id, name, email, staffRole, twoFactor}], invites}` | |
| `setStaffRole(userId, role)` | | `{staffRole}` | The owner's role can't be changed; `owner` can't be granted here. |
| `inviteStaff({email, role})` | | `{sent}` | |
| `security()` | – | `{staffTwoFactor:true, signins:[{name, device, city, at, ok}], staff}` | |
| `signOutOthers()` | – | `{done}` | Revokes other sessions. |
| `audit()` | – | latest 60 `[{id, at, by, role, action, detail}]` | |

## Phases 3–7

All of these are in `mock/portal.js` unless marked. They read the shared tables other apps write and still work when
those apps' mocks are not loaded (empty lists, or `unavailable` where the rule lives in another mock).

### Flick (page `flick`: owner, safeguarding, programme)
| Function | Output | Notes |
| --- | --- | --- |
| `flickQuality()` | (mock/flick-eval.js) | `{rules:{accuracy, safety:{recall, urgentRecall, …}, minAccuracy, minSafetyRecall, passed, rubric, misses}, holdout:{samples, accuracy, safety}, model, aiOn}`. The portal's gate passes only when **both** the evaluation set and the held-out set reach `flick.minAccuracy` and `flick.minSafetyRecall` and catch every urgent line; otherwise the page shows a fail state naming each number below its threshold. A held-out set smaller than `flick.minHoldoutSamples` gets a "too few to trust" warning. (The real server should return this gate itself: `holdout.passed`.) |
| `flickFairness()` | `{at, samples, maxGap, minSamples, minAccuracy, dims:[{id:'language'\|'age'\|'side', groups:[{key, n, accuracy, enough}], gap, passed, few}], passed}` | Runs the evaluation set through the server's Flick, split by language, age band and side. Groups under `flick.fairness.minSamples` are shown, not counted. `unavailable` without the evaluation set. |

### Billing (`billing`: owner, finance)
| Function | Output | Notes |
| --- | --- | --- |
| `refundRequests({status})` / `decideRefund(id, {approve, note})` | (mock/account.js) | Only refunds in `review`. |
| `gifts()` | `{currency, refundDays, totals:{sold, paid, waiting, redeemed, refunded}, list:[{id, plan, months, children, amount, currency, status, at, paidAt, sendAt, redeemedAt, expiresAt, refundedAt, method, instalments, left, buyer, recipient}]}` | Read-only. Never returns the gift `code`; emails are masked (`n***@example`). |
| `partnerPayouts({month:'YYYY-MM'})` | `{month, currency, minPayout, payoutDay, rows:[{code, partner, kind, commissionPct, months, families, amount, status:'due'\|'carried'}], total}` | A family counts for the kind's `months` after it joined (`referral.joins[].at`). Below `partners.minPayout` it is carried. |
| `familyReferrals()` | `{freeMonths, maxPerYear, discountPct, totals, list:[{id, at, via, code, status, reason, referrer:{id,name}, referred:{id,name}, credit:{months,left,status}}]}` | `db.familyReferrals`, `db.referralCredits`. |
| `voidReferral(id, {note})` | `{status:'void', creditVoided, creditUsed}` | Takes back the free month only if unused. Repeats return `again:true`. |
| `friendLinks()` | `[{id, code, family:{id,name}, child?, squad, joined, max, createdAt, expiresAt, status:'open'\|'full'\|'expired'\|'revoked'}]` | Counts only; `child` (first name) only with `students`. |

### Questions (page `questions`; changes need `programme`)
| Function | Output | Notes |
| --- | --- | --- |
| `questionVotes()` | `{options, maxOptions, closeDay, closeTime, squads:[{squad, ageBand, tz, members, current, keys, nextClose, shortlist:{week, closesAt, closed, winner, total, options:[{key, votes}]}}]}` | Totals only, never who voted what. Closes a vote whose time has passed (`M.closeVote`). |
| `setShortlist(squadId, {options, closesAt, key})` | the shortlist | 2 to `questionVote.maxOptions` keys from the squad's age-band bank or live library questions; `closesAt` 1 h to 14 days ahead (default: next `closeDay`/`closeTime` in the squad's zone). Replacing an open vote clears its votes. Writes `db.questionShortlist[squadId] = {week, options, closesAt, closed:false}`. |
| `socialCandidates()` | `{lines:[{sessionId, feedId, text, rubric, ageBand, question, at}], skipped:{consent, name}, maxReasons}` | Best reasons (`db.highlights`) with a matching share consent (`db.shareConsents`) and no child's name. No names in the output. |
| `socialPosts()` / `createSocialPost({question, lines:[{sessionId, feedId}], key})` | post `{id, question, text, lines, status:'draft'\|'approved', at, by, approvedBy, approvedAt}` | The server writes the text. Up to `social.maxReasons` lines. |
| `approveSocialPost(id)` | post | `safety` only. Re-checks consent. |

### Reports (page key `analytics`, shown as Reports)
| Function | Output | Notes |
| --- | --- | --- |
| `reports()` | `{attendance:{booked, attended, rate, squads:[{squad, booked, rate}]}, gains:{sessions, logic, character, byBand:[{band, children, logic, character}]}, renewals:{due, renewed, cancelled, rate, trials}}` | Gains are the average change from the first to the latest of each child's recent sessions. A family is due to renew once its first month is over; free trials are not counted. |
| `reasoningSummary()` | `{checks:[{week, all:{n, hidden, score, parts}, bands:[…]}], compare:{n, avgChange, up, same, down}\|{n, hidden}, minGroup}` | Aggregates only (`db.reasoningChecks`). Groups below `analytics.minGroup` are hidden. |

### Events (page `events`: owner, safeguarding, support, programme; changes need `programme`)
Squad vs squad sessions and finales use `live.createSpecial` / `live.specials` (mock/live.js); standings use
`seasons.list` / `seasons.standings`.
| Function | Output | Notes |
| --- | --- | --- |
| `tournaments()` | `[{id, name, kind:'school'\|'squad', startsAt, status:'planned'\|'running'\|'done', entrants:[{id,name}], winner, rounds:[[{id, a, b, winner, bye, at}]]}]` | |
| `createTournament({name, kind, entrants, startsAt, key})` | tournament | Knockout; `tournaments.minEntrants`–`maxEntrants`; squads must share an age band; byes go to the top seeds. Safe to retry with `key`. |
| `recordMatch(tournamentId, matchId, winnerId)` | tournament | Winner must be in the match; locked once the next round's match has a result. |
| `clubKit()` (page `schools`) | `{minutes, groupSize, weeks, sections, promises, packName, questions:{band:[…]}}` | From `schools.clubKit`, the default values pack and the question bank. The portal turns it into a printable page. |

### Squads (`programme`)
`squads()` / `squad(id)` rows also carry `valuesPack, city, country, place:{city,country}, gender, genderAllowed,
avoidPrayer, prayerKnown, prayerClash, plan:{bonus, format}, canDebate, supervisor:{id,name}`.
| Function | Notes |
| --- | --- |
| `setSquadOptions(squadId, {valuesPack, city, country, gender, avoidPrayer})` | `gender` other than `mixed` only from `singleGender.options`, only where `singleGender.regions` covers the squad's zone, and only while the squad is empty. `country` is a 2-letter code. Usual bonus moments and format go through `live.configure({squadId, bonus, format})`. |
| `setSupervisor(squadId, userId\|null)` | Playground squads only, at most `supervision.maxRooms` each. |

### Facilitators (page `facilitators`)
| Function | Output | Notes |
| --- | --- | --- |
| `juniorApplications()` | `{helpBands:{'<teen band>':['<band>', …]}, minSessions, list:[{id, ref, at, status, why, strengths, languages, parentApproval, staff:{status,at,by,note}, child:{id, firstName?, age, ageBand, language, squad, sessions}}]}` | `pending_staff` first. First name only with `students`. `helpBands` is `config.juniors.helpBands` (a map; the old `helpsBands` key is gone); the page shows "helps ages …" from it. Records live in `db.juniorApplications`, an **array** of `{id, ref, childId, familyId, squadId, at, why, strengths, status, parentApproval:{status, at, by}, staff:{status, at, by, note}}` (`staff.status` is `pending` until staff decide). |
| `decideJunior(id, {approve, note, languages})` | application | The only staff call that decides an application (there is no `juniorApplications.decide`). Permission `juniors`. Only from `pending_staff`. Writes `status`, `staff:{status, at, by, note}`, `decidedBy`, `decidedAt`, and `languages` (default the child's language). Repeats return `again:true`. |
| `trainingOverview()` | `{modules, quality, metrics, team:[{id, name, level, since, safetyRenews, done, total, certificate, quality}]}` | Quality from `M.fac.qualityFor` (mock/facilitator.js); `quality:false` without it. |
| `facilitatorTraining(id)` / `facilitatorQuality(id)` | | `facilitatorQuality` is `unavailable` without the facilitator mock. |
| `completeTrainingModule(facilitatorId, moduleId)` | training | `programme`; only modules done with a coach (`withCoach`). |

### Programme settings (`settings`)
| Function | Notes |
| --- | --- |
| `configView()` | `[{id, keys:[{path, value, edit?:{min,max}}]}]`: every config key the Phase 3–7 pages use, grouped. |
| `saveSettings({config:{path:value}})` | Owner only. Whole numbers within the limits listed by `configView` (`consent.reviewHours`, `privacy.answerDays`, `privacy.coolingOffDays`, `refunds.windowDays`, `referral.*`, `questionVote.options`, `analytics.minGroup`, `catchup.days`, `supervision.maxRooms`, `tournaments.maxEntrants`, `gifts.refundDays`). Safety thresholds are not editable here. |

### Overview
`overview().attention` also has `consentReviews` (safety), `refunds` (billing) and `juniors` (juniors); `highFlags`
now means priority high or urgent.

## Later phases (no API yet; the portal shows a clear empty state)
- **Sessions page:** schedule, live status, attendance and observing are built (Phase 2). Transcripts (`transcripts` permission) come later.
- **Billing** invoices and facilitator payouts come from the payment provider.

## Sign-in
Staff and school contacts use the shared auth functions: `auth.emailLink(email)` → email → `auth.verifyLink(token)` →
`{needs2fa, userId}` → `auth.verify2fa(userId, code)`. The page boots with `roles: ['admin', 'school']`. Idle
sign-out (`permissions().idleMinutes`) calls `auth.signOut()`.
