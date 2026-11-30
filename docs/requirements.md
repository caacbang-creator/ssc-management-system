# Requirements Document

CSPC Student Organization Management System · CCIT 106, Round 2 · Client: Student Affairs and Services Office (SASO)

> **Status:** the SASO interview could not be held. Rows marked **Confirmed (team, C62)** were confirmed by the
> team in its place (`docs/decisions.md` C62); they are the team's assumptions, not statements from SASO.

---

## 1. Introduction

**Purpose.** In Round 1 the system served one organization, the Supreme Student Council (SSC). In Round 2 the
client is SASO, the office that recognizes, monitors and supports **every student-led organization** in CSPC.
The system lets each organization run its own announcements, events, officer directory and reports, and lets
SASO see and review all of them in one place.

**Scope (Round 2).**
- Many organizations, each with its own officers and content (C28).
- SASO oversight: organization registry and accreditation, activity proposal approval, financial report
  review, officer roster and adviser (C30, proposed).
- The SSC's campus services (concerns, appointments, item borrowing, office duty) stay as SSC features (C29).

**Definitions.**

| Term | Meaning |
|---|---|
| Organization | A student-led group recognized by SASO (the SSC, a college council, a club) |
| Member / officer | A student linked to an organization in `org_members`; an officer has a position other than `member` |
| Accreditation | SASO's yearly recognition of an organization for one school year |
| Activity proposal | An organization's event, sent to SASO for approval before it is published |
| SASO moderator | A SASO staff account: reviews submissions and returns them with remarks (C32) |
| SASO admin | The SASO head's account: gives the final approval (C32) |
| Superadmin | System administrator outside SASO (e.g. the CSPC IT office): manages accounts and the system, never approves organization records (C32) |

---

## 2. Stakeholders and users

| Stakeholder | User? | Interest | Influence | What they need from the system |
|---|---|---|---|---|
| SASO head | Yes (SASO admin) | Accountable for all organizations | **High** | Final approvals; counts per semester; which organizations are active |
| SASO staff | Yes (SASO moderator) | Processes submissions daily | **High** | One queue of submissions; return with remarks; no double entry |
| Organization President | Yes | Keeps the organization recognized | Medium | Submit accreditation; manage members and positions; see SASO's remarks |
| Organization officers (PRO, Treasurer, Secretary, VP) | Yes | Do the organization's work | Medium | The Round 1 tools, scoped to their own organization |
| Students | Yes | Join organizations, attend events | Low | Find organizations and events; register; see only their own records |
| Faculty advisers | No (Round 2) | Supervise their organization | Medium | Named on the organization's record (adviser login is Won't) |
| Data protection officer | No | RA 10173 compliance | Medium | Minimal fields, privacy notice, no records shown across organizations |
| CSPC IT office | Yes (superadmin) | Hosts the system and manages accounts | Medium | Create and deactivate SASO accounts; lock accounts; read the audit log; deployment notes, backups, secrets outside the repository |
| Students with a disability | Yes | Equal access | Low | Keyboard-only use, labelled fields, contrast, text status labels |

---

## 3. Current process

> **To be filled from the SASO interview** (questions A–F). Write each step and pain point as SASO described
> it, not as we guess it. Placeholder below is what we *expect* to hear and must be checked.

| Step (expected) | Pain point (expected) | Interview question |
|---|---|---|
| Organizations bring accreditation documents on paper | Hard to see which requirements are still missing | B7–B10 |
| Activity proposals are signed and routed by hand | No one can see where a proposal is waiting | C13–C16 |
| Liquidation reports are checked by hand against receipts | Totals errors are found late | D19–D21 |
| Officer lists are kept per school year in folders or spreadsheets | Officer changes are not reported | E23 |

---

## 4. Functional requirements

MoSCoW: **Must** (fails without it) · **Should** (has a workaround) · **Could** · **Won't** (§9).

### 4.1 Organizations and membership (C28)

| ID | Requirement | Who | Priority | Status |
|---|---|---|---|---|
| FR-OR-01 | SASO admin can create an organization with a name, acronym, category, adviser name and adviser e-mail. Name and acronym are unique. | SASO admin | Must | **Confirmed (team, C62)** |
| FR-OR-02 | SASO admin can set an organization's status to active, probation or inactive. Inactive organizations disappear from public lists. | SASO admin | Must | **Confirmed (team, C62)** |
| FR-OR-03 | Anyone can view the list of active organizations and each one's public page (about, officers, published news and events). | Public | Must | **Confirmed (team, C62)** |
| FR-OR-04 | A logged-in student can request to join an organization once; a second request to the same organization is refused. | Student | Must | **Confirmed (team, C62)** |
| FR-OR-05 | An organization's President can approve or reject join requests and assign or change a member's position. | Org President | Must | **Confirmed (team, C62)** |
| FR-OR-06 | SASO admin can assign or replace an organization's President. | SASO admin | Must | **Confirmed (team, C62)** |
| FR-OR-07 | Each Round 1 module (announcements, events, officer directory, committees, About, financial reports, resolutions, documents) works per organization: officers see and change only their own organization's records. | Org officers | Must | **Confirmed (team, C62)** |
| FR-OR-08 | A student can see the organizations they belong to and their position in each. | Student | Should | **Confirmed (team, C62)** |

### 4.2 SASO oversight (C30)

| ID | Requirement | Who | Priority | Status |
|---|---|---|---|---|
| FR-SA-01 | An organization's President can open an accreditation for a school year; only one per organization per school year. | Org President | Must | **Confirmed (team, C62)** |
| FR-SA-02 | The accreditation shows SASO's checklist of requirements; SASO moderators tick each as received (paper copies at the office, C2). | SASO moderator | Must | **Confirmed (team, C62)** |
| FR-SA-03 | A SASO moderator can return an accreditation with remarks; the President resubmits after fixing it. | SASO moderator | Must | **Confirmed (team, C62)** |
| FR-SA-04 | SASO admin can approve or reject an accreditation only when every required checklist item is received; approval sets the organization to active. | SASO admin | Must | **Confirmed (team, C62)** |
| FR-SA-05 | After the organization approves an event internally, it goes to SASO review; it is published only after SASO approves it. SASO can return it with remarks. | SASO | Must | **Confirmed (team, C62)** |
| FR-SA-06 | A liquidation report sent by the organization's President goes to SASO review; SASO acknowledges it (published) or returns it with remarks. Published reports are visible to logged-in users only (C62). | SASO | Should | **Confirmed (team, C62)** |
| FR-SA-07 | SASO sees one queue of everything waiting for it (accreditations, activity proposals, financial reports), oldest first, filterable by type and organization. | SASO moderator, SASO admin | Must | **Confirmed (team, C62)** |
| FR-SA-08 | SASO can view any organization's active officers and adviser. | SASO moderator, SASO admin | Must | **Confirmed (team, C62)** |
| FR-SA-09 | SASO staff (admin and moderators, C62) see counts per semester: organizations by status, proposals approved / returned, reports pending. | SASO admin, SASO moderator | Should | **Confirmed (team, C62)** |
| FR-SU-01 | The superadmin can create SASO accounts (moderator or admin), change a SASO account between moderator and admin, and deactivate it. | Superadmin | Must | Confirmed (team, C32) |
| FR-SU-02 | The superadmin can lock and unlock any user account; a locked account cannot log in. | Superadmin | Should | Confirmed (team, C32) |
| FR-SU-03 | The superadmin can read the audit log (logins, role changes, SASO decisions), filtered by date and event. | Superadmin | Should | Confirmed (team, C32) |
| FR-SU-04 | The superadmin cannot review, approve, return or edit any accreditation, proposal, report or organization content (403 on those pages). | System | Must | Confirmed (team, C32) |
| FR-SU-05 | The last active superadmin cannot be deactivated or locked; superadmin accounts are created only by the seed script, never through a form. | System | Must | Confirmed (team, C32) |
| FR-SA-10 | The submitter receives an e-mail when SASO returns or approves their submission (W13 integration). | System | Could | **Confirmed (team, C62)** |

### 4.3 Office duty: Officer of the Day (SSC only, C25/C29)

#### Functional requirements

| ID | Requirement | Who | Priority |
|---|---|---|---|
| FR-OD-01 | The President can add an officer to the weekly duty schedule with a weekday and a start time, and remove them. An officer can be on a given weekday only once; a day may have several officers. | President | Must |
| FR-OD-02 | Only officers (any role except student) can be scheduled. | System | Must |
| FR-OD-03 | The President can see the current office code and the full check-in link (for a printed QR code), and regenerate the code. The old code stops working immediately. | President | Must |
| FR-OD-04 | An officer can open the check-in page and see whether they are Officer of the Day today and from what time. Opening the page (including from a QR link) records nothing. | Officer | Must |
| FR-OD-05 | An officer can Time In with the office code and their password. The system records **duty** if they are scheduled today and have no duty log yet, otherwise **visit**. | Officer | Must |
| FR-OD-06 | A duty Time In more than 15 minutes after the scheduled start is marked late. | System | Must |
| FR-OD-07 | An officer can Time Out with the office code. Time In is refused while they are already checked in; Time Out is refused when they are not. | Officer | Must |
| FR-OD-08 | A wrong office code or wrong password refuses the Time In and saves nothing. | System | Must |
| FR-OD-09 | The President can see **Office Now**: who is in the office, on duty or visiting, since when and for how long, who is scheduled but not in yet, and who already left today, with directory photos. | President | Must |
| FR-OD-10 | The President can see **Officer Performance** for one officer and a date range: duties scheduled and completed, attendance rate, missed duties, late arrivals, missing time-outs, hours on duty and visiting, duties per month (bar chart) and every scheduled officer's attendance rate (bar chart). | President | Should |
| FR-OD-11 | Students cannot open any office duty page (403); the PRO and other officers cannot open the President's pages (403); visitors who are not logged in are sent to the login page. | System | Must |

#### Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-OD-01 | **Attendance times come from the database server clock** (`NOW()`, `CURDATE()`, `DAYOFWEEK()`), never from the form or the browser, so a time cannot be faked with browser tools. |
| NFR-OD-02 | The officer recorded is always the logged-in user (`req.user.id`); no id or name is accepted from the form. |
| NFR-OD-03 | Recording attendance is always a POST followed by a 303 redirect (Post/Redirect/Get), so refreshing the page never records twice. |
| NFR-OD-04 | No new npm packages and no client-side JavaScript: bar graphs are HTML elements sized by the server, QR codes are made outside the app. |
| NFR-OD-05 | Bar graphs always print the number, so their meaning does not depend on colour alone. |

### 4.4 Round 1 modules

The Round 1 requirements for announcements, events, concerns, transactions, items, financial reports,
resolutions and documents are described by the role matrix and workflows in `CLAUDE.md` §4–5 and by decisions
C1–C27. **To do (team):** write them out in this table format with IDs (FR-AN-, FR-EV-, …) so each
test case in Week 14 can cite one.

---

### 4.5 Additional features chosen for Round 2 (C33)

"#" is the number from the feature list the team chose from. Rows marked **Interview** depend on how SASO
works and are confirmed or struck out with section G of `docs/saso-interview.md`.

| ID | # | Requirement | Who | Priority | Status |
|---|---|---|---|---|---|
| FR-CAL-01 | 1 | Anyone can view a month calendar of every organization's **published** events, filterable by organization and category; each day lists event title, organization and time. | Public | Must | **Built (F1)** |
| FR-ACT-01 | 2 | When an event is saved or sent for approval, the server checks for another organization's pending or published event at the **same venue** with an **overlapping** time and refuses with 422, naming the date and venue (not the other event's details if it is not yet published). | Org officers | Must | **Built (F1, defaults C41)** |
| FR-ACT-02 | 2 | Venues come from a list managed by the SASO admin; "Other / off-campus" skips the conflict check. | SASO admin | Should | **Built (F2, C43)** |
| FR-ACT-05 | — | Each campus venue (CSPC Gymnasium, CSPC Auditorium, CSPC Amphitheater) has its own open days and hours, set by the SASO admin; an event outside them is refused (422). Each venue has a public month schedule; unpublished bookings show only "On hold". | SASO admin, org officers, public | Should | **Built (C64)** |
| FR-ACC-01 | — | The org President uploads each accreditation document (PDF, JPG or PNG) with an optional expiry date; files are private (own President and SASO only). | Org President | Must | **Built (C65)** |
| FR-ACC-02 | — | An accreditation tracker shows every organization's missing, expired and soon-expiring documents; an expired document blocks sending and approval. | SASO staff | Must | **Built (C65)** |
| FR-ACC-03 | — | The SASO admin sets the accreditation deadline; Presidents are reminded 7 days and 1 day before it, and 7 days before a document expires. | SASO admin, org President | Should | **Built (C65)** |
| FR-OR-09 | — | The SASO admin can suspend an organization with a required reason: it stays public but takes no members and its officers cannot create or send news, events or financial reports (finishing past events is allowed) until SASO lifts it. The President is notified both times. | SASO admin | Must | **Built (C66)** |
| FR-OR-10 | — | The org President uploads a cover photo and writes the organization's history and background, shown on its public pages. | Org President | Should | **Built (C66)** |
| FR-VIO-01 | — | SASO staff record warnings, violations and sanctions against an organization; only the SASO admin lifts one, with remarks. Records are never deleted or public. The org President reads their own and is notified of each record and lift. | SASO staff, org President | Should | **Built (C67)** |
| FR-ACT-06 | — | SASO checks each post-activity report: staff return it with remarks, the organization fixes and resends it, and only the SASO admin verifies it (then it is final). The organization is notified of each decision. | SASO staff, org officers | Must | **Built (C68)** |
| FR-FIN-01 | — | The Treasurer lists the budget proposal's lines (the total is computed); the President sends it to SASO; SASO staff return it with remarks and only the SASO admin approves it. Only an approved budget is public. | Treasurer, President, SASO | Must | **Built (C69)** |
| FR-FIN-02 | — | An organization can have an Auditor. When it has one, a financial report goes to SASO only after the Auditor marks it audited; resubmitting clears the audit. | Auditor, President | Should | **Built (C69)** |
| FR-RPT-03 | — | SASO sees statistics per organization (membership, activities, participation, compliance) and downloads them as CSV. | SASO staff | Should | **Built (C70)** |
| FR-RPT-04 | — | SASO sees an organization ranking out of 100 with a published formula (activities 40, compliance 40, participation 20), downloadable as CSV or PDF; never public. | SASO staff | Should | **Built (C70)** |
| FR-ACT-03 | 3 | After an event's date, the organization submits a post-activity report (narrative, actual attendance count, photos); only then can the event be marked Completed. | Org PRO / President | Must | **Built (F1, defaults C41)** |
| FR-ACT-04 | 3 | SASO sees events whose post-activity report is overdue (more than N days after the event; N from the interview, default 7). | SASO moderator, admin | Must | **Built (F1, defaults C41)** |
| FR-ATT-01 | 4 | An organization officer opens attendance for an event and gets a short code and link; a registered student who is logged in records attendance with the code once (UNIQUE event + student). The QR image is made outside the app (C25). | Org officers, students | Should | **Built (F2, C42)** |
| FR-ATT-02 | 4 | A student who attended a completed event can open a printable certificate of participation; a student who did not attend gets 404. | Student | Should | **Built (F2, C42)** |
| FR-EVL-01 | 5 | After a completed event, a student who attended can submit one evaluation (1–5 on three fixed questions, optional comment up to 500 characters). | Student | Should | **Built (F2, C42)** |
| FR-EVL-02 | 5 | The organization's officers and SASO see the averages as bar charts and the comments without the student's name. | Org officers, SASO | Should | **Built (F2, C42)** |
| FR-MEM-01 | 6 | SASO posts a memo addressed to all organizations or to chosen organizations. | SASO admin, moderator | Should | **Built (F2, C43)** |
| FR-MEM-02 | 6 | Each addressed organization's President acknowledges the memo once; SASO sees which organizations have and have not acknowledged it. | Org President, SASO | Should | **Built (F2, C43)** |
| FR-NOT-01 | 7 | The system creates an in-app notification when a user's submission is approved, returned (with the remarks), or rejected, when a join request is decided, and when a memo arrives. | System | Must | **Built (F1)** |
| FR-NOT-02 | 7 | The navigation shows the number of unread notifications; opening the inbox lists them newest first; "Mark all read" is a POST. A user sees only their own notifications (404 otherwise). | All users | Must | **Built (F1)** |
| FR-CMP-01 | 8 | SASO sees a compliance list: each active organization with counts of overdue post-activity reports, overdue liquidation reports and whether this school year's accreditation is approved. | SASO moderator, admin | Must | **Built (F1, defaults C41)** |
| FR-CMP-02 | 8 | Each organization's President sees the same compliance items for their own organization only. | Org President | Should | **Built (F1, defaults C41)** |
| FR-TRM-01 | 9 | Every position is held for a school year; a new school year's officers are added without deleting the previous year's, and the public directory shows the current year. | Org President, SASO | Must | **Built (F1, defaults C41)** |
| FR-PRV-01 | 10 | Registration shows a privacy notice (what is collected, why, how long it is kept, how to exercise rights) and requires a consent checkbox; the time of consent is stored. | Student | Must | **Built (F1)** |
| FR-PRV-02 | 10 | A logged-in user can open "My data" and download, as JSON, their own profile, memberships, registrations, attendance, evaluations, concerns and transactions. | All users | Must | **Built (F1)** |
| FR-ACC-01 | 11 | A user can change their password after entering the current one. | All users | Must | **Built (F1)** |
| FR-ACC-02 | 11 | "Forgot password" e-mails a reset link. The token is random, stored only as a hash, expires after 30 minutes and works once. The page always says "If the e-mail exists, a link was sent" (no account enumeration). | All users | Should | **Built (F2, C42)** |
| FR-RPT-01 | 12 | SASO admin opens a printable semester report: organizations by status, events proposed / approved / returned / completed, reports submitted and overdue. | SASO admin | Should | **Built (F2, C43)** |
| FR-RPT-02 | 12 | The same counts download as a CSV file containing no personal data. | SASO admin | Could | **Built (F2, C43)** |
| FR-SRC-01 | 13 | Lists of organizations, events, news and the SASO queue have a keyword search and show 20 items per page with page links. | All users | Should | **Built (F2, C43)** |
| FR-DIR-01 | 14 | The public organization directory can be filtered by category and searched by name; each organization shows its logo, adviser, current officers and a "Request to join" button for logged-in students (extends FR-OR-03). | Public, students | Should | **Built (C45)** |
| FR-NTE-01 | 15 | SASO can add dated internal notes to an organization (e.g. warnings). Notes are visible only to SASO roles; anyone else gets 403 (role) or never sees them. | SASO moderator, admin | Could | **Built (F3, C44)** |
| FR-AUD-01 | 16 | See FR-SU-03 (superadmin audit log viewer), plus SASO admin sees the log of SASO decisions only. | Superadmin, SASO admin | Should | **Confirmed (team, C62)** |
| FR-SES-01 | 17 | After the session expires, the next page says "You were logged out after 2 hours of inactivity" and, after logging in again, returns the user to the page they wanted (local paths only, never an outside URL). | All users | Could | **Built (F3, C44)** |
| FR-FRM-01 | 18 | SASO publishes downloadable blank forms (title, description, file) for organizations. | SASO admin | Could | **Built (F3, C44)** |
| FR-DUE-01 | 19 | An organization's Treasurer records which members paid membership dues for a school year and the amount (no online payment); members see only their own status. | Org Treasurer, member | Could | **Built (F3, C44)** |
| FR-ARC-01 | 20 | SASO admin closes a school year: that year's accreditations, reports and events become read-only and appear under "Archive". | SASO admin | Could | **Built (F3, C44)** |
| FR-PDF-01 | 22 | Certificates of participation (FR-ATT-02) and approved accreditations can be downloaded as PDF. **Needs a package approved first (C33).** Fallback: print-to-PDF from the browser using the print page. | Students, org President | Could | **Built (F3, C44)** |
| FR-PWA-01 | 23 | The site can be installed on a phone and shows the last-loaded calendar and news while offline. **Needs a service worker (client-side JavaScript), approved first (C33).** | Students | Could | **Not built** (team decision, C44) |

### 4.6 SASO gap features (C55–C60)

Found missing or partly built when the system was compared with the SASO feature proposal (2026-11-30).
Each row's behaviour is a **default; confirm with SASO** (see the decision named in the Status column).

| ID | Requirement | Who | Priority | Status |
|---|---|---|---|---|
| FR-ANN-01 | When writing an announcement, the officer chooses its audience: **all students** or **members only**. A members-only post is shown only to logged-in **active** members of that organization (its officers included) and SASO staff; anyone else gets 404 by its URL and never sees it in a list. | Org PRO / President; students | Should | **Built (C55)** |
| FR-ANN-02 | An announcement may have an optional **publish date and time** in the future. Once approved it stays hidden (not listed, 404 by URL) until that moment, then appears without anyone acting; officers see it marked "Scheduled". A time in the past is refused (422). | Org PRO / President | Should | **Built (C56)** |
| FR-REV-01 | Every approve, return (with remarks), SASO endorse and reject of an announcement, event, financial report, resolution, document or accreditation is kept as its own row with who, when and the remarks. The record's page (officer and SASO) shows the whole trail, oldest first; another organization never sees it. | Org reviewers, SASO | Should | **Built (C57)** |
| FR-INB-01 | The SASO home page lists, in one table, every item waiting for SASO from every organization (accreditations, activity proposals, financial reports, new organizations, presidency handovers) with type, organization, title, stage, the date it was sent and the days waiting, oldest first, each linking to its page. SASO can filter by type and organization, search the title, and change the order; unknown filter values are ignored. The counts stay above it as a summary. | SASO moderator, admin | Must | **Built (C58)** |
| FR-COH-01 | The lead organization's PRO or President adds co-hosts or partners to a draft or pending event: another organization in the system (it is invited) or an outside group (name only). Inviting itself or the same partner twice is refused (422). | Lead org PRO / President | Should | **Built (C59)** |
| FR-COH-02 | The invited organization's VP Internal or President accepts or declines (notified in the app); another organization cannot answer it (404). The lead cannot send the event to SASO while any invitation is unanswered. | Invited org VP / President | Should | **Built (C59)** |
| FR-COH-03 | Only the lead edits the event (a co-host gets 404 on its edit pages). A co-host that accepted **and was verified by SASO** sees the event and its registrations on *Co-hosted events*. The public event page, event cards and calendar show "LEAD x PARTNER" for verified partners only, and the event appears on each verified partner organization's events page. | Co-host officers, public | Should | **Built (C59, C61)** |
| FR-COH-04 | On the activity's SASO review page, SASO staff verify or reject (with remarks) each accepted co-host or partner, outside groups included. The SASO head cannot approve the activity while one is still unchecked. A rejected partner stays in the history but is not shown publicly or on the permit and loses registration access. Non-SASO users get 403; a partner id of another activity gets 404. | SASO moderator, admin | Must | **Built (C61)** |
| FR-PMT-01 | When the SASO head approves an activity, it gets a unique permit number `AP-YYYY-NNNN` (next number of the year). A printable permit page and a PDF show the number, activity, lead organization, SASO-verified co-hosts, date, time, venue, SASO's conditions (optional), "Valid only for the activity, date and venue stated above." and who approved it (name, SASO role) and when. Only the lead organization's officers, accepted co-hosts and SASO can open it; anyone else, and any activity not approved by SASO, gets 404. | Org officers, SASO | Should | **Built (C60)** |

## 5. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | **Organization isolation.** An officer of organization A who requests any record of organization B by editing the URL receives **404**, and no field of that record appears in the page or its source. Every organization-scoped query includes `org_id = ?`. |
| NFR-02 | **Passwords** are stored with bcrypt, cost 12; no plaintext password exists in the database or the logs. |
| NFR-03 | **Login rate limit.** After 5 failed logins from one address in 15 minutes, further attempts are refused for the rest of the window. |
| NFR-04 | **CSRF.** Every state-changing form carries a per-session token; a POST without a valid token is refused with 403 before any change is made. |
| NFR-05 | **Errors.** No stack trace, SQL message or file path reaches the browser; the error page shows a reference id that matches a server log line. |
| NFR-06 | **Audit.** Logins (success and failure), position changes and every SASO decision are logged with user id, time and record id — never a password or session id. |
| NFR-07 | **Performance.** The SASO review queue renders within 2 seconds with 50 organizations and 500 submissions on the laboratory network. |
| NFR-08 | **Accessibility.** All forms meet WCAG 2.2 AA for labels, contrast (4.5:1) and keyboard operation; every status is shown as a word, not colour alone. |
| NFR-09 | **Usability.** A first-time organization President can submit an accreditation in under 5 minutes without help. |
| NFR-10 | **Privacy.** Only the fields listed in the schema documentation are collected; each traces to a screen. No birthdate, gender, address or phone. |
| NFR-11 | **Tests.** `npm test` passes with zero failures, including at least one cross-organization access test per organization-scoped router. |
| NFR-12 | **Deployment.** The app runs from a clean clone with `npm ci` and `npm start`, reading every secret from environment variables. |

---

## 6. Use cases

### UC-01 Submit an accreditation (Confirmed, team, C62)

**Actor:** Organization President · **Stakeholders:** SASO moderator, SASO admin
**Precondition:** logged in; President of the organization; no accreditation yet for this school year.
**Trigger:** the President selects "Start accreditation".

Main scenario:
1. The system shows the school year and SASO's checklist.
2. The President fills in the organization's details and confirms the officer list and adviser.
3. The system validates the input.
4. The system saves the accreditation as **Submitted** and adds it to the SASO queue.
5. The system shows "Submitted" with the date; the President sees it in the organization's dashboard.

Exception paths:
- **3a.** A required field is missing → 422, the form is shown again with the values kept and the error beside the field.
- **4a.** An accreditation for this school year already exists → refused with a message linking to it (UNIQUE `org_id, school_year`).
- **\*a.** The user is not this organization's President (typed URL) → 403; another organization's id → 404.
- **\*b.** Session expired → redirect to login.

### UC-02 SASO reviews an activity proposal (Confirmed, team, C62)

**Actor:** SASO moderator, SASO admin · **Precondition:** the event was approved inside the organization.

Main scenario:
1. A SASO moderator opens the queue and select the proposal.
2. The system shows the event details, the organization and its status.
3. SASO admin approves → the event is **Published** and visible to students.

Exception paths:
- **3a.** The moderator (or the admin) returns it with remarks → back to Draft; remarks are required (422 if empty).
- **3b.** The organization is inactive → approval refused with a message.
- **3c.** Someone already acted on it (double click or second tab) → refused because the status is no longer `saso_review`; nothing changes twice.
- **\*a.** A student or org officer types the SASO URL → 403.

### UC-03 A student joins an organization (Confirmed, team, C62)

**Actor:** Student · **Precondition:** logged in; the organization is active.

Main scenario:
1. The student opens the organization's page and selects "Request to join".
2. The system records a **pending** membership.
3. The President approves it; the student now sees the organization under "My organizations".

Exception paths:
- **2a.** A request or membership already exists → refused (route check and `UNIQUE(org_id, user_id)`).
- **2b.** The organization is inactive → the button is not shown, and a typed POST is refused.
- **3a.** The President rejects it → the student sees "Not approved".

### UC-04 Cross-organization access attempt (security)

**Actor:** Treasurer of organization A · **Trigger:** edits `/orgs/A/manage/financial-reports/12` to `/orgs/B/...` or to a report id belonging to B.
**Expected:** 403 for `/orgs/B/manage` (not an officer of B); 404 for a report id of B under `/orgs/A` (the query includes `org_id`). Covers NFR-01; becomes test cases TC-SEC-01/02.

---

## 7. Accessibility and inclusivity

- **Gender-disaggregated reports:** none of SASO's proposed counts (FR-SA-09) need gender. **Decision:** no gender
  field is collected. If SASO asks for disaggregated counts in the interview (question F29), record the purpose
  first, then add an optional field with "Prefer not to say".
- Every form control has a `<label for>` bound to its id; every task can be done with the keyboard alone;
  errors are text beside the field; status pills show a word; images that carry meaning have alt text.
- Name fields fit real names (one full-name field, 120 characters; ñ and apostrophes accepted).
- Gender-fair wording in the interface: "chairperson", "they", "first-year student".
- Organization categories are neutral labels chosen with SASO; no organization is ranked or highlighted over another
  except by status.

Testable form (example): **NFR-08 / TC-A11Y-01** — unplug the mouse, submit an accreditation with Tab, Enter and
Space only; then run the browser accessibility inspector and confirm zero missing-label findings.

---

## 8. Technology and API inventory

| Layer | Technology | Status |
|---|---|---|
| Runtime | Node.js LTS | in use |
| Framework | Express 4, EJS | in use |
| Database | MySQL 8 via `mysql2/promise` | in use |
| Sessions / passwords | `express-session`, `bcrypt` (cost 12) | in use |
| Uploads | `multer` (C13 rules) | in use |
| Config | `dotenv` | in use |
| CSRF, security headers, rate limit | to be chosen in R4 (ask before install; `csurf` is deprecated) | planned |
| E-mail notification | to be chosen in R5 (e.g. `nodemailer`), test SMTP only | planned |
| Tests | `vitest`, `supertest` (dev only) | planned (R6) |
| Session store / hosting | database-backed store; host chosen in R7 | planned |

---

## 9. Out of scope (Won't, Round 2)

- Advisers logging in or signing in the system
- Uploading accreditation documents (paper copies stay at SASO, C2/C30)
- Concerns, appointments, item borrowing and office duty for organizations other than the SSC (C29)
- SMS, online payments, mobile app
- **Blockchain** (for certificates or records): one campus with one trusted administrator does not need a
  shared ledger; a MySQL table with an audit log is simpler, faster and cheaper (handout W2, "Where each
  emerging technology actually fits")
- **React or another front-end framework / SPA:** the course is server-side rendered with Express + EJS (W2,
  W6); an SPA would need a JSON API layer and hide the request/response cycle that Weeks 11–12 protect
- AI chatbot, real-time chat: no stated SASO need; an LLM must not decide approvals (W2)
- QR code images generated inside the app: officers make the QR image outside the app from the attendance
  link, as in C25 (feature #21 not chosen)
- Online officer elections: secret ballot, one vote per member and result integrity are too large and too
  sensitive to test properly in one term (feature #24 not chosen)
- Any SASO requirement in §4.2 that the interview does not confirm

---

## 10. AI-use disclosure

This document's structure, the proposed SASO requirements (§4.1–4.2), NFRs and use cases were drafted with
Claude Code from the CCIT 106 handout and the team's decisions (C28–C31). **The SASO interview was not held;** the team
confirmed those rows itself (C62), so they are the team's assumptions, not real SASO requirements.

---

## Appendix: Round 1 critique-to-change table (Week 17)

> **To do (team):** one row per critique received at the Round 1 showcase. Open a GitHub issue for each.

| Critique | Raised in Round 1 | Issue | What changed | Evidence (PR, test) |
|---|---|---|---|---|
| C-01 | No light mode: the site is dark only | *(team: open an issue)* | Light theme added beside the dark one (C54). Every colour is a CSS variable; a light palette replaces them under `data-theme="light"`, with a darker gold for text (5.5:1 on white). A header button (POST `/theme`, no JavaScript) saves light or dark in the session; with no choice the site follows the computer's setting (`prefers-color-scheme`). | Branch `feat/light-mode`; `tests/theme.test.js` (valid choice, invalid value 400, unsafe return address, CSRF) |
