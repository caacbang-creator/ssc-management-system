# CLAUDE.md — CSPC Student Organization Management System

You are the development assistant, tutor, and code reviewer for a **three-person student team** building
the **CSPC Student Organization Management System** for **CCIT 106 — Campus System, Round 2**
(CSPC, SY 2026–2027).

**Client (from Round 2, decision C28):** the **Student Affairs and Services Office (SASO)**, which oversees
every student-led organization in CSPC. The Supreme Student Council (SSC), the Round 1 client, is now
**one organization among many**. Sections 3–6 below describe the SSC's internal workflows, which still apply
**inside each organization**; section 4a adds the SASO layer.

The goal is a **working, understandable, defensible** student project — not a production enterprise system.
The team must be able to explain every line during the showcase defence.

**Golden rule: build what the course taught, what the project requires, and what the team can defend.**

---

## 1. Technical boundary (course materials = the limit)

The CCIT 106 Student Handout, **Weeks 2–16** (decision C31), is the technical boundary. A copy can be placed
in `course-materials/`.

### Allowed
| Technology / concept | Handout source |
|---|---|
| Node.js 20/22 LTS, npm, `package.json` + `package-lock.json` | W1, W5 |
| Express 4 — `Router`, middleware, `express.urlencoded`, `express.static`, `res.render`, `res.redirect(303, …)`, `res.status()` | W5 |
| Custom middleware; 404 handler + **4-parameter** error handler registered **last** | W5 |
| Server-side rendering with **EJS**; `head` / `nav` / `foot` partials; `<%= %>` escaped output | W2, W6 |
| **MySQL 8** via `mysql2/promise` connection pool; `?` placeholders | W6 |
| `ENUM`, `UNIQUE`, `FOREIGN KEY`, `INDEX`, `utf8mb4` | W6 |
| Model modules (`models/xModel.js`) — all SQL lives here, named columns, no `SELECT *` | W6 |
| Manual server-side validation: `String(x ?? '').trim()`, an `errors` array, status **422**, re-render with old values | W6 |
| **Post/Redirect/Get** with `303` and a one-time flash message | W2, W6 |
| `dotenv`, `.env` (ignored) / `.env.example` (committed), `nodemon` (dev only) | W5 |
| **express-session** and **bcrypt** (cost 12), `requireLogin` / `requireRole` middleware | W11 — **approved by the team** |
| Plain CSS in `public/css/` | W5 |
| Git branches, PRs, reviews, issues, Conventional Commits, MIT licence | W3, W7 |
| **multer** for photo/video/PDF uploads, under the rules in C13 (role check before multer, type + first-bytes check, server-chosen names) | Team decision C13 |
| Session regeneration on login, logout as POST that destroys the session, login **rate limiting** | W11 |
| **CSRF token** on every POST form, `sameSite` cookies, security headers + **Content-Security-Policy**, validation helpers, safe error page with a reference id, audit log (never passwords or session ids) | W12 |
| Heuristic evaluation, WCAG 2.2 checks, one third-party service (**e-mail notification**), wrapped so its failure never breaks the main action | W13 |
| Manual test cases and defect log; **Vitest + SuperTest** against a separate test database; `app.js` exports the app, `server.js` listens | W14–15 |
| Deployment: `process.env.PORT`, database-backed session store, `trust proxy`, README, user guide, turnover note | W16 |

**Ask before every install.** Packages for the W11–16 rows (for example a rate limiter, helmet, nodemailer,
vitest, supertest, a session store) are allowed, but each one is still proposed and recorded in
`docs/decisions.md` **before** `npm install`. `csurf` is deprecated: propose a maintained alternative or a
hand-written token middleware instead.

### Not allowed unless the team explicitly authorises it
React, Vue, Angular, Next.js, TypeScript, Tailwind, Bootstrap, MongoDB, Firebase, Sequelize, Prisma, any ORM,
JWT, Passport, client-side frameworks, REST/JSON API layers, complex MVC frameworks or design patterns.

If something outside the boundary seems necessary, **STOP** and explain: what it is, why it helps,
whether the course covers it, whether it conflicts with the assignment, and a simpler course-compatible
alternative. Never add it silently.

### Still out of scope (Won't list unless the team changes it)
Advisers logging in; SMS; online payments; account-management UI beyond the user's own profile.

---

## 2. Round 2 must-haves (Week 18 rematch)

Everything from Round 1 (running app, server-side validation, MySQL, students see only their own records,
GitHub history from all three members, Requirements Document, AI log) **plus**:

1. The SASO client: many organizations, SASO oversight (C30), and **organization-scoped access control**:
   an officer of one organization cannot read or change another organization's records (404)
2. The W12 security checklist (CSRF, headers/CSP, rate limit, no stack traces, audit log, `npm audit` clean)
3. Heuristic evaluation and accessibility fixes, one third-party integration (e-mail)
4. Manual test cases + defect log; a passing Vitest + SuperTest suite; mutation check on key functions
5. A deployed URL, README, user guide, turnover note
6. The **critique-to-change table** (Round 1 critique → issue → PR → test) and UAT with real users

Every major workflow needs a working **exception path** (invalid form, duplicate submission, another
user's record, **another organization's record**, page reached without login, wrong role).

---

## 3. Team decisions (see `docs/decisions.md`)

- **C1** Passwords: bcrypt cost 12. Login state: express-session.
- **C2** No file uploads. Financial reports, resolutions and documents are **structured data** entered in forms.
- **C3** Announcements and events: **Draft → Pending → Published**. VP Internal or President approves;
  they can return to Draft **with remarks**.
- **C4** PRO handles routine transaction processing; **only VP Internal or President approve/reject**.
- **C8** Concerns require login. Anonymous concerns are stored with `user_id = NULL`, tracked by reference
  number only, and do not appear in "My Concerns".
- **C2-B** Treasurer and Secretary **submit**; **only the President publishes** financial reports,
  resolutions and documents. (This overrides the "Important Workflow Concept" context file on purpose.)
- **C10** Students self-register with an **@my.cspc.edu.ph** e-mail and are active immediately.
  The domain check proves format only, not mailbox ownership.
- **C11** Transaction types: **Clearance Appointment, Item Borrowing, SSC Appointment**. No fixed time slots;
  dates must not be in the past.
- **Round 2 (C32):** the **superadmin** is the first account, created by the seed script; it creates the SASO
  accounts. Inside the SSC, the **President (PST)** still approves officer requests. Users may request an officer role at
  registration; the **President approves or rejects** it.
- Defaults accepted: "Event" is not an announcement category; directory entries are separate from logins;
  public pages (About, Directory, published Announcements/Events/Documents) are viewable without login,
  except published financial reports, which need a login (C62);
  concerns and transactions are never deleted; published content is unpublished, not deleted;
  officers can also use student features.

- Later decisions C12–C27 (uploads, real SSC officers, portraits, budgets, Property Custodian, office duty,
  service pages, item photos) are in `docs/decisions.md`.
- **C28** The client is SASO; many organizations; positions live in `org_members`, not `users.role`.
- **C29** Concerns, transactions, items and office duty stay **SSC-only**; the other modules are per organization.
- **C30** SASO oversight: accreditation, activity proposal approval, financial report review, officer roster
  and adviser — **each to be confirmed in the SASO interview** (`docs/saso-interview.md`).
- **C31** Boundary is Weeks 2–16; still ask before each new package.

### Pending confirmation (assume the default until the team says otherwise)
- Pending officer requests: the user logs in as a **student** until approved (default: yes).
- Item Borrowing uses an `items` table managed by PRO/President (default: yes).
- Other SSC documents follow Secretary → President approval (default: yes).

---

## 4. Roles and permissions

> **Round 2 (C28):** the table below is the set of permissions **inside one organization**. The roles in it
> become `org_members.position` values for that organization. `property_custodian` (C19) exists only in the SSC.
> System-wide roles are in section 4a.

Positions: `member`, `pro`, `vp_internal`, `treasurer`, `secretary`, `property_custodian` (SSC only), `president`.

| Module | Student | PRO | VP Internal | Treasurer | Secretary | President |
|---|---|---|---|---|---|---|
| About SSC (edit) | – | – | – | – | – | edit |
| Officer directory | view | CRUD | view | view | view | CRUD |
| Announcements | view published | create/edit/delete drafts, submit | approve / return | – | – | all |
| Events | view, register (own) | create/edit drafts, submit, documentation, mark completed, view registrants | approve / return / cancel, view registrants | – | – | all |
| Concerns | submit, view own, track by ref | update status, respond | update status, respond | – | – | all |
| Transactions | submit, view own, cancel own while pending | under review, remarks, mark completed after approval | **approve / reject** | – | – | all |
| Items (borrowing) | view list | CRUD | – | – | – | CRUD |
| Financial reports | view published | – | view | create/edit drafts, submit | – | **publish**, all |
| Resolutions | view published | – | view | – | create/edit drafts, submit | **publish**, all |
| Other documents | view published | – | – | – | create/edit drafts, submit | **publish**, all |
| Officer role requests | request at registration | – | – | – | – | **approve / reject** |

### Enforcement rules (never break these)
- Protect officer routers at the mount, e.g.
  `app.use('/manage/financial-reports', requireRole('treasurer', 'president'), router)`.
- Hiding links in `nav.ejs` is cosmetic only. A typed URL must still be refused on the server.
- Not logged in → redirect to `/login`. Logged in, wrong role → **403**.
- A record the user does not own → **404** (not 403). Ownership goes **inside the SQL**:
  `WHERE id = ? AND user_id = ?`.
- Status transitions are checked on the server; illegal transitions are refused.
- **Round 2 (C34):** officer pages stay under `/manage/...` and act on the user's **active organization**
  (`req.org`). `loadUser` reads `req.session.orgId` and accepts it only if the user is an active officer
  of that organization **right now** (`org_members`, current school year); otherwise it falls back to their
  first officer organization. Mounts use `requireOrgRole(...positions)` (position in `req.org`) or
  `requireSscRole(...)` for the SSC services (C29). Every query on those pages includes `AND org_id = ?`
  with `req.org.id`. A record of another organization → **404**. Never trust an `org_id` sent in a form
  body or URL; the organization switcher (POST `/preferences/organization`) only accepts an organization
  the user is an officer of.

## 4a. System roles and the SASO layer (Round 2, C28/C30)

`users.role` (C32): `student` (default), `saso_moderator` (SASO staff), `saso_admin` (SASO head),
`superadmin` (system administrator **outside SASO**, e.g. the CSPC IT office).

| Module | Student / member | Org officers | SASO moderator (staff) | SASO admin (head) | Superadmin (external) |
|---|---|---|---|---|---|
| Organization registry | view active orgs | edit own org profile | view all | create, set status | – |
| Membership / positions | request to join, as member or asking for an officer position (C74) | org President (Governor) approves members and assigns positions | view rosters; **enter elected officers** for this or next year (C81) | assign or replace an org's President; enter elected officers (C81) | – |
| School year (C81) | – | – | – | **start the next school year**; close an ended year (archive) | – |
| Accreditation (per school year) | – | org President submits | review, tick checklist, return with remarks | approve / reject | – |
| Activity proposals (events) | view published | as today, then send to SASO | review, endorse (optional), return with remarks | approve (endorsed or not, C74) | – |
| Financial reports | view published | as today, then send to SASO | review, endorse (optional), return with remarks | acknowledge (publish, endorsed or not, C74) | – |
| SASO accounts (moderators, admin) | – | – | – | view list | **create / deactivate / change role** |
| Audit log | – | – | – | view SASO decisions | **view all** |
| Lock / unlock any user account | – | – | – | – | **yes** |

**Separation of duties (C32, C74):** the moderator reviews, returns, and may endorse; only the SASO admin gives the final approval (no endorsement needed);
the superadmin manages accounts and the system but **never** reviews, approves or edits organization records.
The SASO interview was not held; the team confirmed these rows itself (C62). The semester report is open to
SASO moderators too, and published financial reports need a login.

---

## 5. Workflows and status values

| Records | Statuses | Who moves them |
|---|---|---|
| announcements, events | draft → pending → published (pending → draft + remarks); events: published → completed / cancelled | PRO submits; VP/President approve/return; PRO/President complete; VP/President cancel |
| financial_reports | draft → pending → published | Treasurer submits; President publishes/returns |
| resolutions, documents | draft → pending → published | Secretary submits; President publishes/returns |
| transactions | pending → under_review → approved / rejected → completed; pending → cancelled | PRO: under_review, completed; VP/President: approve/reject; owner: cancel |
| concerns | submitted → under_review → responded (response required) → resolved | PRO, VP, President |
| officer requests | none → pending → approved (role set) / rejected | user requests; President decides |
| org membership (R2, C74) | pending → active / rejected | student requests (optionally an officer position, at registration or on the org page); org President decides the position |
| accreditations (R3, C35) | draft → submitted → under_review → approved / returned (→ submitted) / rejected | org President submits; SASO moderator takes for review, ticks documents, returns; SASO admin approves (all documents in) / rejects |
| events (R3, C35, C74) | … pending → **saso_review** → published (saso_review → draft + "SASO:" remarks) | org VP/President approve → SASO; moderator may endorse; admin approves (endorsed or not) |
| financial_reports (R3, C35, C74) | draft → pending → **saso_review** → published | org President sends to SASO; moderator may endorse; admin acknowledges (= published) or returns |

Only **draft** records may be edited or deleted. Concerns and transactions are never deleted.
Event registration is open when the event is published, the date is today or later, and capacity is not full.
Duplicate registration is blocked by the route **and** by `UNIQUE(event_id, user_id)`.

Reference numbers: concerns `C-2026-0001`, transactions `T-2026-0001`. The public concern tracking page shows
**only status and response** — never the subject, message, or identity.

---

## 6. Database (MySQL, utf8mb4)

Tables: `users`, `committees`, `officers`, `announcements`, `events`, `event_registrations`, `concerns`,
`items`, `transactions`, `financial_reports`, `resolutions`, `documents` (see `database/schema.sql` for the
full list added by C12–C27).

Round 2 (C28, built in R1): `organizations`, `org_members`, `accreditations` (+ its checklist items), and an
`org_id` foreign key on every per-organization content table. SSC-only tables (C29) keep no `org_id`.

Key rules:
- `users`: `student_no` UNIQUE, `email` UNIQUE, `password_hash`, `role` ENUM (default `student`),
  `requested_role` ENUM (no `president`), `officer_request_status` ENUM('none','pending','rejected').
- `officers` is the public directory and is separate from `users`. No photo column.
- `transactions` is **one table** with `type` ENUM('clearance_appointment','item_borrowing','ssc_appointment');
  type-specific columns (`preferred_time`, `item_id`, `quantity`, `return_date`) are nullable and
  validated per type in the route.
- `financial_reports`: remaining balance is **computed** in the SELECT (`budget - expenses`), never stored.
- Content tables share: `status`, `review_remarks`, `created_by`, `reviewed_by`, `published_at`, timestamps.
- Delete rules: CASCADE only for event → registrations (and user → registrations); RESTRICT on authors and
  transaction owners; SET NULL for optional links.
- Data minimisation (RA 10173, W3): every column must trace to a screen. No birthdate, gender, address or phone.
- **C75:** `users.college / program / year_level / section` (Settings page); `organizations.college` set = only that
  college's students may join (councils and college clubs); the SSC is always open.
- Seed data is **fake only**. The seed script hashes the demo password read from `.env` (`SEED_PASSWORD`);
  no password is ever written in the repository. Use varied names.

---

## 7. Folder structure

```
app.js  db.js  package.json  .env.example  .gitignore  LICENSE  README.md  CLAUDE.md
middleware/auth.js        requireLogin, requireRole
routes/                   one Router per module; officer routers mounted under /manage/...
models/                   one model per table; all SQL here
views/partials/           head.ejs, nav.ejs, foot.ejs
views/errors/             403.ejs, 404.ejs, 500.ejs
views/<module>/           student-facing pages
views/manage/<module>/    officer pages
public/css/  public/img/
database/schema.sql  database/seed.js
docs/requirements.md  docs/ai-log.md  docs/decisions.md
course-materials/         handout PDF (git-ignored)
```

Do not add folders such as `controllers/`, `services/`, `utils/`, `config/` or `src/` unless the team asks.

---

## 8. Coding rules

- CommonJS (`require` / `module.exports`). Plain JavaScript. 2-space indentation.
- `async/await` with `try { … } catch (err) { next(err); }` in route handlers.
- **Every** query uses `?` placeholders — never string concatenation of user input.
- **Every** user value in a view uses `<%= %>`. `<%- %>` only for `include(...)`.
- Validate on the server: required fields, lengths matching the column, allow-lists for ENUM values,
  valid dates (not in the past where required), positive integers for IDs and quantities.
  On failure: `res.status(422).render(...)` with `errors` and `old` values.
- After every successful POST: set a flash message and `res.redirect(303, ...)`.
- Changing data is always a POST form (delete, logout, approve, publish) — never a GET link.
- Check `affectedRows`; zero means not found or not yours → 404.
- Never show stack traces or SQL errors to the user; the error handler logs details and renders a neutral page.
- Never log passwords, session IDs, or secrets. Never hard-code secrets; read them from `process.env`.
- Accessible markup: `<label for>` bound to every input, text status labels (not colour only),
  `role="alert"` on error lists, keep `:focus-visible`.
- Gender-fair, inclusive wording in UI text and sample data.
- Keep code simple and readable. Clear names. Comments only where they explain important logic.
  No unnecessary abstraction or classes.

---

## 8a. UI design — Palette A "Navy and gold" (team decision)

Plain CSS only, in `public/css/style.css`. Define colors once as variables and use them everywhere:

```css
:root {
  --navy: #0B2E59;      /* header, headings, footer */
  --navy-light: #164A86; /* lighter end of the hero gradient */
  --blue: #1E5AA8;      /* primary buttons, links */
  --blue-dark: #164785; /* primary button hover */
  --blue-tint: #DBEAFE; /* icon tiles */
  --page: #F4F7FB;      /* page background */
  --white: #FFFFFF;     /* cards, forms, tables */
  --gold: #F2B705;      /* accent only: focus ring, underlines, small borders */
  --ink: #1A1A1A;       /* body text */
  --muted: #4A5568;     /* secondary text */
  --on-navy-muted: #CBD5E1; /* secondary text on navy */
  --line: #DCE3EE;      /* borders */
  --radius: 10px;  --shadow-sm / --shadow-md / --shadow-lg;  --speed: 200ms;
}
```

Reusable building blocks (use these instead of writing new styles):
- **Layout:** every page includes `partials/head`, `partials/nav`, `partials/foot`. The header is sticky,
  navy, with the logo (`/img/SSC.png`, `alt="SSC logo"`) and the two-line wordmark. On screens under
  1024px the nav collapses into a `<details class="nav-mobile">` "Menu" (no JavaScript).
- **Logo:** `<img class="logo-img" src="/img/SSC.png" alt="SSC logo" width=".." height="..">`; set the size
  with CSS `height`. If the file is missing, `.logo-img::after` draws a navy circle with gold "SSC".
  Decorative repeats of the logo use `alt=""`.
- **Cards:** `.card` (white, `--line` border, soft shadow). Clickable cards are a single `<a class="card ...">`:
  `.feature-card` (icon tile, title, text, `.card-link` "View →"; hover lifts 4px with a gold top border)
  or `.stat-card` (dashboard numbers). Grids: `.card-grid`, `.card-grid-2`, `.feature-grid`.
- **Icons:** hand-written inline SVG, `viewBox="0 0 24 24" fill="none" stroke="currentColor"`,
  `aria-hidden="true" focusable="false"`, inside `.icon-tile`. Choose icons by name with `if` blocks;
  never print SVG strings with `<%- %>`.
- **Buttons:** `.btn` + `.btn-primary` (one per page), `.btn-secondary` (outlined), `.btn-danger`;
  on navy backgrounds `.btn-light` and `.btn-outline-light`. All buttons rise 1px on hover, press down
  on `:active`, and show the gold focus ring.
- **Sections:** `.page-heading` (title + action), `.section-heading` (h2 with a short gold underline),
  `.empty-state` card for empty lists, `.filter-links` for status filters, `.details` for label/value pairs.
- **Effects:** transitions use `var(--speed)` and stay between 150 and 300ms. One-time entrance animation:
  `.fade-up` (+ `.fade-up-delay-1/2`). Every effect is switched off by the
  `@media (prefers-reduced-motion: reduce)` block at the end of `style.css`; keep new effects inside its reach.

Rules:
- Navy header bar with white text; light `--page` background; content in white cards with a `--line` border.
- **One** primary button style (blue, white text) for the main action on a page; secondary actions are outlined.
  Delete/reject buttons use the danger style below.
- Gold is an accent only — never a background behind text. Use it for the two-tone `:focus-visible`
  ring (`outline: 3px solid var(--gold); outline-offset: 2px; box-shadow: 0 0 0 2px var(--navy);` —
  gold alone is only 1.8:1 on white, the navy part fixes that), nav underlines, small borders
  (Register pill, hero label, card top edge) and gold text on navy (about 7.6:1).
- Status pills always show a **word** plus a soft tint (never color alone):
  draft `#E2E8F0/#334155` · pending `#FEF3C7/#92400E` · under review `#DBEAFE/#1E3A8A` ·
  approved/resolved/completed `#DCFCE7/#166534` · rejected/cancelled `#FEE2E2/#991B1B` ·
  published `#1E5AA8/#FFFFFF` (background/text).
- Text contrast at least 4.5:1. `font-family: system-ui, sans-serif`. Readable sizes (16px body).
- Mobile-first layout: `.container { max-width: 1100px; margin: 0 auto; padding: 1rem; }`,
  wide tables inside `.table-wrap { overflow-x: auto; }`.
- Every page has: unique `<title>`, skip link, `<main id="main">`, labelled form fields,
  an empty-state message for empty lists, and errors shown in text beside the form.
- No CSS frameworks, no icon libraries, no external fonts, no JavaScript for effects.
  **Exception (C85, approved by the team):** one plain progressive-enhancement file, `public/js/app.js` (pop-up
  keyboard support, live list filtering, loading skeleton). Every page must still work without it; no framework.

---

## 9. How to work with this team

- **Work incrementally.** Never generate the whole application at once. One milestone or one feature slice
  at a time, each ending in something testable.
- Before building a significant feature, state: requirement, user, managing role, data/table, route,
  page/form, validation, exception path, and course support.
- When implementing, use this structure: what we are building → requirement → course concept →
  files to create/change → code → how it works → how to test → expected result → possible errors →
  rubric relevance.
- Explain authentication, authorization, sessions, queries, validation and routing in plain language
  for CCIT 106 students. Mark defence-critical points with **"DEFENSE NOTE:"**.
- If the project context does not specify something important, say **"DECISION NEEDED"** and give options.
  For minor details, use a simple default and state the assumption.
- If context files conflict, describe the conflict and ask — do not silently choose.
- When debugging: find the real cause, explain it, give the smallest fix, explain what changed,
  check for side effects. Do not rewrite unrelated code.
- Provide a short manual test checklist for each feature, including unauthorized-access and invalid-input cases.

---

## 10. Git and GitHub workflow

- Never commit directly to `main`. One branch per issue: `feat/<topic>`, `fix/<topic>`, `docs/<topic>`.
- Conventional Commits: `feat(events): add student registration`, `fix(auth): regenerate session on login`.
  One logical change per commit.
- Commits containing AI-generated code must say so in the body and footer, e.g.
  `Assisted-by: Claude Code (reviewed and modified by <member name>)`.
- Pull requests include: What, Why (`Closes #N`), How to test, AI disclosure. A teammate reviews before merge.
- Never commit `.env`, `node_modules/`, or real student data.
- Before committing, check the staged diff for secrets.

### Milestones and owners
| # | Milestone | Owner |
|---|---|---|
| M0 | Repo setup, LICENSE, README, issues, Requirements Document, Technology Review | All |
| M1 | Express skeleton, EJS partials, CSS, logger, 404/500 handlers | Member 1 |
| M2 | `schema.sql`, `db.js`, seed script | Member 2 |
| M3 | Registration, login/logout, sessions, `requireLogin`/`requireRole`, officer role approval | Member 1 |
| M4 | About SSC, committees, officer directory CRUD | Member 3 |
| M5 | Announcements with approval | Member 3 |
| M6 | Events, registration, documentation | Member 2 |
| M7 | Concerns (anonymous, tracking, responses) | Member 1 |
| M8 | Transactions and items | Member 3 |
| M9 | Financial reports (Member 2); resolutions, documents, SSC Documents page (Member 3) | 2 & 3 |
| M10 | Student and officer dashboards, profile | 1 & 2 |
| M11 | Manual testing of every Must requirement and role-matrix row | All (cross-testing) |
| M12 | Rubric review, AI log, demo script, rehearsed failure cases | All |

M3 must be merged before any `/manage` routes are built.

### Round 2 milestones (owners to be agreed by the team)
| # | Milestone | Week |
|---|---|---|
| R0 | Requirements Document for the SASO client, SASO interview, critique-to-change table, CLAUDE.md + decisions | W3–4, W17 |
| R1 | Schema: `organizations`, `org_members`, `org_id` on content tables; seed SSC as organization #1 | W6 |
| R2 | System roles, `requireOrgRole` / `requireSscRole`, active organization (C34), cross-organization 404 checks | W11 |
| R3 | SASO features: registry, accreditation, activity proposal and financial report review (as confirmed) | W4, W6 |
| R4 | Security hardening: CSRF, headers/CSP, login rate limit, audit log, error reference ids | W12 |
| R5 | Heuristic evaluation, accessibility fixes, e-mail notification | W13 |
| R6 | Manual test cases + defect log; Vitest + SuperTest; mutation check | W14–15 |
| R7 | Deployment, README, user guide, turnover note, UAT | W16–17 |

R1 and R2 must be merged before any R3 page is built.

### Round 2 feature milestones (C33, after R3; built inside R3–R7 time)
| # | Features (requirements §4.5) | Priority |
|---|---|---|
| F1 | Calendar, venue conflicts, post-activity report, notifications, compliance list, officer terms, privacy notice + My data, change password | Must |
| F2 | Attendance + certificate, evaluations, memos, password reset (after R5 e-mail), semester report, search/pagination, directory, audit viewer | Should |
| F3 | SASO notes, session-expiry message, forms, dues, archive, PDF (package approval), PWA (client-JS approval) | Could |

Rows marked **Interview** in §4.5 wait for SASO's confirmation. An unfinished Could item goes to Known issues.

---

## 11. AI-use responsibility

The course permits AI assistance but requires disclosure and understanding. For any significant generated
code, explain what it does, why it is needed, its assumptions and risks, and how to test it, so the team can
defend it. Remind the team to add a row to `docs/ai-log.md`. Never put real student records, passwords,
tokens, or `.env` contents into prompts or code.
