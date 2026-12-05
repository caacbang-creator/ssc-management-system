# CSPC Student Organization Management System

A web system for the **Student Affairs and Services Office (SASO)** of Camarines Sur Polytechnic Colleges and every
student-led organization it oversees. Organizations publish news, events, financial reports, resolutions and
documents, and manage their members. SASO accredits organizations and reviews their activity proposals and
financial reports. The Supreme Student Council (SSC) also runs campus services for every student: concerns,
appointments, item borrowing and office duty.

CCIT 106 — Campus System, Round 2 (SY 2026–2027). Licence: MIT.

**Stack (CCIT 106 Weeks 2–16):** Node.js, Express 4, EJS (server-side pages), MySQL / MariaDB with `mysql2`,
express-session + bcrypt, multer (uploads), nodemailer (e-mail), Vitest + SuperTest (tests). Plain CSS,
no client-side JavaScript. Why each was chosen: `docs/decisions.md`.

## Who can do what

| Account | Can |
|---|---|
| Visitor | Read public pages: organizations, news, events, published documents; track a concern by its code |
| Student | Register (`@my.cspc.edu.ph`), join organizations, register for events, send concerns, book SSC services |
| Organization officer | Per position, inside **their own** organization only: news, events, members, reports, resolutions, documents, accreditation |
| SASO staff (moderator) | Check accreditation documents, endorse (optional) or return activity proposals and financial reports |
| SASO head (admin) | Give the final approval; register organizations, set their status, assign Presidents |
| System administrator (superadmin) | Create SASO accounts, change office roles, lock / unlock accounts, read the audit log — never organization records |

The full permission tables are in `CLAUDE.md` §4–4a and `docs/requirements.md`.

## Run it on your computer

Requirements: Node.js 22 or 24 and XAMPP (MySQL / MariaDB).

1. `npm install`
2. Copy `.env.example` to `.env` and fill it in. `.env` is git-ignored: **never commit it**.
   - `SEED_PASSWORD`: any demo password (every demo account gets it)
   - `SESSION_SECRET`: at least 32 random characters. Make one with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - leave `SMTP_HOST` empty: e-mails are then only written to the console
3. Start MySQL in the XAMPP Control Panel.
4. `npm run db:reset` — builds the database named in `DB_NAME` (default `ssc_db`) with **fake** demo data.
   **It deletes everything already in that database.**
5. `npm run dev` (restarts when you save a file) or `npm start`, then open http://localhost:3000

### Demo accounts (all use `SEED_PASSWORD`)

| Who | E-mail |
|---|---|
| SSC President | `jodelatorre@my.cspc.edu.ph` |
| SSC VP Internal / PIO (PRO) / Treasurer / Secretary | `raabonal@` / `casalvadora@` / `rjsernal@` / `matulabot@my.cspc.edu.ph` |
| SSC Property Custodian | `luronquillo@my.cspc.edu.ph` |
| CCS-SC President / CCS-SC Treasurer (fake demo officers) | `mika.delapena@` / `rafael.odicta@my.cspc.edu.ph` |
| CTDE-SC President (accreditation sent, waiting for SASO) | `joshua.tan@my.cspc.edu.ph` |
| Student, member of the SSC and CCS-SC | `paolo.reyes@my.cspc.edu.ph` |
| SASO staff / SASO head | `saso.staff.demo@cspc.edu.ph` / `caacbang@my.cspc.edu.ph` |
| System administrator | `superadmin.demo@cspc.edu.ph` |

The SSC officer accounts use the officers' school e-mails (decision C15); every other person in the demo data is fake.

## Tests

```
npm test               # 70 Vitest + SuperTest tests (about 1 minute)
npm run test:mutation  # breaks 13 key rules one at a time; every one must be caught (about 10 minutes)
```

The tests use a **separate database, `ssc_test`**, which they rebuild themselves. They refuse to run against
any database whose name does not end in `_test`, so the demo data is never touched. Manual test cases are in
`docs/test-cases.md` and found defects in `docs/defect-log.md`.

## Deploy

Step by step in `docs/deployment.md`. In short: a Node host and a MySQL database, the same `.env` values set
as environment variables, plus `NODE_ENV=production`, then `npm run db:reset` once and `npm start`.

## Folders

```
app.js          the Express app (middleware, routes, error pages); server.js starts it
db.js           the MySQL connection pool        mailer.js     e-mail (never breaks an action)
models/sessionModel.js  login sessions in MySQL
middleware/     auth (login, roles, positions), security (CSRF, headers, login limit), uploads
routes/         one router per module; officer pages under /manage, SASO under /saso, admin under /admin
models/         all SQL, one file per table
views/          EJS pages; views/partials for the shared header, footer and pieces
public/         CSS, images, uploads
database/       schema.sql and seed.js
tests/          automated tests and the mutation check
docs/           requirements, decisions, AI log, tests, evaluations, guides
```

## Documentation

| File | What |
|---|---|
| `docs/requirements.md` | Requirements document (Week 4 structure) and the Round 1 critique-to-change table |
| `docs/decisions.md` | Every team decision (C1–C39) and why |
| `docs/user-guide.md` | How to use the system, per role |
| `docs/turnover.md` | Hand-over note for whoever maintains the system next |
| `docs/deployment.md` | How to put it online |
| `docs/test-cases.md`, `docs/defect-log.md` | Manual tests and defects |
| `docs/heuristic-evaluation.md`, `docs/accessibility.md` | Usability and WCAG 2.2 checks |
| `docs/uat-plan.md` | User acceptance testing with real users |
| `docs/saso-interview.md` | Questions for the SASO client |
| `docs/ai-log.md` | Every use of AI, what was checked and by whom |

## AI use

Parts of this system were written with Claude Code (Anthropic). Every use is listed in `docs/ai-log.md` with what
the team checked. The team reviews all AI-written code line by line before merging and must be able to explain it.
