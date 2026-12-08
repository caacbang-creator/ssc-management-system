# DAGITAB — CSPC Student Organization Management System

**One place for every student organization in CSPC.** *Dagitab* is Filipino for *spark*.

A web system for the **Student Affairs and Services Office (SASO)** of Camarines Sur Polytechnic Colleges and every
student-led organization it oversees. Organizations send activity proposals, financial reports and accreditation
documents online. SASO staff review them, and the SASO head gives the final approval. Students join organizations,
register for events and get help. The Supreme Student Council (SSC) also runs campus services for every student:
concerns, appointments, item borrowing and office duty.

CCIT 106 — Campus System, Round 2 (SY 2026–2027). Licence: MIT.

**Watch it:** a 1:53 promo video plays on the **About DAGITAB** page (`/welcome`, file `public/video/dagitab-promo.mp4`).

## Highlights

| Feature | What it does |
|---|---|
| **Approvals that move on their own** | Officer drafts → org President approves → SASO staff review (and may endorse) → SASO head approves → published. Every step is recorded. |
| **Accreditation without folders** | One checklist of the nine required documents per school year. SASO ticks each one, returns with remarks, and a tracker shows who has not complied. |
| **One calendar, no double bookings** | Every published activity on one campus calendar. Venues have open days and hours, and a booked venue is refused. |
| **DAGI, the help assistant** | Answers from SASO's own FAQ (69 starter entries, with follow-up questions) and passes anything else to SASO staff. No AI service. |
| **And more** | Student dashboard, joining organizations, elections, item borrowing, anonymous concerns, financial reports, resolutions, members and officers, notifications, statistics and semester report (CSV), profile pictures, "Download my data". |
| **Security** | Each organization sees only its own records (404 otherwise), bcrypt passwords, CSRF tokens, CSP headers, login rate limit, e-mailed two-step sign-in, audit log, reported uploads hidden after three reports. |

## Stack

CCIT 106 Weeks 2–16: Node.js, Express 4, EJS (server-side pages), MySQL / MariaDB with `mysql2`,
express-session + bcrypt, multer (uploads), nodemailer (e-mail), Vitest + SuperTest (tests). Plain CSS.
One small progressive-enhancement script, `public/js/app.js` (C85): every page still works without it.
No framework, no ORM, no AI service. Why each was chosen: `docs/decisions.md`.

## Who can do what

| Account | Can |
|---|---|
| Visitor | Read public pages: About DAGITAB, organizations, news, events, calendar, published documents; track a concern by its code |
| Student | Register (`@my.cspc.edu.ph`), join organizations, register for events, vote, send concerns, book SSC services, ask DAGI |
| Organization officer | Per position, inside **their own** organization only: news, events, members, reports, resolutions, documents, accreditation |
| SASO staff (moderator) | Check accreditation documents, endorse (optional) or return activity proposals and financial reports, edit DAGI's FAQ |
| SASO head (admin) | Give the final approval; register organizations, set their status, assign Presidents, start the school year |
| System administrator (superadmin) | Create SASO accounts, change office roles, lock / unlock accounts, review reported uploads, read the audit log — never organization records |

The full permission tables are in `CLAUDE.md` §4–4a and `docs/requirements.md`.

## Run it on your computer

Requirements: Node.js 22 or 24 and XAMPP (MySQL / MariaDB).

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in. `.env` is git-ignored: **never commit it**.
   - `SEED_PASSWORD`: any demo password (every demo account gets it)
   - `SESSION_SECRET`: at least 32 random characters. Make one with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - leave `SMTP_HOST` empty: e-mails (and two-step codes) are then only written to the console
3. Start MySQL in the XAMPP Control Panel.
4. `npm run db:reset` — builds the database named in `DB_NAME` (default `ssc_db`) with **fake** demo data,
   including DAGI's starter FAQ. **It deletes everything already in that database.**
5. `npm run dev` (restarts when you save a file) or `npm start`, then open http://localhost:3000

### Demo accounts (all use `SEED_PASSWORD`)

| Who | E-mail |
|---|---|
| SSC President | `jodelatorre@my.cspc.edu.ph` (two-step sign-in) |
| SSC VP Internal / PIO (PRO) / Treasurer / Secretary | `raabonal@` / `casalvadora@` / `rjsernal@` / `matulabot@my.cspc.edu.ph` |
| SSC Property Custodian | `luronquillo@my.cspc.edu.ph` |
| CCS-CSC Governor (President) / Treasurer (fake demo officers) | `mika.delapena@` / `rafael.odicta@my.cspc.edu.ph` |
| CTDE-SC President (accreditation sent, waiting for SASO) | `joshua.tan@my.cspc.edu.ph` |
| Student, member of the SSC and CCS-CSC | `paolo.reyes@my.cspc.edu.ph` |
| SASO staff / SASO head | `saso.staff.demo@cspc.edu.ph` / `caacbang@my.cspc.edu.ph` (two-step sign-in) |
| System administrator | `superadmin.demo@cspc.edu.ph` |

Accounts marked *two-step sign-in* also need the code sent to their e-mail (C92a); with `SMTP_HOST` empty, the
code appears in the server console. The SSC officer accounts use the officers' school e-mails (decision C15);
every other person in the demo data is fake.

## Tests

```
npm test               # about 660 Vitest + SuperTest tests in 58 files (about 8 minutes)
npm run test:mutation  # breaks 30 key rules one at a time; every one must be caught (long: one full run each)
```

The tests use a **separate database, `ssc_test`**, which they rebuild themselves. They refuse to run against
any database whose name does not end in `_test`, so the demo data is never touched. MySQL must be running.
Manual test cases are in `docs/test-cases.md` and found defects in `docs/defect-log.md`.

## Deploy

Step by step in `docs/deployment.md`. In short: a Node host and a MySQL database, the same `.env` values set
as environment variables, plus `NODE_ENV=production`, then `npm run db:reset` once and `npm start`.
An existing live database is updated with the SQL listed under each decision in `docs/decisions.md`
(for example C112 and C113), then `node database/dagi-faq.js` adds any missing FAQ entries.

## Folders

```
app.js          the Express app (middleware, routes, error pages); server.js starts it
db.js           the MySQL connection pool        mailer.js     e-mail (never breaks an action)
middleware/     auth (login, roles, positions), security (CSRF, headers, login limit), uploads
routes/         one router per module; officer pages under /manage, SASO under /saso, admin under /admin
models/         all SQL, one file per table
views/          EJS pages; views/partials for the shared header, footer and pieces
public/         css/, js/app.js, img/, video/ (promo), uploads
database/       schema.sql, seed.js, dagi-faq.js (DAGI's starter FAQ)
tests/          automated tests and the mutation check
docs/           requirements, decisions, AI log, tests, evaluations, guides, presentation
```

## Documentation

| File | What |
|---|---|
| `docs/requirements.md` | Requirements document (Week 4 structure) and the Round 1 critique-to-change table |
| `docs/decisions.md` | Every team decision (C1–C114) and why |
| `docs/user-guide.md` | How to use the system, per role |
| `docs/turnover.md` | Hand-over note for whoever maintains the system next |
| `docs/deployment.md` | How to put it online |
| `docs/test-cases.md`, `docs/defect-log.md` | Manual tests and defects |
| `docs/heuristic-evaluation.md`, `docs/accessibility.md` | Usability and WCAG 2.2 checks |
| `docs/uat-plan.md` | User acceptance testing with real users |
| `docs/saso-interview.md` | Questions for the SASO client |
| `docs/pitch.md` | The 10-minute pitch (Louis, Alby, Dos): script, demo steps, Q&A answers |
| `docs/demo-script.md`, `docs/presentation.md` | Longer showcase script and the Round 1 presentation |
| `docs/ai-log.md` | Every use of AI, what was checked and by whom |

## Team

Louis, Alby and Dos — CCIT 106, CSPC, SY 2026–2027.

## AI use

Parts of this system, and the promo video, were made with Claude Code (Anthropic). Every use is listed in
`docs/ai-log.md` with what the team checked. The team reviews all AI-written code line by line before merging
and must be able to explain it. DAGI itself uses no AI: it answers only from the FAQ that SASO staff write.
