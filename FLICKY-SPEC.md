# Flicky functional spec

What Flicky must do, in plain words. This spec has no code, no screenshots and no copied text. Build everything from it, from scratch. Where it is silent, decide and record the choice in `DECISIONS.md`.

## 1. Product in one paragraph

Flicky is a thinking sport for kids aged 8–16. Kids join a small **squad** (up to 12 on Playground, 10 on Squad Live) and meet twice a week to argue real, age-appropriate questions. **Flick**, an AI character, scores the quality of each reason and asks a follow-up question, but never gives the answer. Kids earn **Sparks**, climb **the Ladder** and play 12-week **Seasons** that end in a finale, with matches between cities and countries. Parents get a short report every Saturday covering two scores: **Logic** (how well the child reasons) and **Character** (how they treat others while reasoning). Families pay monthly.

**Markets:** global English first, then the Gulf (UAE, Saudi Arabia) in Arabic. Not Indonesia for now.

## 2. Plans

All prices live in config so they can be tested.

| Plan | Format | Starting price to test |
| --- | --- | --- |
| **Playground** | Flick runs the session. Text (voice later), 30 min, twice a week, squads of up to 12 | $19/month |
| **Squad Live** | A certified facilitator plus Flick. Voice and video, 45 min, twice a week, squads of 10 | $79/month |

Both plans include a free trial with no card, weekly parent reports, the Season and the Ladder. Nothing renews unless the parent chooses a plan.

## 3. Who uses it

- **Parent:** pays, consents, schedules and reads reports.
- **Kid:** plays. Signs in with a family code, with no email or password.
- **Facilitator:** runs Squad Live sessions.
- **Admin (Flicky staff):** runs operations.
- **School:** later, runs Flicky as a club.

## 4. A session

Each session works through one question picked from a bank, filtered by age band and language. It has these rounds:

1. **Take a stand:** yes, no or it depends.
2. **Give your reason:**
   - A reason earns 1 Spark.
   - A real example backing it earns 2 more.
   - Flick replies to each answer with one short question, such as "What makes you sure?" or "What would someone who disagrees say?"
3. **Face-off:** when two kids on opposite sides each reach 3 Sparks in a round, their reasons go head to head and the squad votes for the stronger reason. The winner moves up the Ladder.
4. **Catch Flick:** Flick makes an argument with one hidden flaw, such as a made-up fact, a weak example or an attack on the person. The first kid to name the flaw and explain it earns Sparks.
5. **Rethink:** kids can change their stand. Changing for a good reason earns 2 Sparks and a Character point (Humility).

Anytime during a session:
- **Challenge Flick:** a kid can dispute a score by giving a reason. The facilitator rules on Squad Live; a second AI review rules on Playground. A successful challenge earns a Character point (Fairness).

**Character points** are awarded by Flick, and by the facilitator on Squad Live, for:
- **Honesty:** admitting what you don't know
- **Fairness:** giving the other side a real hearing
- **Humility:** changing your mind for a good reason
- **Kindness:** disagreeing without attacking the person

## 5. The Ladder and Seasons

- Each squad has a Ladder: a visible ranking that moves with the Sparks and Face-offs won in each session. A kid can drop at most one step per session, so missing one isn't punished hard.
- A Season lasts 12 weeks. It ends in a finale session, and the top kids from different squads can play matches across cities and countries.
- **Badges** reward thinking habits, for example: first example, 5 sessions in a row, brave mind-change, fair listener, caught Flick.
- **Daily practice:** short solo puzzles, 3–5 minutes, that keep a streak going between sessions.

## 6. Parents

- **Saturday report:**
  - Logic and Character scores, week by week
  - The child's best reason of the week, word for word
  - A Character highlight
  - One question to ask at dinner
- **Reasoning check:** a short assessment in week 1 and week 12, with the results in the report.
- **Privacy:** parents see reasons, scores and reports, but not full chats, except what was said in a safety incident involving their child.
- **Account:** schedule, add a child, change plan, cancel, billing history, export data, delete the account.

## 7. Onboarding

The parent does these steps:
1. Creates an account.
2. Gives verified consent and passes the age check.
3. Adds a child: first name, age band (8–10, 11–13, 14–16), language and values pack.
4. Picks a time slot.
5. Starts the trial.

The kid gets a family code, picks an avatar, meets the squad and agrees to the squad's promises (to be written fresh).

**Friend links:** a parent can create an invite link so friends join the same squad.

## 8. Facilitator console (Squad Live)

- Live view of every kid's stand, reason, Sparks and Ladder position.
- Actions: spotlight a reason, award Character points, rule on Challenge Flick, mute or remove a participant, report a safety concern in one tap.
- Attendance, schedule, requests to swap or cover a session, and short notes after each session.
- Later: an AI assistant that flags quiet or upset kids, and one facilitator supervising 3–4 Playground squads.

## 9. Admin

- **Squads:** create, fill, rebalance and change the question.
- **People:** families, kids, facilitators (application, background check and certification status), schools.
- **Safety:** incident queue, handling, notes and an audit log.
- **Billing:** plans, refunds, prices (config), discount codes.
- **Content:** question bank by age, language and values pack; Catch Flick arguments; the rubric.
- **Reports:** attendance, average Logic and Character gains, renewals.
- **Partners:** referral and commission tracking.

## 10. Flick (AI) behaviour

- Runs only on the server.
- For each kid message, Flick returns structured data:
  - Sparks awarded
  - The rubric item matched
  - One feedback line of 15 words or fewer, in kid-friendly language
  - One follow-up question
  - A Character point, if earned
  - A safety flag
- Never gives the answer or takes a side on the question.
- A safety filter checks every message.
- **Evaluation set:** at least 200 labelled kid answers. Accuracy is reported in admin and has to stay above an agreed threshold before launch.
- **Fairness check:** test that Flick scores the same way across accents, languages and opinions.

## 11. Gulf version (after the pilot)

- Arabic, with right-to-left layout.
- The Character (Akhlaq) values pack.
- Option for all-boys or all-girls squads.
- Scheduling that avoids prayer times.
- Local payments: Apple Pay, mada, Tabby.

## 12. Website

Every word is written fresh, in Flicky's own playful voice. It should explain:
- what Flicky is
- a playable sample round
- how a session works
- how a Season works
- the Logic and Character scores
- parents and safety
- plans and FAQ

The brand, mascot, colours and type are new, designed from blank pages.
