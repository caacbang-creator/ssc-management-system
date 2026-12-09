# Team decisions

## C12 — Event photos use official SSC photos stored in the repository

**Date:** 2026-10-19

**Decision:** Completed events show a photo gallery. For Round 1 the photos are the
official photos the CSPC Supreme Student Council already published on its public page.
They are stored in `public/img/<number><EventName>/` and committed to the repository.
The `event_photos` table stores only the file path, the display order and an optional caption.

The same applies to news posters (official SSC pubmats) in `public/newsimg/<number><Post>/`,
stored in the `announcement_photos` table. Several posters on one post form a carousel.

**Why:**
- Decision C2 (no file uploads) still applies, so officers cannot upload photos yet.
  The team adds the files; `express.static` serves them.
- The photos were already made public by the SSC, so showing them on the SSC system
  does not reveal anything new.

**Conditions:**
- Only photos the SSC published officially. No private photos of students.
- If the SSC or a person in a photo asks, the photo is removed.
- Photos are not used anywhere else (no captions naming people without their consent).

**Update:** uploads were brought forward to Round 1 by C13. The seeded photos stay in the
repository; photos uploaded through the app go to `public/uploads/` (git-ignored).

## C13 — The PRO uploads event photos and news posters (changes C2)

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** The PRO (and the President) upload, caption, reorder and remove event photos
and news posters from the officer pages. This uses **multer**, which is **outside the CCIT 106
Weeks 2–9 boundary** (file uploads are a Round 2 topic). C2 still applies to financial reports,
resolutions and documents: those stay structured data, with no file uploads.

**Why the PRO:** the role matrix already gives the PRO "create/edit" for announcements and
"documentation" for events. Photos are part of both.

**How it is protected:**
- `requireRole('pro', 'president')` runs **before** multer, so a file is never saved for the wrong role.
- Only JPG, PNG and WebP: the browser's type is checked, then the file's first bytes (the
  type a browser sends can be faked).
- At most 10 files per upload, 5 MB each. The server names the file (time + random);
  the user's file name is never used, so it cannot overwrite or reach other folders.
- Uploaded files are saved in `public/uploads/events/` and `public/uploads/news/` (git-ignored).
- Removing a photo deletes the row, and the file too if it was uploaded.

**Simpler alternative we did not choose:** the team copies files into `public/img/` and the PRO
only picks, orders and captions them (no new library).

## C14 — Editing published content sends it back to Pending (keeps C3)

**Date:** 2026-10-20

**Decision:** The PRO may change published announcements (text or posters) and published
events. Saving a change moves the record from **Published back to Pending**: it is hidden from
the public until the VP Internal or the President approves it again. "Only drafts are edited"
now reads: drafts and published records can be edited; pending records are locked.

**Why:** fixing a mistake should not need an unpublish → edit → resubmit round trip, but
nothing reaches the public without an approver seeing it (C3).

**Exception:** photos of a **completed** event are documentation (like the write-up) and do not
need new approval.

## C15 — Seed the real SY 2026–2027 SSC officers (changes "seed data is fake only")

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** The seed script creates login accounts for the eight real SSC officers with their
school e-mails, and the public officer directory lists their real names and positions.
Student accounts stay fake.

| Position | Name | System role |
|---|---|---|
| President | Jester Carl SJ. Sumpay | president |
| VP for Internal Affairs | Ralph Joe Francis Abonal | vp_internal |
| VP for External Affairs | Jessil Martinez | student (no officer role) |
| Secretary | Ma. Lourdes Tulabot | secretary |
| Treasurer | Rj Patrick Sernal | treasurer |
| Auditor | Krystine Gospe | student (no officer role) |
| Public Information Officer | Camille Salvadora | pro (the PIO does the PRO's work) |
| Property Custodian | Luke Ronquillo | student (no officer role) |

**Risks we accept, and how they are limited:**
- Real names and school e-mails are personal data (RA 10173) and are now in the repository.
  Names and positions are already public on the SSC page. The e-mails are not on any public page;
  they appear only on the user's own profile and on officer-only lists (event registrants,
  officer requests).
- **No password is in the repository.** Every account gets `SEED_PASSWORD` from the git-ignored `.env`,
  so reading the repo does not let anyone log in.
- Student numbers are placeholders, not the officers' real numbers.

**Conditions:**
- Each officer is told and agrees to their school e-mail being used. If someone does not agree,
  their account goes back to a fake demo e-mail.
- Before any real deployment (Round 2), every officer sets their own password.
- Keep the GitHub repository private, or replace the e-mails with fake ones before making it public.

## C16 — Officer directory shows official portraits (changes "no photo column")

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** `officers` gets an optional `photo_path` column. The directory and the About page
show each officer's official SSC portrait; an officer without a photo shows their initials.

**How:** the originals (7–10 MB each, about 65 MB) stay in `public/directory/`, which is git-ignored.
Web copies resized to 600 × 900 px (about 60 KB each) are in `public/img/officers/` and committed.
The photos are not uploaded through the app; the team replaces the file to change a photo.

**Conditions:** same as C12 and C15: official SSC photos only, each officer agrees, and a photo is
removed if the officer asks.

## C17 — Resolutions have a photo and a signed PDF; the Secretary uploads them (changes C2)

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** Each resolution can have one **photo** (the pubmat) and one **PDF** (the signed copy).
The Documents page shows the photo with **Details**, **Preview** (opens the PDF) and **Download**
buttons; the resolution page also shows the PDF inside the page on wide screens.
The **Secretary** (and the President) upload, replace and remove the files on the officer page.
This changes C2, which kept resolutions as structured data only. Financial reports and other
documents are unchanged (no files).

**Workflow:** the President still publishes (C2-B). Files can be changed on drafts freely; changing
the files of a **published** resolution sends it back to **Pending** (same rule as C14), so the
President sees the new files before the public does. Pending resolutions are locked.

**Safety:** same middleware rules as C13. The photo must be a real JPG, PNG or WebP and the PDF a real
PDF (both checked by the file's first bytes), up to 10 MB each, server-chosen file names, saved in
`public/uploads/resolutions/` (git-ignored). `requireRole('secretary', 'president')` runs before the upload.

**Seed data:** the five official resolutions, s. 2025–2026 (No. 001–005), with their pubmats and
signed PDFs, are committed in `public/img/resolutions/` and `public/files/resolutions/`. They are
public SSC documents; they name officers and an adviser, so the C12 conditions apply.
Resolution titles may now be up to 255 characters (the official titles are long).

## C18 — One annual budget; liquidation reports list their receipts and sales

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** The SSC has **one budget for the whole school year** (₱1,000,000 for 2026–2027), stored in
`annual_budgets`. A financial report is a **liquidation report**: its receipts are rows in
`financial_report_expenses` and the products sold are rows in `financial_report_sales`.
The old per-report `budget` and `expenses` fields are removed.

**Everything is computed, nothing is typed twice** (this keeps the old rule "the remaining balance is
computed, never stored"):
- report total expenses = sum of its receipt lines
- report total sales = sum of quantity × unit price; net income = sales − expenses
- the year's spending = expenses of that year's **published** reports; left = budget − spending

**Who:** the Treasurer (and the President) add, edit and remove lines on **draft** reports and set the
annual budget; the President still publishes (C2-B). VP Internal can view. Lines are locked once a
report is pending or published (checked inside the SQL).

**Editing (update, 2026-10-21):** **New report** and **Edit draft** open one **report sheet** laid out like
the published report: title, period and school year at the top, then the **Expenses** and **Sales summary**
tables with every cell an input, then the notes. Saved lines have a **Remove** box; blank rows at the bottom
are new lines (empty ones are skipped); **Save and add more rows** saves and comes back with more blank
rows (no JavaScript). One **Save draft** saves the details and both tables in **one transaction**: if any
field or row has a mistake, nothing is saved and the errors name the table and row ("Receipts, row 3: ...").
Line ids must belong to that report. At most 100 rows per table per save. The report page shows the draft
exactly as it will be published, with an **Edit report** button.

**Seed data:** the SSC's liquidation reports for SSC SaurBETes and ORSEM 2026 (August 4–5, 2026),
copied line by line; their totals match the paper reports (₱6,446.00 / ₱6,930.00 / ₱484.00 and ₱5,731.00).

## C19 — Property Custodian role: items, availability and the borrowing log

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** A new role, `property_custodian`, is given to the Property Custodian (Luke Ronquillo in the seed)
and can be requested at registration. The custodian and the President now manage items; **the PRO no
longer does** (this changes the Items row of the role matrix).

**What the custodian does:**
- marks each item **Available** or **Not available** with a reason students can see ("Under repair");
  not-available items cannot be requested (checked in the dropdown AND on the server)
- on the **Borrowing desk**: hands over approved Item Borrowing requests, records **walk-in loans**
  (borrower found by student number; they must have an account), and marks loans **returned** with the
  condition (good, damaged, lost). Returning a request-based loan also completes that request.
- sees each item's **last borrower** and full **borrowing log** (who, how many, when out, due, returned,
  by which officer, condition, notes)

**Data:** new table `item_loans` (one row per handover); `items` gets `status` and `status_note`.
Units out and overdue loans are **computed**, never stored. A handover locks the item row
(`SELECT ... FOR UPDATE`) so the units lent can never exceed the stock. Items or users with loan history
cannot be deleted (RESTRICT), so the log is never lost; mark the item "Not available" instead.

**Privacy:** students see availability only, never who borrowed an item.

**Request workflow is unchanged:** PRO reviews, VP Internal or President approve/reject (C4).

## C20 — The PRO may post events that already happened

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** An event's date may be in the past, so the PRO can post an event after it happened
(e.g. to document it with photos). This replaces "dates must not be in the past" for events only;
transaction dates still cannot be in the past (C11).

**What stays the same:** a past event still goes Draft → Pending → Published and needs the VP Internal
or the President (C3). Students cannot register for it, because registration requires a published
event dated today or later (checked in the route and inside the SQL). After approval the PRO marks it
**completed** to add the write-up and photos, and it appears under "Past events".

## C21 — The PRO uploads videos to events and announcements

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** The PRO (and the President) can upload videos to **completed events** and to
**announcements**, on the same pages as photos and posters. Same rules as photos (C13, C14): event videos
need no new approval; adding or removing a video on a **published** announcement sends it back to Pending.

**Limits and safety:** MP4, WebM or MOV (iPhone), **one video per upload, up to 250 MB**, checked by type
AND by the file's first bytes (`ftyp` for MP4/MOV, `1A45DFA3` for WebM). Server-chosen file names, saved in
`public/uploads/` (git-ignored). `requireRole` runs before multer. A **title is required** (it names the
video for screen readers). Node's request time limit is raised to 30 minutes so a large upload on slow
Wi-Fi is not cut off.

**Playback:** the browser's built-in player (`<video controls preload="metadata">`), no JavaScript.
`preload="metadata"` loads only the first frame and length until someone presses play.
`express.static` supports Range requests, so viewers can jump to any point.

**Known limit:** no captions file (subtitles) yet; videos with speech should get captions in Round 2.

**Update (2026-10-20):** event photos and videos can also be uploaded while the event is a **draft**,
so the PRO can prepare them before sending it for approval (useful for past events, C20). They are still
shown publicly only after the event is completed. Pending and published events are locked. Deleting a
draft also deletes its uploaded files. The event page always shows a "Photos and videos" box that
explains when uploading is open.

## C22 — Event venue and capacity are optional

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** `events.venue` and `events.capacity` may be empty (NULL).
- No venue → pages show **"Venue to be announced"**.
- No capacity → **no limit**: registration stays open (still only for published events dated today or
  later); cards say "Open to all" and officer pages show "N registered (no limit)".
A capacity that is given must still be 1–9999 and cannot go below the number already registered.
The registration transaction treats NULL as "never full", so the old capacity lock still works for
events that have one.

## C23 — The President may permanently delete published news and public events

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** This changes the default "published content is unpublished, not deleted". The **President only**
can permanently delete a **published announcement**, or an event that is **published, completed or cancelled**.
Everyone else keeps the safer options: Unpublish (news) and Cancel (events).

**Safeguards:**
- `requireRole('president')` on both the confirmation page and the delete; a typed URL from any other role gets 403.
- A **confirmation page** first (no JavaScript): it lists what will be lost (registrations, photos, posters,
  videos) and points to Unpublish / Cancel as the safer choice. Only its POST button deletes.
- The allowed statuses are checked inside the SQL (`WHERE id = ? AND status IN (...)`); drafts keep using
  "Delete draft", pending items cannot be deleted.
- Registrations, photos and videos rows go with the record (ON DELETE CASCADE) and their uploaded files are
  deleted from disk. Concerns and transactions are still never deleted.

## C24 — News posts show a date the PRO chooses

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** `announcements.news_date` is the date shown on a post (e.g. the day the pubmat was posted
or the news happened). The PRO sets it on the form; it defaults to today, may be in the past, and cannot be
in the future. The News page, the dashboard and the post page show and sort by it. `published_at` still
records when it was approved on this website (shown to officers as "published here").
Changing the date of a live post sends it back for approval, like any other edit (C14).
Existing posts started with their news date = the day they were published.

## C25 — Office duty schedule and check-in replace biometrics and a QR scanner

**Date:** 2026-10-20 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** The SSC's weekly **Officer of the Day (OOTD)** duty is managed in the system: a
President-managed duty schedule, office **check-in / check-out** for officers, an **Office Now** page and an
**Officer Performance** page with CSS bar graphs.

**Why not biometrics or a QR scanner:** fingerprint (WebAuthn) and in-browser QR scanning need browser APIs
and libraries outside the CCIT 106 Weeks 2–9 boundary. Instead, identity is proven by the officer's **own
login**, **re-entering their password**, and an **office code that is only visible at the SSC office**. The
President can put the check-in link (with the code) in a printed QR code; the phone's normal camera app opens
it, so the app has **no QR, camera or chart code at all**. **No new npm packages** (only Node's built-in
`crypto`).

**Defaults:**
- A day may have more than one officer on duty. Each schedule row has a start time; Time In **more than
  15 minutes** after it counts as **late** (computed in SQL).
- The schedule, the office code, Office Now and Performance are **President only**
  (`requireRole('president')` at the mount).
- **One** office code for the whole office, set by the **President**: either **their own code** (4–10
  letters or numbers, saved in capitals so case does not matter; no spaces or symbols because it is typed
  on phones and goes into the printed link) or a **random** 6-character code without look-alikes
  (no 0/O, no 1/I). The old code stops working at once.
- **Time In** needs the office code **and** the officer's password; **Time Out** needs only the code.
- **One open log at a time**, and only for **today**: a log without a time-out from an earlier day is a
  "missing time-out" and never blocks a new Time In.
- Only users whose role is **not student** can check in (`requireOfficer`) or be scheduled.
- **Duty or visit is decided on the server** from the schedule, never from the form. A second Time In on a
  duty day, after timing out, is a visit.
- Photos come from the directory (C16) through the new optional, unique `officers.user_id` link; no photo or
  no link shows initials.
- **Times come from the database clock** (`NOW()`, `CURDATE()`, `DAYOFWEEK()`), never from the form or the
  browser. The officer is always `req.user.id`. Recording attendance is always a **POST**; `GET
  /office/check-in?code=` only shows the form, because link previewers and scanners open GET links.
- Performance counts a weekday's duties **from the day it was added to the schedule** up to today (future
  days cannot be missed; today counts once the officer has timed in). The attendance rate shows "–" when
  nothing was scheduled. Bar sizes are whole percents clamped to 0–100.

**Sample data:** the seed adds six weeks of **made-up** attendance for the seeded officers (some late, one
missing time-out, one missed duty). It is not their real record; tell the officers before a demo.

## C26 — Each service has its own page; appointments use an Officer of the Day calendar

**Status:** proposed by caacbang-creator, needs the team's confirmation.

**Decision:** "Services" (`/transactions`) shows three service cards and the student's own requests.
Each service has its **own page and form** instead of one shared form:

- **Clearance appointment** (`/transactions/new/clearance`) and **SSC appointment** (`/transactions/new/ssc`)
  show a **month calendar** built on the server from the duty schedule (C25). Each day shows the
  **Officer(s) of the Day** and how many appointments are already booked (numbers only, never names).
- **Item borrowing** starts at the photo catalog (`/items`), then `/transactions/new/borrow?item=N` shows that
  item's photo, details and availability beside the form.

**Defaults:**
- A day is **Open** when it is not in the past **and** at least one officer is scheduled that weekday.
  The server checks this again on submit; a closed day is refused with 422.
- Office hours for appointments are **8:00 AM to 5:00 PM**. Any time in that range is accepted
  (still no fixed slots, C11). There is **no daily limit**; the booked count is information only.
- **Booking for today:** the time must be **later than now** (the server's clock, checked on submit; the
  time box also starts at the next minute). Once office hours are over, today shows **Ended** and can't be
  picked.
- The calendar goes up to **5 months ahead**. Later dates are refused.
- The request type comes from the **URL**, never from a form field. The `transactions` table is unchanged.
- Old links (`/transactions/new?type=...`) redirect to the new pages.
- No JavaScript: picking a day is a normal link (`?date=...`), so the form appears after the day is chosen.

## C27 — The Property Custodian uploads one photo per item

**Status:** proposed by caacbang-creator, needs the team's confirmation.

**Decision:** `items.photo_path` (nullable). The Property Custodian (or President) adds, replaces or removes
one photo per item on the item form. Items start **without** a photo and show a blank "No photo yet"
placeholder. Same upload rules as C13: JPG/PNG/WebP, 5 MB, first bytes checked, server-chosen name,
saved in `public/uploads/items/` (git-ignored). The old file is deleted after a replace, a removal or
an item delete. Students see the photo and availability, never who borrowed it; the custodian keeps
the borrowing log (C19).

**Existing databases:** `ALTER TABLE items ADD COLUMN photo_path VARCHAR(255) NULL AFTER status_note;`
or run `npm run db:reset`.

## C28 — The client is SASO; the system manages many student organizations

**Date:** 2026-11-19 · **Status:** chosen by caacbang-creator; the other two members confirm in the PR review.

**Decision:** For Round 2 the client changes from the Supreme Student Council to the **Student Affairs and
Services Office (SASO)**, which oversees every student-led organization in CSPC. The SSC becomes
**one organization among many** (organization #1 in the seed).

**Data model (R1, to be built after the requirements are confirmed):**
- New `organizations` table: name and acronym (both UNIQUE), category, status
  (`pending`, `active`, `probation`, `inactive`), faculty adviser name and e-mail, description.
- New `org_members` table: `org_id`, `user_id`, `position` ENUM
  (`member`, `president`, `vp_internal`, `pro`, `treasurer`, `secretary`, `property_custodian`),
  `status` (`pending`, `active`, `rejected`), `UNIQUE(org_id, user_id)`.
  One student can be the Treasurer of one organization and a plain member of another.
- `users.role` keeps only **system-wide** roles: `student` (default), `saso_staff`, `saso_admin`.
  Officer positions move out of `users.role` into `org_members.position`.
- Content tables (announcements, events, officers, committees, financial reports, resolutions, documents,
  about) get an `org_id` foreign key.
- Officer routes move under `/orgs/:orgId/manage/...` and are protected by a new
  `requireOrgRole(...positions)` middleware that reads the position **for the organization in the URL**.
  Every query on those pages adds `AND org_id = ?`, so another organization's record returns **404**.

**Why:** organizations have their own officers, so a single global role cannot say "Treasurer *of which*
organization". A membership table is the standard many-to-many design (W6: FOREIGN KEY, UNIQUE).

**Alternative we did not choose:** keep `users.role` and add `users.org_id`. Simpler, but a student could
belong to only one organization.

## C29 — Campus services stay SSC-only

**Date:** 2026-11-19 · **Status:** chosen by caacbang-creator; the team confirms in the PR review.

**Decision:** Concerns, transactions (appointments, item borrowing), items and office duty (C25, C26, C27)
stay features of the **SSC organization only**. Announcements, events, the officer directory, committees,
About, financial reports, resolutions and documents become **per organization**.

**Why:** these services are run by the SSC office for the whole student body; other organizations do not
run an office. Making them per-organization would multiply the testing without a stated need.

## C30 — SASO oversight scope for Round 2 (to be confirmed in the SASO interview)

**Date:** 2026-11-19 · **Status:** proposed; every item must be confirmed with SASO staff (see
`docs/saso-interview.md`) before it is built. Anything SASO does not confirm moves to the Won't list.

1. **Organization registry and accreditation.** SASO registers organizations and reviews a yearly
   accreditation or renewal per school year. Default: the requirements are a **checklist** that SASO
   ticks as received (paper copies at the office), so C2 still holds: no document uploads.
2. **Activity proposal approval.** An organization's event goes to SASO after the organization's own
   approval and before it is published.
3. **Financial report review.** An organization's liquidation report goes to SASO after the
   organization's President and before it is published.
4. **Officer roster and adviser.** SASO sees each organization's active officers and its faculty adviser.
   Default: the adviser is a name and e-mail only; advisers do not log in (Won't for Round 2).

## C31 — The technical boundary now covers Weeks 2–16

**Date:** 2026-11-19 · **Status:** chosen by caacbang-creator; the team confirms in the PR review.

**Decision:** Round 2 is graded on the whole course, so the Week 11–16 topics are now allowed: CSRF tokens,
security headers and a Content-Security-Policy, login rate limiting, server-side validation helpers,
e-mail notification, automated tests (Vitest + SuperTest), and deployment. CLAUDE.md §1 is updated.

**Still true:** every new npm package is asked for **before** it is installed, and the reason is written here.
**Note for R4:** the handout shows `csurf`, which its authors have **deprecated** and no longer maintain.
When R4 starts we choose between a maintained package and a short hand-written token middleware.

## C32 — Three system-level roles: SASO moderator, SASO admin, external superadmin (changes C28)

**Date:** 2026-11-19 · **Status:** chosen by caacbang-creator; the team confirms in the PR review.

**Decision:** `users.role` becomes `student` (default), `saso_moderator`, `saso_admin`, `superadmin`.

| Role | Who | Can | Cannot |
|---|---|---|---|
| `saso_moderator` | SASO staff | View every organization; review accreditations, activity proposals and financial reports; tick checklist items; **return with remarks** | Give the final approval; manage accounts |
| `saso_admin` | SASO head | Everything a moderator can, plus **approve / reject**, create organizations, set organization status, assign an organization's President | Create or deactivate SASO accounts |
| `superadmin` | Outside SASO (e.g. the CSPC IT office) | Create, deactivate and change SASO accounts; lock and unlock any account; read the whole audit log | Review, approve, return or edit any organization record (403) |

**Rules:**
- The seed script creates the first **superadmin** (password from `.env`, never in the repository). There is
  no form that creates a superadmin, and the last active superadmin cannot be deactivated or locked.
- The superadmin creates the SASO admin and moderator accounts. Students still self-register (C10).
- Pages are protected at the mount: `/saso/...` → `requireRole('saso_moderator', 'saso_admin')`, approve and
  reject routes → `requireRole('saso_admin')`, `/admin/...` → `requireRole('superadmin')`.

**Why (separation of duties):** the person who manages accounts should not also be able to approve the work,
otherwise one account could give itself a role and then approve its own organization's submission. Keeping the
superadmin outside SASO, with no approval rights, means at least two different people are needed for both.
This also matches Week 12 (A01 Broken access control) and Week 4 (the IT office is a stakeholder).

## C33 — Additional Round 2 features

**Date:** 2026-11-20 · **Status:** chosen by caacbang-creator; the team confirms in the PR review.

**Decision:** the team adds features #1–#20, #22 and #23 from the suggestion list. They are written as
`docs/requirements.md` §4.5 (FR-CAL, FR-ACT, FR-ATT, FR-EVL, FR-MEM, FR-NOT, FR-CMP, FR-TRM, FR-PRV, FR-ACC,
FR-RPT, FR-SRC, FR-DIR, FR-NTE, FR-AUD, FR-SES, FR-FRM, FR-DUE, FR-ARC, FR-PDF, FR-PWA). Rows marked
**Interview** are built only after SASO confirms them. #21 (QR images in the app) and #24 (online elections)
are in the Won't list.

**Build order:** core first (R1 schema, R2 access control, R3 SASO functions), then the **Must** features, then
Should, then Could. A Could feature that is not finished and tested by Week 17 moves to Known issues
instead of being demonstrated half-done.

**What R1 must already allow, so later features need no schema rewrite:**
- `org_members.school_year` (FR-TRM-01), so a position belongs to a year
- a `venues` table and `events.venue_id` (FR-ACT-01/02)
- `users.privacy_consent_at` (FR-PRV-01)
- later tables (`notifications`, `event_attendance`, `event_evaluations`, `memos` + `memo_acknowledgements`,
  `org_notes`, `password_resets`, `membership_dues`, `saso_forms`) are added by their own milestones

**Need approval before they start (C31 "ask before every install"):**
- **#22 PDF:** a PDF library is a new package. Fallback with no package: a print page and the browser's
  "Save as PDF".
- **#23 PWA:** a web app manifest and a service worker, which is client-side JavaScript. CLAUDE.md allows
  no JavaScript "for effects"; a service worker is for offline use, not effects, but the team must approve
  it explicitly when R-milestone F3 starts.
- **#11 password reset** depends on the e-mail integration (R5).

## C34 — The active organization replaces `/orgs/:orgId/manage` URLs

**Date:** 2026-11-20 · **Status:** AI-suggested during R2; the team confirms in the PR review.

**Decision:** officer pages keep their Round 1 addresses (`/manage/announcements`, ...). They act on the
user's **active organization**, stored in the session as an id only. On every request `loadUser` checks
`org_members`: the id is used only if the user is an active officer of that organization in the current
school year; otherwise the first organization where they are an officer is used. An officer of several
organizations changes it with the sidebar's "Working in" form (POST `/preferences/organization`), which
refuses any other organization (403).

**Why:** C28 planned `/orgs/:orgId/manage/...`. That changes about 300 links, form actions and redirects in
40 views for no extra safety: the server must check membership either way, and both designs scope every
query with `AND org_id = ?`. The session design keeps the change small and easy to defend.

**Rules kept:** a record of another organization is a 404 (the id is in the SQL); positions come from
`org_members`, never from a form; the SSC services (concerns, requests, items, office duty) use the user's
SSC position (`requireSscRole`), whatever the active organization is (C29).

**Also in R2:** `users.role` holds only the system role (C32); the Round 1 officer-request columns and page are
removed — joining is a membership request that the organization President approves (`/manage/members`);
`about_ssc` became `org_about` (one row per organization); public About, Officers and Documents pages take
`?org=` (default the SSC); a pending or inactive organization is hidden from the public (404).

## C35 — How the SASO review works (R3)

**Date:** 2026-11-20 · **Status:** AI-suggested defaults built in R3; **each row must still be confirmed in the
SASO interview** (C30). If SASO answers differently, the change is small and recorded here.

| Topic | Built as |
|---|---|
| Two SASO steps | A SASO moderator **endorses** an activity proposal or financial report; the SASO admin can approve **only an endorsed** record (the SQL requires `saso_endorsed_by`). Either may return it to the organization as a draft; the remarks start with "SASO:". |
| Events | The organization's VP Internal or President "approve" now sends the event to `saso_review`; it is public only after the SASO admin approves. |
| Financial reports | The President's "publish" is now "Send to SASO"; the SASO admin's acknowledgement publishes it. Resolutions and documents are **not** sent to SASO. |
| Accreditation | One application per organization per school year (UNIQUE). Six paper documents (constitution, officer list, member list, adviser letter, plan of activities, previous financial statement), ticked by the moderator as they arrive. The admin can approve only when all six are in; approval makes the organization **active**. Rejection does not change the organization's status: the admin sets it on the registry page. |
| Registry | Only the SASO admin creates organizations (they start **pending**), sets status and assigns the President by student number. The SSC can never be made inactive (it runs the campus services, C29). |
| Office accounts | Created by the superadmin with a `@cspc.edu.ph` staff e-mail and a first password given in person (no e-mail yet; R5). Student accounts keep the student role. The last active superadmin can never be locked or lose the role (checked in the SQL). Nobody can lock or change their own account. |
| Audit log | `audit_log` rows for every SASO decision, organization registry change, accreditation submission and account change. The SASO admin sees `saso.*` rows; the superadmin sees all. No passwords, session ids or form bodies. |

**Why the endorse step:** C32 says the moderator reviews and only the admin approves. Without the endorse
step the admin could approve a record nobody checked; with it, two different SASO people are always involved.

## C36 — Security hardening without new packages (R4, W12)

**Date:** 2026-11-20 · **Status:** AI-suggested during R4; the team confirms in the PR review.

**Decision:** the W12 checklist is met with hand-written middleware (`middleware/security.js`), so **no new
package** is installed (C31 still applies to later ones). Each piece is short enough to explain line by line.

| W12 item | How |
|---|---|
| CSRF | A random 32-byte token per session (`crypto.randomBytes`), in a hidden `_csrf` field as the first field of all 90 POST forms; compared with `crypto.timingSafeEqual`. Wrong or missing → 403 "form expired". File forms (multipart) are checked in `middleware/upload.js` right after multer reads them, and the saved files are deleted if the token is wrong. `csurf` was not used (deprecated). |
| Headers / CSP | `default-src 'self'`, no `unsafe-inline`, `object-src 'none'`, `form-action 'self'`, `frame-ancestors 'self'` (the resolution page frames its own PDF); `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Permissions-Policy`, HSTS only over HTTPS; `X-Powered-By` off. The three inline `style=""` bars on the duty performance page became `.pct-N` classes (steps of 5%). |
| Login rate limit | In memory: 5 failed tries per (IP + e-mail) and 20 per IP within 15 minutes → 429 with a "wait N minutes" message, even with the right password. A restart clears it (acceptable for one server; a shared store is needed only with several servers). Trade-off: someone can block one account's logins for 15 minutes from the same IP. |
| Timing | bcrypt runs against a dummy hash when the e-mail is unknown, so response time does not reveal which e-mails exist. |
| No stack traces | The error handler logs `[error ABCD1234]` with the stack; the page shows only the reference id. A too-large form is 413. `/error-test` removed. |
| Audit log | Added: `auth.login`, `auth.login_failed` (never the typed e-mail or password), `auth.login_blocked`, `auth.logout`, `org.member.*`. |
| Session secret | The app refuses to start if `SESSION_SECRET` is missing or shorter than 32 characters. |
| npm audit | `npm audit fix` (in-range updates of body-parser, multer, qs). `npm audit --omit=dev`: **0 vulnerabilities**. Two moderate findings remain in `nodemon` (dev only, never deployed); the only fix is a breaking downgrade, so it waits for a nodemon release. |

## C37 — E-mail notifications with nodemailer (R5, W13)

**Date:** 2026-11-20 · **Status:** recorded **before** `npm install` (C31); the team confirms in the PR review.

**Package:** `nodemailer` **10.3.1**, pinned exactly (`--save-exact`). It is the usual way to send e-mail from
Node, has no dependencies of its own, and the W13 handout asks for one third-party service. Version 10.3.1 was
chosen because it is about three weeks old; the newest release (10.6.0) was four days old on this date.

**What is sent (short, plain text, no personal data other than the receiver's own):**
- a membership request approved or rejected (to the student)
- an accreditation returned, approved or rejected (to the organization President who sent it)
- an activity proposal or financial report returned or approved by SASO (to its author)
- a concern answered (to the student; never for anonymous concerns)

**Rules:** `mailer.js` (next to `db.js`) never throws: a failed or slow e-mail is logged and the main action has
already succeeded (W13 "failure never breaks the main action"). Routes do not wait for it. Without SMTP settings
in `.env` the mailer only logs "would send to ..." — the demo and the tests need no mail server. SMTP passwords
live only in `.env`.

## C38 — Automated tests with Vitest and SuperTest (R6, W14–15)

**Date:** 2026-11-20 · **Status:** recorded **before** `npm install` (C31); the team confirms in the PR review.

**Packages (dev only, pinned exactly):** `vitest` **5.0.5** (test runner; about five weeks old, needs Node 22.12+ —
we use 24) and `supertest` **7.3.1** (sends HTTP requests to the Express app without starting a server; seven
weeks old). Neither is deployed: they are `devDependencies`.

**Rules:**
- `app.js` exports the app; `server.js` starts it (`npm start`). Tests `require('../app')` and never open a port.
- Tests use a **separate database**, `ssc_test` (`DB_NAME` set by `vitest.config.js`). The test setup refuses to
  run unless the name ends in `_test`, so `npm test` can never wipe the demo data in `ssc_db`.
- `database/seed.js` now builds the database named in `DB_NAME` (it used to always rebuild `ssc_db`, even when
  `DB_NAME` said otherwise). The name is checked to be letters, digits and `_` before it is put in the SQL.
- Test files are plain CommonJS with Vitest's globals (`describe`, `it`, `expect`), like the rest of the code.
- Mutation check: `tests/mutation-check.js` breaks one key line at a time (for example removes \`AND org_id = ?\`),
  runs the tests and restores the file. A mutation the tests do not notice ("survived") shows a missing test.

**C38 result (2026-11-21; updated 2026-11-22: 105 tests, 15 of 15 mutations killed):** `npm test` — 4 files, 70 tests, all pass. `npm run test:mutation` — first run 11 of 13
mutations killed; the 2 survivors (members treated as officers, "president" given through `setPosition`) got new
tests; second run **13 of 13 killed**. The demo database `ssc_db` was checked unchanged after a full test run.

## C39 — Deployment settings and a database session store (R7, W16)

**Date:** 2026-11-21 · **Status:** AI-suggested during R7; the team confirms in the PR review.

**Decision:** sessions are kept in a MySQL table `sessions` by a hand-written store (`sessionStore.js`, about 40
lines) instead of the default memory store, which loses every login on restart and is not meant for production.
**No package is installed:** the only maintained one, `express-mysql-session` (last release July 2024), brings
its own older copy of `mysql2`; ours reuses the app's pool. Expired rows are deleted every hour.

In production (`NODE_ENV=production`): `trust proxy` is set to **1** (only the hosting service's own proxy is
trusted, so a visitor cannot fake their IP address for the login limit), and the session cookie is `secure`
(HTTPS only). HSTS is already sent over HTTPS (C36). `PORT` comes from the environment (`server.js`).

**Still in memory (known limit):** the login rate limiter. With one server this is fine; with several it would
need a shared store.

## C40 — F1 features: calendar, notifications, My data, change password (C33)

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator; the team confirms in the PR review.
No new package.

| Feature | How |
|---|---|
| Calendar (FR-CAL-01) | `/calendar?month=YYYY-MM&org=&category=`, public. Published, completed and cancelled events of public organizations only (never drafts or events waiting for SASO). The weeks are built in the route; a real `<table>` on wide screens and a plain list on phones. Filters are allow-listed. |
| Notifications (FR-NOT-01/02) | `notifications` table; root-level `notify.js` (next to `mailer.js`) saves the in-app message **and** sends the e-mail, and never breaks the action. Sent for membership decisions, SASO decisions, accreditation decisions, organization approvals and returns of announcements, events, financial reports, resolutions and documents, SSC request decisions and answered concerns. Nobody is told about their own action. Links go straight to the page; marking as read is a POST ("Mark all as read"), so no GET changes data. Memo notifications wait for the memo feature (F2). |
| My data (FR-PRV-02) | `GET /profile/data` downloads `my-data.json` with the user's own profile, memberships, registrations, concerns, requests, loans and duty logs, read only by `user_id = ?`, never the password hash, `Cache-Control: no-store`, audited. It is a file for the person to keep (RA 10173 right of access), **not** a JSON API for other programs (C1 boundary). |
| Change password (FR-ACC-01) | `/profile/password`: current password checked with bcrypt and counted by the login limiter; new 8–72 characters, typed twice, different from the current one; passwords are never sent back to the form. After a change the session id is renewed, every **other** session of the user is deleted, and the change is audited. Locking an account now also deletes all its sessions at once. |

## C41 — F1 features built with SASO defaults (no interview yet)

**Date:** 2026-11-22 · **Status:** the SASO interview could not be held; caacbang-creator asked to build with
defaults. **Every row below is a default to confirm with SASO later** (`docs/saso-interview.md`, section G).
Each default is one constant or one line, so changing it later is small.

| Feature | Default built | Where to change it |
|---|---|---|
| Venue conflicts (FR-ACT-01) | Two events clash when they are at the same **campus venue** (from the `venues` list) on the same day and their times overlap. Checked against events of **any** organization that are waiting for approval, with SASO or published — on save, on submit, on the organization's approval and on SASO's approval. An event with no end time counts as **2 hours**. A clash with a public event names it; a clash with an unpublished one only says the time is taken. Off-campus / undecided venues are typed as text and never checked. | `eventModel.findVenueConflict` |
| Venue list (FR-ACT-02) | The five seeded venues; no management page yet (the SASO admin edits the table) | Known issue |
| Post-activity report (FR-ACT-03) | Filing the report (what happened + how many attended) **is** what marks a past event completed, so a completed event always has its report. Photos can be added after. | `routes/manageEvents.js` complete route |
| Overdue reports (FR-ACT-04) | Overdue **7 days** after the event date while still unreported | `eventModel.REPORT_DUE_DAYS` |
| Compliance (FR-CMP-01/02) | Three checks per organization this school year: no overdue post-activity report; accreditation **approved**; **at least one** financial report sent to SASO. SASO sees every public organization (problems first) and the list of overdue events; each organization's President sees only their own. | `models/complianceModel.js` |
| Officer terms (FR-TRM-01) | Every membership belongs to one school year (June–May). Earlier rosters stay and can be viewed read-only by the organization's President and by SASO. "Carry over" copies last year's **active** members into this year as **plain members** (the President gives positions again); people already in this year, and locked accounts, are skipped. Each year's President is still assigned by the SASO head. | `orgMemberModel.carryOver` |

**Consequence to know:** on 1 June every position ends (positions belong to a school year), so officers lose their
officer pages until the SASO head assigns the new Presidents and they carry over their members.

## C42 — F2 features: password reset, attendance, certificate, evaluations

**Date:** 2026-11-22 · **Status:** built with defaults on request of caacbang-creator (no SASO interview);
**the rows marked "default" are to confirm with SASO.** No new package.

| Feature | How |
|---|---|
| Password reset (FR-ACC-02) | `/forgot-password` always answers "If that e-mail has an account, a link was sent" (no account enumeration) and shares the login limiter. The link carries 32 random bytes; only their **SHA-256 hash** is stored. Valid **30 minutes**, works **once**, and a newer link cancels older ones. The new password is set and the code used up in one transaction (`FOR UPDATE`), then every session of the account is deleted. The code is hidden in the request log and the error log. Without SMTP (on the team's computers only, never in production) the server log prints the link so the feature can be tried. |
| Attendance (FR-ATT-01) | Default: the organization's PRO or President opens attendance **on the event day** and gets a 6-character code (letters and digits that cannot be confused), shown only on the officers' page. A **registered**, logged-in student types it on the event page; all rules are in one `INSERT … SELECT`, and `UNIQUE (event_id, user_id)` blocks a second record. Completing the event closes attendance. The QR image is still made outside the app (C25). |
| Certificate (FR-ATT-02) | `/events/:id/certificate` for an attendee of a **completed** event; anyone else gets 404. A print style hides the site, so the browser's "Save as PDF" makes the file (no PDF package, C33 #22 fallback). |
| Evaluations (FR-EVL-01/02) | Default: three fixed questions rated 1–5 plus an optional comment (500 characters), once per attendee of a completed event (`UNIQUE`, CHECK 1–5). The user id is stored **only** to allow one evaluation each; the results page (organization officers and SASO) shows averages as bars and the comments, never names. |

## C43 — F2 features: memos, semester report, search and pages, venue list

**Date:** 2026-11-22 · **Status:** built with defaults on request of caacbang-creator; **"default" rows are to
confirm with SASO.** No new package.

| Feature | How |
|---|---|
| Memos (FR-MEM-01/02) | SASO staff and the head post a memo to **all** public organizations or to chosen ones (ids are allow-listed against the public list; others are ignored). Each addressed organization's current President gets a notification and acknowledges **once** (`acknowledged_at IS NULL` in the UPDATE). SASO sees "Acknowledged: n of m" and who acknowledged. A memo addressed to another organization is a 404 for a President. |
| Semester report (FR-RPT-01/02) | SASO head only, at `/saso/report`; counts only, **no personal data**. Default semesters: **June–October, November–March, April–May (midyear)**; any period can be chosen. Activities proposed / approved / returned / completed / cancelled, overdue reports, financial reports acknowledged / returned / waiting, and one line per organization. Printable (print style) and downloadable at `/saso/report/csv`; CSV cells are quoted and a leading `= + - @` is neutralised (CSV injection). |
| Search and pages (FR-SRC-01) | News and upcoming events: `?q=` searches the title, text or venue and the organization acronym (placeholders, never SQL text), **20 per page** with Previous / Next links; a bad page number means page 1. The organization directory already had its search (R2). |
| Venue list (FR-ACT-02) | The SASO head adds venues (`UNIQUE` name) and retires or brings them back; a retired venue stays on old events but cannot be chosen for a new one. |

## C44 — F3 features: session expiry, SASO notes, forms, dues, archive, PDF certificate

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator ("go on, but not the installable phone app").
**#23 (PWA) is not built** and stays out. **No new package**, including for the PDF.

| Feature | How |
|---|---|
| Session expiry (FR-SES-01) | Sessions now end after **2 hours without activity** (`rolling: true`), not 2 hours after login. At login a marker cookie `ssc.seen=1` (no id, no secret) is set and logout removes it; when it is present but the session is gone, the login page says "You were logged out after 2 hours without activity". The page asked for is still returned to after login (R2). |
| SASO notes (FR-NTE-01) | On SASO's organization page only (all under `/saso`, so every other role is refused at the mount). Both SASO roles add notes (2,000 characters); notes are never edited or deleted. |
| Forms (FR-FRM-01) | The SASO head uploads blank forms as **PDF** (role checked at the mount before multer, PDF type **and** first bytes `%PDF-`, server-chosen file name, 10 MB, CSRF checked after multer; C13). The public `/forms` page lists active ones; a form is retired, never deleted. |
| Dues (FR-DUE-01) | The Treasurer or President records an amount and the date paid for each **active** member this school year (one row each, `UNIQUE`); no online payment (Won't). The insert only works for an active member of the officer's own organization. Members see their own status on My profile. Default: no fixed amount; each payment's amount is typed. |
| Archive (FR-ARC-01) | The SASO head closes a school year **that has already ended** (never the current one). Its financial reports and accreditations then become read-only: every change query on them has `AND school_year NOT IN (closed years)` in the SQL, and a new report for a closed year is refused. SASO staff read the archive by year. Default: events, memberships and dues are not locked (they belong to the year by date and are already past). |
| PDF certificate (FR-PDF-01) | `pdf.js` writes the PDF by hand: one A4 landscape page using two of the standard PDF fonts (Helvetica, Helvetica-Bold), so nothing is embedded and no package is needed. Text is converted to the font's encoding (accented letters such as ñ are kept; unknown characters become "?"), and `\ ( )` are escaped. Same rule as the certificate page: an attendee of a completed event, otherwise 404. |

## C45 — Organization profile and logo

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator; closes the last gap of CLAUDE.md §4a
("Org officers: edit own org profile") and FR-DIR-01 (logos). No new package.

An organization's President edits, at `/manage/org-profile`, only the **description and the adviser's name and
e-mail**; the name, acronym, category and status stay SASO's (other form fields are ignored, and the id comes from
`req.org`, never the form). The logo follows the photo rules (C13): role checked at the mount before multer,
JPG / PNG / WebP by type **and** first bytes, 5 MB, server-chosen name, CSRF checked after multer; the old file is
deleted when it is replaced or removed. Without a logo the acronym badge is shown. Logos appear on the home page,
the directory and the organization page (`alt=""` there, because the name is printed beside them).

## C46 — Each organization's content stays inside that organization

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator ("the news about the SSC and others are still
accessible even if it is not opened in the SSC"). No new package.

- **SASO's top menu** has only what every organization shares: Home, Organizations, Calendar, SASO forms.
  The home page lists the organizations; it no longer mixes every organization's news and events.
- **Each organization has its own menu bar** under the header (`views/partials/org-nav.ejs`): Overview, About,
  News, Events, Officers, Documents. The SSC's bar also has Concerns and Services (C29).
- `/announcements`, `/events`, `/about`, `/officers` and `/documents` always show **one** organization (`?org=`).
  Without `?org=` the visitor is sent to `/orgs` to choose one (before: the SSC, or everyone's news mixed together).
  A bad or hidden organization is still a 404.
- One record's page (an announcement, an event, a document) shows the bar of the record's **own** organization,
  read from the record, never from the address.
- The searches and page links keep `?org=`, so a search never leaves the organization.
- The **calendar stays campus-wide** (SASO's view, filterable by organization). The student dashboard shows news
  and events of the SSC (every student's council) and of the organizations the student is an active member of.

## C47 — Event waitlist and cancelling a registration

**Date:** 2026-11-22 · **Status:** default built on request of caacbang-creator; confirm with SASO. No new package.

- A student can **cancel their own registration until the day before** the event (on the day, attendance has
  started and the spot can no longer be passed on). Ownership is in the SQL (`WHERE event_id = ? AND user_id = ?`).
- When an event is **full**, a logged-in student can join its **waitlist** (`event_waitlist`, UNIQUE per event and
  student). It is refused while spots are left, for a student already registered, and when registration is closed.
- When a registered student cancels, **the first student waiting is registered automatically** in the same
  transaction (event row locked with `FOR UPDATE`), leaves the waitlist, and is told by notification and e-mail.
- The student sees their place in line on the event page and their waitlists on *My events*; they can leave it.
- Known limit: if officers raise an event's capacity, waiting students are not moved up automatically; they can
  register themselves because spots show as open again.

## C48 — My organizations page

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator. No new package.

`/my-organizations` (login required) lists every organization the student belongs to or asked to join this
school year, with the status (pending / active / rejected), the position, and the two newest announcements of
each active membership. The memberships are the ones `loadUser` already reads with `user_id = ?`; nothing comes
from the address. Linked from the dashboard and the phone menu.

## C49 — Day-before event reminders

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator. No new package (uses the e-mail of C37).

`reminders.js` runs when the server starts and then every hour (`server.js`, so the tests never start it). It finds
registrations for a **published** event happening **tomorrow** that were not reminded yet, and tells each student
once by in-app notification and e-mail (time, venue, and a reminder to cancel so the waitlist moves, C47).
"Once" is kept by `event_registrations.reminder_sent_at`: the UPDATE has `AND reminder_sent_at IS NULL`, so two
overlapping runs cannot both send. A failed run is logged and retried the next hour; it never stops the server.
A student who registers late (or gets a waitlist spot) the day before is reminded at the next hourly run.

## C50 — Bulk member invite

**Date:** 2026-11-22 · **Status:** default built on request of caacbang-creator; confirm with SASO. No new package.

On *Members*, an organization's President pastes up to **100 student numbers** (one per line, or separated by
spaces, commas or semicolons; same format rule as registration). For this school year only:
- an active **student** account with no row this year becomes an **active member** (position `member`);
- a student who had **asked to join** (pending) is approved;
- an active or rejected row is left as it is and reported as "already listed";
- a number with no student account is reported as "not found" (SASO accounts have no student number).
Each student added is notified. An empty list, a bad number or more than 100 is **422** with the text kept.
The organization is `req.org` (President of the active organization, checked at the mount), never the form.

## C51 — Handing the presidency over

**Date:** 2026-11-22 · **Status:** default built on request of caacbang-creator; confirm with SASO. No new package.

- On *Members*, the organization's **President nominates a successor**: an **active member of this school year**
  of the same organization (never themselves), with an optional reason (500 characters). The member is looked up
  with `org_id = req.org.id`, so another organization's member is not found (422).
- **One nomination waits at a time** per organization (`INSERT … WHERE NOT EXISTS`). The President can
  **withdraw** it while it waits. Nothing changes until SASO decides.
- The **SASO head** approves or rejects it on the organization's registry page (listed on the SASO home page).
  Approving runs **one transaction**: the nomination is marked approved, the outgoing President becomes a member
  and the nominee becomes President (the same statements as FR-OR-06, `orgMemberModel.setPresident`).
  Rejecting needs remarks, which the President sees. The moderator can see, not decide (C32).
- The nominee and the outgoing President are notified. Every step is in the audit log. Nominations are kept as
  a record (`president_nominations`), never deleted. SASO's direct "Assign President" stays for emergencies.

## C52 — Concerns for every council (changes C29 for concerns)

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator ("go 1-7", feature 6). **This changes C29:**
concerns are no longer SSC-only. Transactions, items and office duty stay SSC-only. The team should update the
C29 line in CLAUDE.md §3 to match. No new package.

- `concerns.org_id` (NOT NULL, FK to `organizations`, default 1 so every earlier concern stays the SSC's).
- The student **chooses the council** on the form (any organization the public can see; allow-listed on the
  server; `?org=` only pre-selects). The SSC is the default. Anonymous concerns (C8) work the same way.
- `/manage/concerns` is mounted with `requireOrgRole('pro', 'vp_internal', 'president')`: the same positions as
  before, but in the officer's **active organization**. Every query has `AND org_id = ?` with `req.org.id`, so
  another council's concern is a **404** and its status cannot be changed.
- The student is told which council answered. Public tracking by reference number is unchanged (status and
  response only). The dashboard counts and sidebar link moved from "SSC services" to each organization's tools.
- Menus: *Concerns* is in SASO's top menu (shared by every council), and each organization's bar has
  *Send a concern*, which pre-selects that council.

## C53 — SASO dashboard charts

**Date:** 2026-11-22 · **Status:** built on request of caacbang-creator. No new package, no chart library, no
client JavaScript.

The SASO office home shows two charts under the "waiting" tiles (the tiles already are the review numbers):
- **Approved events per month** of this school year (June to May, every organization; published, completed and
  cancelled events, all of which passed SASO). Columns scaled to the busiest month.
- **Compliance this school year**: per organization, how many of the 3 checks (C41) it meets, the ones behind first,
  each linking to the organization.
Bars are plain CSS sized by a class (`pctClass`), so the CSP still needs no inline styles. One series per chart, so
one hue (`--chart-1: #6E8BF5`, checked with the dataviz palette validator against the card colour: lightness band
and 3:1 contrast pass). Every number is printed as text, and the month chart has a "Show as a table" view, so
nothing depends on seeing the bars or their colour. Because there is no JavaScript, there are no hover tooltips.

## C54 — Light theme and a light/dark button (Round 1 critique "no light mode")

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team; the team confirms in the PR
review. No new package, no client JavaScript.

- **Colours are variables.** `public/css/style.css` starts with two palettes. The **dark** palette (navy and gold)
  stays the default look. The **light** palette changes only the variables: light page (`#F4F7FB`), white cards,
  navy text. `--white` / `--silver` were renamed `--ink` (body text) and `--heading`, because in light mode body
  text is not white. `--on-dark` is the white text on blue, red and navy fills, white in both themes.
- **Gold on white.** The bright gold `#F2C14E` is only 1.7:1 on white, so it is never text in light mode. Gold
  **text** uses `--gold-text`: `#8A6100` in light mode (5.5:1 on white, 5.2:1 on the page colour). The bright gold
  stays for borders, underlines, fills and the focus ring (which keeps its navy inner ring).
- **What stays navy.** The header, the footer, the home and photo heroes and the photo viewer stay navy in both
  themes (they are listed with `:root` in the dark palette). So the logo PNG, which is made for a dark background,
  is always on navy and no light logo file is needed.
- **The button.** A small POST form in the header (`views/partials/theme-toggle.ejs`, also in the phone Menu) sends
  `theme=light` or `theme=dark` with the CSRF token and the current address. `routes/theme.js` checks the value
  against an **allow-list** (`light`, `dark`; anything else: **400**), saves it in `req.session.theme`, and redirects
  **303** back to the same page (Post/Redirect/Get). The return address must be a path on this site, the same rule as
  `/preferences/sidebar`; anything else (`//evil.example`, `https://…`) goes to `/`.
- **On every page** a middleware in `app.js` puts the saved value in `res.locals.theme` (only `light`, `dark` or
  `null`), and `head.ejs` writes `<html data-theme="…">`. With **no choice saved** there is no `data-theme`, and the CSS
  follows the computer's own setting with `@media (prefers-color-scheme: light)`. CSS cannot share one block between
  a selector and a media query, so the light palette is written twice; change both copies together.
- Both buttons ("Light mode", "Dark mode") are in the page; the palette shows only the one that switches away from
  the theme on screen (`--theme-to-light` / `--theme-to-dark`), so the label is right even when the theme came from
  the computer's setting.
- The choice lives in the session, so it works without logging in. Login and logout start a new session
  (session fixation, W11); the theme value is copied into the new session, nothing else. It is not stored in the
  `users` table: the session is enough for a display preference, and it needs no database change. After the session
  ends (2 hours idle) the site follows the computer's setting again.
- Small dark-mode changes: faint white tints (2–6 % white) now come from three variables (`--tint`, `--tint-hover`,
  `--tint-strong`), so a few backgrounds moved by 1 % white. Not visible in practice.

## C55 — Announcement audience: all students or members only

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. **Confirmed by the team
2026-11-30** (SASO staff read members-only posts).
No new package.

- `announcements.audience` ENUM('all', 'members'), default 'all', so every earlier post stays public.
- The PRO or President chooses it on the announcement form (two radio tiles). The server checks it against an
  **allow-list** (`AUDIENCES` in `announcementModel.js`); anything else is a **422** and nothing is saved.
- **Who reads a members-only post:** logged-in users who are an **active** member of that organization this school
  year (officers are active members), and SASO staff (`saso_moderator`, `saso_admin`). A pending or rejected
  membership does not count. The superadmin does not read organization content (C32).
- **How it is enforced:** `loadUser` already reads the user's memberships fresh on every request; it now also keeps
  `req.memberOrgIds` (active ones). `viewerOf(req)` in `middleware/auth.js` turns that into `{ isSaso, memberOrgIds }`,
  and `audienceFilter(viewer)` in the model adds `AND (a.audience = 'all' OR a.org_id IN (?))` to **every public
  query** (news list, one post, the organization page, the dashboard). The organization ids are placeholder values,
  never typed by the user. A post the viewer may not read is a **404**, exactly like a draft, so its title is not
  revealed.
- Officer pages (`/manage/announcements`) are unchanged: officers of the organization see all its posts.
- **Known limit:** the poster image files are in `public/uploads/news/`, so someone who already knows a poster's
  file name can open the image. The text, title and page are protected. Moving members-only posters behind a route
  is a later change if SASO wants it.

**Existing databases:** `ALTER TABLE announcements ADD COLUMN audience ENUM('all','members') NOT NULL DEFAULT 'all' AFTER category;`

## C56 — Scheduled publishing of announcements

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. **Default; confirm with SASO.**
No new package, no timer or background job.

- `announcements.publish_at` DATETIME NULL. NULL (the default, and every earlier post) = visible as soon as it is
  approved, as before.
- The form has an optional **Publish on** field (`<input type="datetime-local">`). The server checks the exact format,
  a real date (no 30 February) and a time **in the future**; otherwise **422**. When editing, an unchanged time that has
  already passed is accepted (the post is simply live).
- Approval works as before: the status becomes `published`. The schedule is enforced where posts are **read**: every
  public query adds `AND (a.publish_at IS NULL OR a.publish_at <= NOW())`, next to the audience filter of C55. So no
  job has to "wake up" at the time: the first page loaded after that moment shows the post. A scheduled post is a
  **404** by its URL before then, like a draft.
- `NOW()` is the database's clock; the app and MariaDB run on the same server, so the form check (Node's clock) and
  the query agree. The officer pages show "Scheduled … hidden from students until then" (`is_scheduled` is computed
  by the database) and a "Scheduled" tag in the list. The approval notification says when it will appear.
- The news date (C24) may be the publishing day of a scheduled post, but not later.
- **Events are not scheduled** (left out on purpose): an event already has its own date and goes through SASO; adding
  a hidden-until time there would touch registration, the calendar and the venue check. Proposed only if SASO asks.

**Existing databases:** `ALTER TABLE announcements ADD COLUMN publish_at DATETIME NULL AFTER published_at;`

## C57 — Review history: every decision kept, not only the latest remark

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. No new package.

- New table `review_history` (item_type, item_id, org_id, reviewer_id, stage, action, remarks, created_at).
  - `item_type`: announcement, event, financial_report, resolution, document, accreditation.
  - `stage`: `organization` (the VP Internal / President inside the organization) or `saso`.
  - `action`: approved, returned, endorsed (SASO moderator), rejected (accreditation).
- A route writes the row **right after its status change succeeded** (`affectedRows = 1`), so a refused action
  (approving twice, returning a draft) never adds a row. Where: announcements, events, financial reports, resolutions
  and documents (approve / publish / send to SASO, return), SASO reviews of events and financial reports (endorse,
  approve, return) and accreditations (return, approve, reject). The audit log (C36) is unchanged; it records who did
  what, this table keeps the **remarks** for the people working on the record.
- The record's own `review_remarks` / `saso_remarks` columns still hold the latest remark, so nothing that reads them
  changed.
- **Shown** as "Review history" (oldest first) on the officer page of each record, on the SASO review page and on the
  organization's accreditation page (`views/partials/review-history.ejs`, variable `reviewTrail`).
- **Access:** `listFor(type, id, orgId)` always has `AND org_id = ?`. Officer pages pass `req.org.id` and already answer
  404 for another organization's record; SASO pages pass the record's own `org_id`. `item_id` has no FOREIGN KEY
  because it points into a different table for each type; `org_id` and `reviewer_id` have one.
- Deleting a draft leaves its history rows (they are only read through the record, so they are never shown again).
  Membership decisions, transactions and nominations are not included: they have no return-with-remarks loop.

**Existing databases:** run the `CREATE TABLE review_history …` statement from `database/schema.sql`.

## C58 — SASO inbox: one list of everything waiting

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. **Default; confirm with SASO**
which kinds belong in it. No new package, no new table.

- `GET /saso` keeps its counts as a summary and adds an **Inbox** table: type, organization, title, stage, date sent,
  days waiting, link. Default order: waiting longest first.
- Sources (`models/sasoInboxModel.js`): accreditations `submitted` / `under_review`, events and financial reports in
  `saso_review` (stage "To check" or "Endorsed, for the SASO head"), organizations `pending`, presidency nominations
  `pending`. Five SELECTs with the **same columns** joined by `UNION ALL`, then filtered and sorted in an outer SELECT.
  Days waiting is `DATEDIFF(NOW(), sent_at)` on the database clock.
- "Sent" is `submitted_at` for accreditations and `created_at` for organizations and nominations. Events and reports
  have no "sent to SASO" time, so their `updated_at` is used (an endorsement also updates it). A `sent_to_saso_at`
  column would make it exact; left out to keep the change small.
- **Filters** (GET, bookmarkable): `type` must be a key of `KINDS`, `org` must be the id of a listed organization,
  `sort` must be a key of `SORTS` (each maps to a fixed ORDER BY written in the model), `q` is a placeholder value
  of at most 80 characters. An unknown value is **ignored** (the whole inbox shows), so nothing typed in the URL reaches
  the SQL text and an old bookmark never breaks the page.
- The link of each row is built in the route from the kind and the id; every target page checks the SASO role again.
- **Access:** the route was already mounted with `requireRole('saso_moderator', 'saso_admin')`; students, officers and
  the superadmin get 403. At most 200 rows are shown, with a note to use the filters.

## C59 — Co-hosted events

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. **Confirmed by the team
2026-11-30: the invited council answers, and SASO verifies each partner (see C61).** No new package.

- New table `event_partners` (event_id, org_id **or** partner_name, partner_type `co-host` / `partner`, status
  `invited` / `accepted` / `declined`, invited_by, responded_by, responded_at). `UNIQUE (event_id, org_id)` and
  `UNIQUE (event_id, partner_name)` stop duplicates; a CHECK makes sure exactly one of org_id / partner_name is set.
- **Lead organization** = the event's own `org_id`. Nothing about the event's ownership changed: every existing
  `/manage/events` query still has `AND org_id = ?`, so **only the lead edits** and a co-host gets **404** on the lead's
  edit, approve or delete URLs.
- **Inviting** (lead PRO / President, on the event page, while the event is draft or pending): an organization from
  the public list (allow-list; itself refused, 422) or an outside group by name (text only, default E10-a: nobody can
  answer for it, so it is accepted at once). A duplicate is caught from `ER_DUP_ENTRY` → 422. The invited
  organization's President and VP Internal get a notification.
- **Answering** (`/manage/partner-events`, invited organization's VP Internal or President): `respond()` has
  `org_id = ?` and `status = 'invited'` in its WHERE, so another organization's invitation is a 404 and answering twice
  changes nothing.
- **SASO waits:** the lead's "Approve and send to SASO" is refused while any invitation is `invited` (a message
  says how many). The same rule is inside the SQL of `eventModel.approve` (`AND NOT EXISTS (… status = 'invited')`),
  so it holds even if an invitation is added at the same moment.
- **Co-hosts** see the event and its registrants (read only) at `/manage/partner-events/events/:id`;
  `findForCoHost` JOINs `event_partners` with the organization and `status = 'accepted'`, so anyone else gets 404.
  A `partner` is named on the event but does not see the registrants.
- **Public:** `PARTNER_LABEL_SQL` adds the accepted partners to every public event query; cards, the calendar and the
  event page show "CCS-SC x CTDE-SC". An organization's events page and calendar filter include the events it
  accepted to co-host.
- SASO's review, the venue check and registration are unchanged (they use the lead's event row).

**Existing databases:** run the `CREATE TABLE event_partners …` statement from `database/schema.sql`.

## C60 — Activity permit with a permit number

**Date:** 2026-11-30 · **Status:** AI-assisted (Claude Code) on request of the team. **Decided by the team
2026-11-30 (AI-recommended):** keep `AP-YYYY-NNNN`; the permit content is listed in C61. No new package (the PDF is
written by `pdf.js`, C44).

- `events.permit_no` VARCHAR(20) NULL with `UNIQUE KEY uq_events_permit`. Format `AP-YYYY-NNNN`, e.g. `AP-2026-0007`:
  the year of approval and the next number of that year.
- **When:** right after the SASO head's approval succeeds (`/saso/reviews/events/:id/approve`), so numbers follow the
  order of approval. An activity approved **before** this change gets its number the first time someone allowed opens
  its permit.
- **No duplicates:** `assignPermitNo` reads the highest number of the year and writes the next one with
  `WHERE permit_no IS NULL`, so an event never gets a second number. If two approvals pick the same number at the
  same moment, the UNIQUE key refuses the second (`ER_DUP_ENTRY`) and it tries again (up to 3 times).
- **Pages:** `GET /events/:id/permit` (printable; reuses the certificate's paper layout and the print style, so Print
  shows only the permit) and `GET /events/:id/permit.pdf` (`permitPdf` in `pdf.js`; `certificatePdf` now shares
  the same page-drawing function, its output unchanged). Links on the lead's event page, the co-host's page and the
  SASO review page.
- **Access:** login required. Allowed: SASO staff, officers (not plain members) of the lead organization, and officers of
  an organization that **accepted** to co-host (C59). Everyone else, and any event that is not published, completed or
  cancelled (= never approved by SASO), gets **404**. A cancelled activity's permit says it is no longer valid.

**Existing databases:** `ALTER TABLE events ADD COLUMN permit_no VARCHAR(20) NULL AFTER saso_endorsed_by, ADD UNIQUE KEY uq_events_permit (permit_no);`

## C61 — SASO verifies co-hosts and partners; what the permit says

**Date:** 2026-11-30 · **Status:** decided by the team ("the invited council answers, but it should be verified by
SASO"); built with AI assistance (Claude Code). Changes C59 and completes C60. No new package.

- `event_partners` gets `saso_status` ENUM('pending', 'verified', 'rejected') default 'pending', `saso_verified_by`,
  `saso_verified_at` and `saso_remarks`. The invited council's VP Internal or President still accepts or declines (C59);
  then **SASO verifies or rejects each accepted partner**, outside groups included.
- **Where:** the SASO review page of the activity lists every partner with **Verify** and **Reject** (remarks required,
  up to 400 characters). Both SASO roles may do it. `POST /saso/reviews/events/:id/partners/:partnerId/verify|reject`:
  the decision word is allow-listed, the router is already limited to SASO roles (others get **403**), every form has
  the CSRF token, and `sasoDecide()` has the partner id **and** the event id in its WHERE, so another event's partner
  id is a **404**; it only changes an accepted partner still `pending`, of an event still with SASO (once).
  Each decision adds an audit-log row, a review-history row (`verified` / `rejected`, stage `saso`) and a notification
  to the lead's author and to the partner council's President and VP.
- **SASO approval waits:** the SASO head cannot approve while any accepted partner is still `pending`: a message in the
  route, and `AND NOT EXISTS (… saso_status = 'pending')` inside the approve SQL.
- **Only accepted AND verified partners count** (`COUNTS` in `eventPartnerModel.js`): the "LEAD x PARTNER" label on
  public pages and the calendar, the partner council's events page, the co-host registrations page and permit access.
  A rejected partner stays in the history and on the SASO page, but is not shown publicly, not on the permit, and its
  officers get 404 on the registrations and the permit.
- **Permit content (C60):** permit number, activity title, lead organization, the verified co-hosts / partners, date and
  time, venue, SASO's **conditions** (an optional field on the SASO head's approve form, `events.permit_conditions`,
  up to 500 characters), "Valid only for the activity, date and venue stated above.", and who approved it, with their
  SASO role, and when (from the review history, C57). The PDF has the same lines.
- `review_history.action` gets the value `verified`.
- C55 (SASO staff read members-only posts) is **confirmed** by the team, 2026-11-30.

**Existing databases:**
`ALTER TABLE event_partners ADD COLUMN saso_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending' AFTER responded_at, ADD COLUMN saso_verified_by INT UNSIGNED NULL AFTER saso_status, ADD COLUMN saso_verified_at DATETIME NULL AFTER saso_verified_by, ADD COLUMN saso_remarks VARCHAR(500) NULL AFTER saso_verified_at, ADD CONSTRAINT fk_event_partners_verifier FOREIGN KEY (saso_verified_by) REFERENCES users (id) ON DELETE SET NULL;`
`ALTER TABLE events ADD COLUMN permit_conditions VARCHAR(500) NULL AFTER permit_no;`
`ALTER TABLE review_history MODIFY action ENUM('approved','returned','endorsed','rejected','verified') NOT NULL;`

## C62 — The team confirms the SASO rules in place of the SASO interview

**Date:** 2026-11-30

**Context:** The team could not hold the SASO interview (`docs/saso-interview.md`). The rows of
`docs/requirements.md` §4.1–4.2 (FR-OR, FR-SA, FR-AUD-01) were still **Proposed** (C30), although the code was built
on the defaults (C35).

**Decision:** The team answered the key questions itself and confirms every Proposed row as **Confirmed (team, C62)**.
These are the team's assumptions about SASO's process, **not** statements from SASO; if SASO is consulted later
(UAT, R7), its answers replace these.

| Question | Team answer | Code change |
|---|---|---|
| Who gives the final SASO approval? | Moderator reviews, ticks, returns or endorses; only the SASO admin approves | none (C32, C35) |
| How often is accreditation, and may it be approved with documents missing? | Once per school year; approval only when every checklist item is received | none |
| What happens to an inactive organization? | Hidden from public lists and pages; probation still shown | none |
| Who sees a published financial report? | **Logged-in users only** (students, officers, SASO) | `/documents/financial-reports/:id` needs a login; the Documents page sends visitors no figures, only a "Log in to see them" card |
| Who assigns or replaces an organization's President? | SASO admin only | none |
| Can one student be an officer of two organizations? | Yes, with the organization switcher (C34) | none |
| E-mail when SASO returns or approves (FR-SA-10)? | Yes, plus the in-app notification; a failed e-mail never blocks the decision | none |
| Who sees the semester report (FR-SA-09, FR-RPT-01/02)? | **SASO admin and moderators** | `/saso/report` mounted with `sasoStaff`; moderators get the sidebar link |

**Tests:** `tests/access.test.js` (a visitor is sent to `/login` for a financial report and sees no titles on the
Documents page; a student sees both) and `tests/f2b.test.js` (a moderator gets 200 on `/saso/report`; an org
President and the superadmin get 403).

**Assisted-by:** Claude Code (questions and changes; answers chosen by the team).

## C63 — UI polish from a screenshot review

**Date:** 2026-11-30

**Decision:** Keep the header and navigation where they are. Fix the layout problems found by taking screenshots of
the main pages at desktop (1366px) and phone (390px) widths. All changes are plain CSS in one labelled block at the
end of `public/css/style.css`, plus one class (`hero-home`) on the home hero. No package, no JavaScript.

1. Home hero: the buttons sit under the text instead of under the organization count.
2. Feature cards fill the whole row (no empty gap on the right).
3. Forms are 760px wide and their fields wrap instead of squeezing help text into narrow strips.
4. Number cards: SASO's five fit in one row; on phones an odd last dashboard card spans the full width.
5. SASO inbox: the "Show" button is on the same line as the filters.
6. Compliance bars line up (a more specific `.bar-list .bar-row` rule was overriding `.saso-bar-row`).
7. Table rows are tinted under the pointer.

**Assisted-by:** Claude Code (screenshots, CSS); reviewed by the team.

## C64 — Venue scheduling: each CSPC venue has its own days and hours

**Date:** 2026-11-30

**Decision (team):** The campus venues are **CSPC Gymnasium, CSPC Auditorium and CSPC Amphitheater** (they replace
the five sample venues). Each venue has its own **opening hours** and **open days**, set by the **SASO admin**.
An event at a campus venue must fall on an open day and between opening and closing time; otherwise it is refused
with 422 when it is saved. Each venue has a **public schedule page**.

| Venue | Starting hours | Starting days |
|---|---|---|
| CSPC Gymnasium | 7:00 AM – 9:00 PM | Monday to Saturday |
| CSPC Auditorium | 8:00 AM – 5:00 PM | Monday to Friday |
| CSPC Amphitheater | 7:00 AM – 6:00 PM | Monday to Saturday |

The hours are the team's starting values (no SASO interview, C62); the SASO admin changes them on `/saso/venues`.

- **Data:** `venues.open_time`, `venues.close_time` (TIME), `venues.open_days` (SET of `sun`…`sat`),
  `CHECK (open_time < close_time)`. No new table, no new package.
- **Rule (`venueModel.checkHours`):** closed day → "CSPC Auditorium is closed on Saturdays. It is open Monday to
  Friday."; outside the hours → "… can be booked from 8:00 AM to 5:00 PM only." An event without an end time counts
  as 2 hours (same as the double-booking check, C41). Checked on **save** (create and edit), before the
  double-booking check. Not re-checked on submit or approval: new hours apply to events saved from now on, and
  events already booked are not changed.
- **SASO admin:** `/saso/venues` (add a venue with its hours and days) and `/saso/venues/:id/edit` (change them).
  Times are validated, days are an allow-list, at least one day is required; each change is in the audit log
  (`saso.venue.update`).
- **Public:** `/venues` (each venue with its days and hours) and `/venues/:id?month=YYYY-MM` (a month grid: closed
  days marked "Closed"; published or completed events show their title; events waiting for approval show only
  "On hold", never their title). Links from the calendar page, the footer and the event form.
- **Seed:** the demo events at a campus venue use `weekdayFromToday()`, so they never fall on a closed day.
- **Existing databases:**
  `ALTER TABLE venues ADD COLUMN open_time TIME NOT NULL DEFAULT '07:00:00' AFTER name, ADD COLUMN close_time TIME NOT NULL DEFAULT '21:00:00' AFTER open_time, ADD COLUMN open_days SET('sun','mon','tue','wed','thu','fri','sat') NOT NULL DEFAULT 'mon,tue,wed,thu,fri,sat' AFTER close_time, ADD CONSTRAINT chk_venues_hours CHECK (open_time < close_time);`
  then add the three venues and retire the old ones (or run `npm run db:reset` for fresh demo data).
- **Tests:** `tests/venues.test.js` (unit tests of `checkHours`/`daysLabel`, 422 on a closed day and after hours,
  SASO edit 422/404/403, public schedule hides unpublished titles).

**Assisted-by:** Claude Code (design questions, code, tests); answers chosen by the team.

## C65 — Organization-management roadmap; slice 1: accreditation uploads, tracker, deadline reminders

**Date:** 2026-11-30

**Context:** The team asked for a longer list of SASO features (organization management, documents, events,
announcements, finance, reports, ranking, violations). A check against the code found most of it already built;
the gaps are built in six slices, one at a time, each tested and reviewed before the next.

**Team answers (this conversation):**

| Question | Answer |
|---|---|
| Accreditation documents | **Uploaded** as PDF, JPG or PNG (reverses C2 for accreditation only; C13 rules). DOCX not accepted. |
| Who reviews | Unchanged (C32/C62): the moderator checks and returns or endorses; only the SASO admin approves or rejects. |
| "Suspended" status | Public page stays; the organization cannot submit events, announcements or reports, and students cannot join, until SASO lifts it. A reason is required. (slice 2) |
| "Excel" reports | CSV files (open in Excel), no new package. PDF with the existing helper (C44). (slice 6) |
| Auditor | New org position `auditor`: marks a financial report "audited" with remarks before the President sends it to SASO. (slice 5) |
| Violations | SASO staff record warnings / violations / sanctions; the SASO admin can lift them; the org President sees their own and is notified; never public. (slice 3) |
| Ranking | SASO-only page with a published formula (activities, compliance, participation). (slice 6) |
| Order | 1) uploads + tracker + reminders, 2) Suspended + cover photo + history, 3) violations, 4) SASO verifies post-event reports, 5) budget proposals + auditor, 6) statistics, ranking, CSV/PDF exports. |

**Slice 1 (built):**
- **Uploads:** the org President uploads each checklist document (PDF, JPG or PNG, 10 MB) while the application is
  a draft or returned. The type is checked by the browser's type **and** the first bytes; the server picks the
  name; the role check (`requireOrgRole('president')` at the mount) runs before multer. Replacing a file clears
  SASO's tick on that line. Optional "valid until" date; a date already past is refused (422).
- **Private files:** saved in `uploads-private/accreditation/` (git-ignored, **outside** `public/`), served only by
  `GET /manage/accreditation/files/:key` (own organization) and `GET /saso/accreditations/:id/files/:key` (SASO
  staff, never a draft). Everyone else gets 403 / 404 / the login page. The tests use `uploads-private-test/`.
- **Checklist:** three new items (organizational structure, minutes of the last general assembly, previous year's
  annual accomplishment report): nine in all. Sending needs every document uploaded and none expired. "Received"
  now means the moderator **accepted** the uploaded file; a line without a file cannot be ticked. The SASO head
  cannot approve while any document is expired.
- **Tracker** (`/saso/tracker`, SASO staff): every public organization this school year — application status,
  uploaded and accepted counts, and each missing, expired or soon-expiring (30 days) document, worst first.
- **Deadline:** the SASO admin sets one date per school year (inside June 1 – May 31). The President's page shows
  the days left or overdue.
- **Reminders** (`reminders.js`, hourly, in-app + e-mail): Presidents whose application is not sent, 7 days and
  1 day before the deadline; a document expiring within 7 days. `reminder_log` (UNIQUE) sends each one once.
- **Existing databases:** see the ALTER statements in the C65 migration (columns on `accreditation_items`, tables
  `accreditation_deadlines` and `reminder_log`), or run `npm run db:reset`.
- **Tests:** `tests/accreditation-docs.test.js` (fake PDF, wrong type, past date, unknown key, CSRF, wrong role,
  private files, reminders sent once, expired blocks approval, tracker and deadline permissions).

**Assisted-by:** Claude Code (gap analysis, questions, code, tests); answers chosen by the team.

## C66 — Slice 2: Suspended status, cover photo, organization history

**Date:** 2026-11-30 (answers in C65)

- **Suspended** (new value of `organizations.status`, set by the SASO admin with a **required reason**,
  `status_reason`, up to 500 characters). The organization **stays public** (`PUBLIC_STATUSES` now includes it),
  with a "Suspended by SASO" notice and no Join button; a join request is refused.
- **Officers look but do not send:** `refuseWhenSuspended()` (middleware/auth.js) refuses every POST with 403 on
  `/manage/announcements`, `/manage/events`, `/manage/partner-events` and `/manage/financial-reports` while the
  active organization is suspended. Allowed: finishing a past event (`/:id/complete`, `documentation`, `photos`,
  `videos`), so post-activity reports can still be filed. Members, accreditation, documents and the campus
  services are not blocked. Officers see a banner with SASO's reason.
- The org President is notified when the organization is suspended and when the suspension is lifted. Any other
  status clears the reason. Every change is in the audit log (`saso.org.status`).
- **Cover photo:** `organizations.cover_path`, uploaded by the President on the profile page (same rules as the
  logo, C13: role check before multer, JPG/PNG/WebP, first bytes, 5 MB, server-chosen name). Shown at the top of
  the organization page as a decorative image (`alt=""`).
- **History and background:** `org_about.history` (optional, up to 5,000 characters), edited on the About form,
  shown on the About page; blank lines start a new paragraph.
- **Existing databases:**
  `ALTER TABLE organizations MODIFY status ENUM('pending','active','probation','suspended','inactive') NOT NULL DEFAULT 'pending', ADD COLUMN status_reason VARCHAR(500) NULL AFTER status, ADD COLUMN status_changed_at DATETIME NULL AFTER status_reason, ADD COLUMN cover_path VARCHAR(255) NULL AFTER logo_path;`
  `ALTER TABLE org_about ADD COLUMN history TEXT NULL AFTER goals;`
- **Tests:** `tests/org-status.test.js` (reason required, moderator 403, President notified, public page stays,
  join refused, officer POSTs 403 but finishing a past event allowed, other organizations unaffected, lifting;
  cover photo fake 422 / real saved / PRO 403; history saved and shown, too long 422). `tests/unit.test.js`
  and the mutation check follow the new `PUBLIC_STATUSES`.

**Assisted-by:** Claude Code; reviewed by the team.

## C67 — Slice 3: violation monitoring (warnings, violations, sanctions)

**Date:** 2026-11-30 (answers in C65)

- **Table `org_violations`:** organization, type (`warning` / `violation` / `sanction`), title (150), details
  (2,000), date it happened (not in the future), optional "sanction until" (sanctions only, not before the date it
  happened; also a CHECK in the table), status `open` / `lifted`, who recorded it, and who lifted it, when and why.
  **Never deleted, only lifted.**
- **SASO staff** (moderator and head) record them on `/saso/violations` (list with organization / type / status
  filters, allow-listed). **Only the SASO head lifts** one, with required remarks (`requireRole('saso_admin')` on
  the route; the status is in the UPDATE's WHERE, so lifting twice changes nothing). The SASO organization page
  links to that organization's records.
- **The organization's President** reads their own at `/manage/violations` (read-only, `requireOrgRole('president')`,
  query by `req.org.id`), and is notified when one is recorded and when it is lifted. Other officers: 403. Another
  organization's records never appear. **Never public:** no public page shows them.
- Each record and lift is in the audit log (`saso.violation.record`, `saso.violation.lift`).
- `violationModel.countOpenByOrg()` is ready for the ranking (slice 6).
- **Existing databases:** create `org_violations` as in `database/schema.sql`.
- **Tests:** `tests/violations.test.js` (6 invalid forms 422 and nothing saved, President notified, 403 for an org
  President / superadmin / other officer / moderator lifting, login for a visitor, own organization only, bad
  filters ignored, lift once with remarks, 404 for unknown ids).

**Assisted-by:** Claude Code; reviewed by the team.

## C68 — Slice 4: SASO checks post-activity (accomplishment) reports

**Date:** 2026-11-30 (answers in C65; step 6 of the team's event-proposal example)

- **Columns on `events`:** `report_review` (`pending` / `verified` / `returned`; NULL = filed before this existed),
  `report_reviewed_by`, `report_reviewed_at`, `report_saso_remarks`.
- **Flow:** filing the report (marking the event completed) sets it to `pending`. A SASO moderator **or** the head
  returns it with required remarks; the organization fixes the write-up or the attendance on the Documentation page,
  and saving sends it back to `pending`. **Only the SASO head verifies** (`requireRole('saso_admin')`), the same
  separation of duties as C32. A verified report is **locked** (the UPDATE has
  `report_review <> 'verified'` in its WHERE). Every move has its current state in the WHERE clause.
- **SASO pages:** `/saso/activity-reports` (queue: waiting / returned / verified) and one report with the write-up,
  reported attendance, online registrations, code check-ins and photo count; a tile on the SASO home page.
- The event's author and the organization's President are notified of each decision; each decision is in the
  audit log and the review history.
- A suspended organization (C66) can still fix a returned report (the Documentation path is allowed).
- **Seed:** completed demo events count as verified, except "Freshmen Welcome Assembly", which waits for SASO.
- **Existing databases:** the ALTER for the four columns, the index and the foreign key (see `database/schema.sql`);
  reports filed earlier stay NULL ("not checked").
- **Tests:** `tests/activity-reports.test.js` (filing sets pending, 403 for non-SASO and for a moderator verifying,
  404 for a not-completed event, remarks required, return → fix → pending, verify → locked, a verified report
  cannot be returned).
- **UI:** SASO home now has six tiles; the number-card grid minimum is 160px so all six fit one row (C63).

**Assisted-by:** Claude Code; reviewed by the team.

## C69 — Slice 5: budget proposals and the Auditor position

**Date:** 2026-11-30 (answers in C65; workflow details are team defaults, consistent with C32)

**Budget proposals**
- `annual_budgets` becomes a proposal: `status` draft → submitted → approved, or returned (with `saso_remarks`) →
  submitted again; who sent and who decided, and when. Its lines are in the new table **`budget_items`** (item, amount
  > 0). The total (`amount`) is **always the sum of the lines**, recomputed by the model in the same transaction;
  nobody types it.
- The Treasurer or President adds and removes lines while it is a draft or returned; **only the President sends it**
  to SASO (at least one line). A SASO moderator or the head returns it with remarks; **only the SASO head approves**.
  An approved budget is locked and is the **only budget shown publicly** (`findApproved`, Documents page). The
  President is notified of each SASO decision; each decision is in the audit log.
- SASO: `/saso/budgets` (waiting / returned / approved) and `/saso/budgets/:orgId/:year`. A draft is never shown to
  SASO (404); a bad URL is 404.
- Budgets that existed before this change are marked **approved** (they were set before SASO approval existed).
  The demo SSC budget (₱1,000,000) is an approved proposal with four fake lines.

**Auditor**
- New org position `auditor` (`org_members.position`), given by the org President on the Members page like any other.
- The Auditor opens the financial-report pages (mount: `requireOrgRole('treasurer', 'vp_internal', 'president',
  'auditor')`) but cannot create, edit, send, return or change the budget (403). The Auditor **marks a report waiting
  for the President as audited** (once; remarks optional, up to 500); the President is notified.
- **Rule:** if the organization has an **active Auditor this school year**, the President cannot send a report to SASO
  until it is audited — enforced inside the `sendToSaso` UPDATE (`audited_at IS NOT NULL OR NOT EXISTS (active
  auditor)`). Organizations without an Auditor work as before.
- Submitting a report again (after a return) **clears the audit**, because its figures may have changed.

- **Existing databases:** see the C69 ALTERs (position ENUM, three audit columns on `financial_reports`, the
  workflow columns on `annual_budgets` with existing rows set to `approved`, and `budget_items`).
- **Tests:** `tests/budget-auditor.test.js` (19 tests: assigning the Auditor, Auditor read-only 403s, unaudited
  report not sent, President cannot audit, audit once + notification, audit cleared on resubmit, other organization
  404, no Auditor = unchanged; budget lines 422, total follows the lines, only the President sends, draft hidden from
  SASO, locked while with SASO, not public until approved, moderator cannot approve, return → fix → resend, approve
  → public).

**Assisted-by:** Claude Code; reviewed by the team.

## C70 — Slice 6: statistics, organization ranking, CSV and PDF downloads

**Date:** 2026-11-30 (answers in C65: ranking for SASO only; CSV instead of .xlsx; PDF with the existing helper)

- **Statistics** (`/saso/statistics`, SASO staff): one row per public organization for a school year (June 1 –
  May 31; `?year=` allow-listed, otherwise this year): active members (+ waiting requests), officers, activities
  approved / completed, online registrations and code check-ins (participation %), reported attendance,
  accreditation, financial reports sent, overdue post-activity reports, open warnings and violations. Counts only,
  never personal data. Totals on top.
- **Ranking** (`/saso/statistics/ranking`, SASO staff only, never public), out of 100, formula printed on the page:
  - Activities (40): 4 per completed activity, counting up to 10.
  - Compliance (40): accredited 20, at least one financial report sent to SASO 10, no overdue post-activity
    report 10; minus 2 per open warning and 5 per open violation or sanction; between 0 and 40.
  - Participation (20): check-ins ÷ online registrations × 20; no registrations = 0.
  - Equal totals share a rank (1, 2, 2, 4), listed A–Z. The ranking supports SASO's judgement; it decides nothing.
  - `statisticsModel.score()` and `rank()` use no database, so unit tests and the mutation check test them directly.
- **Downloads:** statistics CSV, ranking CSV (the semester report's `csvCell`, which also blocks CSV injection), and
  the ranking as a one-page PDF (`tablePdf` in `pdf.js`, hand-written like the certificates, no package; the file
  wrapper is now shared by every PDF).
- **No schema change.**
- **Tests:** `tests/statistics.test.js` (formula unit tests incl. limits and ties; SASO pages 200; 403 for an
  officer, a student and the superadmin, login for a visitor; bad `?year=`; CSV headers and no personal data; a real
  PDF; an open violation lowers compliance by 5).
- **Mutation check:** 8 new mutations for C64–C70 (closed venue day, expired accreditation document, suspension,
  violations scope, verified report lock, audit rule, budget visibility, violation penalty), 23 in all.

**Assisted-by:** Claude Code; reviewed by the team.

## C71 — College council content from their Constitutions and By-Laws (CCS-CSC, CTHBM-CSC)

**Date:** 2026-11-30. **Sources:** CCS-CSC Constitution and By-Laws (2026); CTHBM-CSC Constitution and By-Laws
(revised 21 August 2026). The other five councils keep their placeholder text until their documents arrive.

**Team answers:**

| Question | Answer |
|---|---|
| Names | Official names and acronyms: **CCS-CSC** (College of Computer Studies - College Student Council) and **CTHBM-CSC** (College of Tourism, Hospitality, and Business Management - College Student Council). Seed, code and tests renamed; earlier decisions in this file keep the old names as history. |
| Titles | College student councils show **Governor** and **Vice-Governor for Internal Affairs** (`app.locals.positionTitle`); same permissions underneath. The SSC and other kinds of organization keep President. |
| Real names | **The team chose to add the real CTHBM-CSC officers** as signed in their constitution (30 directory entries: names and titles only, no login accounts, no photos) and the faculty adviser on the organization profile. CCS-CSC's document lists no names. Like C14 for the SSC officers, this is published information the council released itself; it is now in the repository. |
| Dues | Each council's semester fee is stored (`organizations.semester_dues`: CCS-CSC ₱75.00, CTHBM-CSC ₱50.00) and pre-fills the dues form; it is shown on the dues page. |

- **About pages:** overview (programs covered), mission, vision, goals and objectives, history and background,
  from each constitution; the descriptions on the organization cards come from the same text.
- **Existing databases:** `ALTER TABLE organizations ADD COLUMN semester_dues DECIMAL(10, 2) NULL AFTER cover_path;`
  then rename the two councils and add the content (or `npm run db:reset`).
- **Tests:** `tests/councils.test.js` (names, dues, adviser, About content, 30 directory entries without logins,
  Governor for CCS-CSC, President for the SSC, dues fee pre-filled).

**Assisted-by:** Claude Code (content entered from the team's documents); reviewed by the team.

## C72 — Merging main (deployment, PR #2) into feat/saso-org-management: one session store

**Date:** 2026-12-01

Both branches had added a MySQL session store with a different `sessions` table: this branch's `sessionStore.js`
(C39, `expires` in seconds) and main's `models/sessionModel.js` (PR #2, `expires` in milliseconds, already
reviewed and deployed). **The team kept main's.** `sessionStore.js` is removed; its `destroyUserSessions()`
(log a user out everywhere after a password change or an account lock) is added to `models/sessionModel.js`,
and expired sessions are deleted by main's store on every save, so the hourly cleanup is no longer needed.
`trust proxy` stays set once, in production only. Main's `DB_SSL` / `DB_CA_CERT` settings and this branch's
SMTP settings are both in `.env.example`.

**Existing databases:** `DELETE FROM sessions; ALTER TABLE sessions MODIFY expires BIGINT UNSIGNED NOT NULL;`
(everyone logs in again once).

**Assisted-by:** Claude Code (merge resolution); session store choice made by the team.

## C73 — Google reCAPTCHA "I'm not a robot" on log in, register, forgot password and concerns

**Date:** 2026-12-01. **Outside the course boundary on purpose:** it adds Google's JavaScript to four pages and a
second third-party service. The team chose it after the server-side alternative (honeypot + a question after
failed logins) was offered; the trade-offs below were accepted.

- **No npm package.** `middleware/recaptcha.js` checks the answer with Google's `siteverify` using Node's built-in
  `fetch` (5-second limit). Only the secret key and the answer are sent; the visitor's IP address is not.
- **Keys in `.env`:** `RECAPTCHA_SITE_KEY` (public, printed in the page) and `RECAPTCHA_SECRET_KEY` (server only,
  never logged). Either one empty = the check is **off** (development, tests), like e-mail without SMTP (C37).
- **Content-Security-Policy:** only when the keys are set, `script-src` adds `https://www.google.com/recaptcha/`
  and `https://www.gstatic.com/recaptcha/`, and `frame-src` adds `https://www.google.com/recaptcha/` and
  `https://recaptcha.google.com/recaptcha/` (Google's documented addresses). Otherwise "this site only", as before.
- **Order:** after CSRF and the login rate limit, before the password or form is checked. A missing or rejected
  answer is 422 with a message; the form keeps the typed values (never the password).
- **If Google cannot be reached:** the form is allowed and a warning is logged (W13: an outside service must never
  break the main action). The login rate limit (W12) still protects log-in and password reset.
- **Privacy notice:** says the check is Google reCAPTCHA and that Google receives browser information under its own
  policy; the system sends Google no name and no form content (RA 10173).
- **Tests:** `tests/recaptcha.test.js` (checkbox and CSP only with keys, secret never in the page, missing answer
  422 without calling Google, Google "no" 422, "yes" logs in, Google down still works, register / forgot refuse,
  a too-long token refused). Google is replaced by a fake `fetch`, so tests never go online. One new mutation.
- **Deployment:** create the keys at https://www.google.com/recaptcha/admin (v2 checkbox), add the site's domain,
  and put both keys in the host's environment settings.

**Assisted-by:** Claude Code; the choice of reCAPTCHA was made by the team.

## C74 — The SASO head approves directly; students ask for an officer position, their own President decides

**Date:** 2026-12-01. Asked for by the team.

**1. SASO head approval without a moderator** (activity proposals and financial reports; they share one route)

| Before (C35) | Now |
|---|---|
| The SASO head could approve only a record a moderator had **endorsed** (`saso_endorsed_by IS NOT NULL` in the SQL). | The SASO head approves any record **waiting for SASO** (`status = 'saso_review'`), endorsed or not. |

- The moderator's endorsement stays as an **optional** "checked by staff" mark; the head sees it on the review page.
- Separation of duties still holds the way C32 needs it: **only the SASO head approves**; a moderator still gets
  403 on approve, and the head still cannot "endorse" (403).
- The SASO dashboard tile for the head now counts **everything waiting**, not only endorsed records.
- **Unchanged:** accreditation (the moderator takes it for review and ticks the documents; the head approves when
  every document is in). The closed-school-year and co-host guards on approve are unchanged.
- **Tests:** `workflows.test.js` — the head approves an unendorsed event (published, public); a draft cannot be
  approved. Mutation: removing `status = 'saso_review'` from the approve query must fail a test.

**2. Asking for an officer position** (replaces Round 1's `users.requested_role`, which Round 2 dropped)

- **Where:** (a) the registration form has an optional *Join an organization* box: organization + *Join as*
  (Member, or an officer position); (b) every organization page has *Join as* + *Ask to join*.
- **Data:** `org_members.requested_position` (ENUM of officer positions, **never 'president'**; NULL = member).
  The row stays `position = 'member'`, `status = 'pending'` until decided, so the student has **no officer access**
  while waiting (pending default in CLAUDE.md §3).
- **Who decides:** only **that organization's President** (shown as **Governor** for college councils, C71), on
  *Members*. The asked-for position is preselected in *Approve as*; the President may choose another one.
- **Checks:** the position is checked against an allow-list for that organization (`requestablePositions`:
  no 'president'; Property Custodian only in the SSC) on join, registration and approval; the approve query also
  refuses 'president' in its WHERE. Another organization's member id → 404 (`org_id = ?` in the SQL).
  A suspended or hidden organization cannot be chosen at registration.
- **Existing databases:** `ALTER TABLE org_members ADD COLUMN requested_position ENUM('vp_internal','pro','treasurer','secretary','property_custodian','auditor') NULL AFTER position;`
- **Tests:** `tests/officer-request.test.js` (8). Mutation: the approve query without `? <> 'president'`.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C75 — Student school details, Settings, and college-only organizations

**Date:** 2026-12-01. Asked for by the team (answers: program from a list; councils **and** academic / non-academic
organizations of a college are restricted).

- **Data (RA 10173, every column traces to a screen):** `users.college`, `program`, `year_level` (1–5, CHECK),
  `section` (≤10 letters/numbers/hyphens). NULL for office accounts. Asked at registration (required), shown on
  *My profile*, edited in **Settings** (`/settings`), included in *Download my data*, named in the privacy notice.
- **Lists:** `models/collegeModel.js` holds the six colleges and their programs (allow-lists; the program must
  belong to the chosen college). CCS and CTHBM programs come from their Constitutions (C71); the team
  confirmed the CEA, CAS and CHS lists, and CTDE offers BTVTEd and BPEd.
- **Rule:** `organizations.college` (NULL = open). An organization with a college takes only that college's
  students, checked on *Ask to join*, on the registration join box, and in the President's bulk add (others are
  listed as "Not added, from another college"). The organization page explains why instead of showing the button.
  The SSC (id 1) can never be tied to a college; BUHI-SC (a campus council) is open until SASO sets it.
- **Who sets it:** the SASO head, on the registration form and on the organization's SASO page ("Who may join").
  Current members stay; the rule applies to new requests.
- **No going around it:** a student cannot change their department while they belong to (or wait for) an
  organization of another college this school year.
- **Settings:** a student edits their name and school details (own row only, `WHERE id = ? AND role = 'student'`);
  the student number and e-mail are not editable. Office accounts get 403 on save.
- **Existing databases:**
  `ALTER TABLE users ADD COLUMN college VARCHAR(10) NULL AFTER privacy_consent_at, ADD COLUMN program VARCHAR(12) NULL AFTER college, ADD COLUMN year_level TINYINT UNSIGNED NULL AFTER program, ADD COLUMN section VARCHAR(10) NULL AFTER year_level, ADD CONSTRAINT chk_users_year_level CHECK (year_level IS NULL OR year_level BETWEEN 1 AND 5);`
  `ALTER TABLE organizations ADD COLUMN college VARCHAR(10) NULL AFTER semester_dues;`
  then set each council's college (see `database/seed.js`). Existing students fill in their details in Settings.
- **Tests:** `tests/college.test.js` (12); `bulk-members.test.js` updated. Mutation: the college check removed.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C76 — Files: accreditation by every officer, attachments on memos / documents / news, news about a past event

**Date:** 2026-12-01. Asked for by the team ("every officer uploads accreditation documents"; "a file on everything
that sends memos or papers"; "news and announcements with a file, also for a past event").

**1. Accreditation documents**
- `/manage/accreditation` is now mounted with `requireOrgRole(every officer position)`: every officer can open it and
  upload, replace or view the six documents (PDF, JPG, PNG; C65 rules unchanged).
- **Only the President (Governor)** starts and sends the application to SASO (`presidentOnly` on `/start` and
  `/submit`, 403 otherwise). A plain member gets 403 on everything. The sidebar shows *Accreditation* to every officer.

**2. One attached file on SASO memos, documents and news posts**
- Columns `attachment_file` (server-chosen name), `attachment_type` ENUM('pdf','jpg','png'), `attachment_label`
  (the original name, cleaned of anything but letters, numbers, spaces and `._()-`, shown as the link text) on
  `memos`, `documents` and `announcements`.
- One shared helper, `middleware/attachment.js`, on top of `documentUpload` (C13): the role check at the mount (and
  `writersOnly`) runs **before** multer; 10 MB; browser type **and** first bytes must agree; a refused form deletes the
  file it received. Files are in `uploads-private/attachments`, never in `public/`.
- **Who can open a file** (the same query as the record's page, so the same 404 rules):
  memo — SASO staff, and the President of an organization it was sent to (`org_id = ?`); document — its organization's
  writers on the manage page, everyone once **published**; news — its officers on the manage page, and the public
  under the News page rules (published, live, members-only posts only for members, C55).
- Editing: a new file replaces the old one; *Remove the attached file* clears it; deleting a draft or a post deletes
  its file.
- Resolutions already had a pubmat and a signed PDF (C17); financial reports keep their receipts (unchanged).

**3. News about a past event (recap)**
- `announcements.event_id` (FK to `events`, ON DELETE SET NULL). The form offers **this organization's** events that
  already happened (published or completed, date today or earlier); any other id is refused (422).
- The event page lists "News from this event"; the post shows "About the event: …" with a link.
- **Existing databases:**
  `ALTER TABLE memos ADD COLUMN attachment_file VARCHAR(64) NULL AFTER body, ADD COLUMN attachment_type ENUM('pdf','jpg','png') NULL AFTER attachment_file, ADD COLUMN attachment_label VARCHAR(150) NULL AFTER attachment_type;`
  — the same for `documents`; and for `announcements` (after `news_date`) plus
  `ADD COLUMN event_id INT UNSIGNED NULL AFTER attachment_label, ADD INDEX idx_announcements_event (event_id), ADD CONSTRAINT fk_announcements_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL;`
  In `schema.sql` the announcements tables are now dropped before `events`.
- **Tests:** `tests/attachments.test.js` (9), `accreditation-docs.test.js` updated. Mutation: the first-bytes check removed.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C77 — Take a sent accreditation back to add files

**Date:** 2026-12-02. Asked for by the team: a sent application (status *Received*) showed no way to add files.

- Documents stay **locked** while the application is with SASO (unchanged): uploads only in *draft* or *returned*.
  The page now says so above the list.
- New: the President (Governor) can **Take it back to add files** while it is still `submitted` (SASO has not started
  reviewing). It becomes a `draft`; the officers upload; the President sends it again. Once a moderator has taken it
  for review (`under_review`) it cannot be taken back; SASO returns it if something must change.
- The status rule is in the SQL (`WHERE ... AND status = 'submitted'`); other officers get 403; audited as
  `org.accreditation.withdraw`.
- **Tests:** `tests/accreditation-withdraw.test.js` (4).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C78 — The SASO head can cancel an accreditation

**Date:** 2026-12-02. Asked for by the team: "even if accredited, SASO can undo it, like cancel accreditation".

- On an **approved** application the SASO head (only; the moderator gets 403) has **Cancel the accreditation**,
  behind a confirm box, with a **required reason** (up to 500 characters).
- Effect, in one transaction: the application goes back to the organization as `returned`, with the remarks
  "Accreditation cancelled: <reason>" (they can fix it and send it again); the organization becomes `pending`
  (not accredited, hidden from the public directory) until SASO approves again. The SSC never becomes pending (C29).
- Only `approved` → refused otherwise (in the SQL); a closed school year is read-only (FR-ARC-01).
- Audited as `saso.accreditation.cancel`; kept in the review history; the organization is notified.
- **Tests:** `tests/accreditation-cancel.test.js` (6). Mutation: the `status = 'approved'` guard removed.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C79 — Connected data: every organization on the accreditation page, Governor assignment, student locks

**Date:** 2026-12-02. Asked for by the team ("only 3 organizations in accreditation", "who adds a Governor",
"the superadmin cannot lock students", "the inbox filter is not good UI").

- **Accreditation page:** besides the applications SASO received, a *Not sent yet* table lists every other
  organization (no application, or a draft) with its President / Governor, or **None yet** and an *Assign* link
  for the SASO head.
- **Who adds a Governor:** the SASO head, on the organization's SASO page (unchanged rule, C32: the moderator
  reviews, the head decides; the superadmin never touches organization records). The card now shows who holds it
  and uses the organization's own title (Governor for college councils). New: the student must be of the
  organization's college (C75). Fixed: a wrong student number crashed the page (the college list was missing).
- **Superadmin:** the Accounts page lists the newest 100 student accounts with their Lock buttons; search finds
  anyone else. (Locking itself already worked, but only after a search.)
- **SASO inbox:** the four filters on one row with *Show* beside them; the search hint became a placeholder
  (still read by screen readers).
- **Tests:** `tests/saso-connected.test.js` (6).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C80 — New school year: the year-end hand-over on one page

**Date:** 2026-12-02. Asked for by the team: "when the school year ends, how can SASO archive everything, assign the
new set of officers and transition everything?"

- **Page:** *New school year* (`/saso/new-year`), in the SASO sidebar. Both SASO roles see it; every change is the
  SASO head's (403 for the moderator), as on the other SASO pages (C32).
- **Step 1 — Close the year that ended:** the existing archive close (FR-ARC-01), with a confirm box; it comes back
  to this page. That year's financial reports and accreditations become read-only; nothing is deleted.
- **Step 2 — Officers:** one row per organization (not inactive) for **this** or **next** school year (allow-list;
  any other year is 422): its President / Governor or "No Governor yet", and a student-number box to assign or
  replace one. Naming **next** year's Governor is allowed before the year starts (elections are in April–May):
  they get officer pages only on June 1, because `loadUser` reads the current school year's roster. The college rule
  (C75) applies; the student is notified.
- **Step 3 — Each organization:** members and accreditation status per organization for that year. When the year
  starts, its President carries over last year's members (FR-TRM-01) and sends the accreditation (C65).
- **Unchanged:** a school year starts on June 1 (`schoolYearOf`); last year's rosters and records stay.
- **Tests:** `tests/new-year.test.js` (5). Mutation: the year allow-list removed.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C81 — The SASO head starts the school year; SASO staff enter elected officers; past years stay in the archive

**Date:** 2026-12-02. Asked for by the team: "the SASO head can change the school year while the SASO staff put the
names of newly elected officers per organization; the records of the previous year stay available in the archive".

- **School year:** new table `school_year_setting` (one row, id = 1). The SASO head clicks *Start <next year>* on
  *New school year*; only the year right after the current one is accepted (no skipping, no going back by a typed
  value). With no row the year still changes by itself on June 1. `schoolYearOf()` (orgMemberModel) returns the
  started year; `models/schoolYearModel.js` reloads it on every request (`refreshMiddleware`, before `loadUser`) and
  before the reminders run, so every page agrees at once. Audited as `saso.year.start`.
- **Elected officers:** **SASO staff and the SASO head** (changed from C80, where only the head could) enter an
  organization's officers for this or the next school year on one form: President / Governor and every officer
  position it has (Property Custodian only in the SSC). Empty box = no change. Checks: a real active student, of the
  organization's college (C75), not named twice; one transaction (`setOfficers`); whoever held a position that
  year becomes a member; each student is notified. Officers named for next year get their pages only when the
  SASO head starts that year. Assigning a President on the organization's own SASO page stays the head's.
- **Archive:** every school year that has ended opens in the archive, closed or not ("Ended, not closed yet");
  the year page now also lists **each organization's officers that year**. Closing still makes reports and
  accreditations read-only; nothing is ever deleted. A future or current year is 404.
- **Existing databases:**
  `CREATE TABLE school_year_setting (id TINYINT UNSIGNED NOT NULL PRIMARY KEY, school_year CHAR(9) NOT NULL, started_by INT UNSIGNED NULL, started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT chk_school_year_setting_one CHECK (id = 1), CONSTRAINT chk_school_year_setting_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$'), CONSTRAINT fk_school_year_setting_user FOREIGN KEY (started_by) REFERENCES users (id) ON DELETE SET NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`
- **Tests:** `tests/new-year.test.js` (9), `f3.test.js` updated. Mutation: the "next year only" check removed.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C82 — DAGITAB intro animation

**Date:** 2026-12-02. Asked for by the team: rain and a thunderstorm, one big lightning strike, the DAGITAB logo
appearing in 3D, then the name.

- **CSS only, no JavaScript** (CLAUDE.md 8a): `views/partials/intro.ejs` (included at the top of `<body>` in
  `head.ejs`) and the C82 block in `style.css`. Rain is two masked line patterns moving down; two small flickers and
  one big strike light the clouds; the bolt is an SVG line drawn with `stroke-dashoffset`; the logo turns in with
  `rotateY` and `perspective`; the letters of DAGITAB rise one by one; the whole intro fades out by itself after
  about 4.9 seconds.
- **Once per visit:** `app.js` sets `showIntro` on the first HTML page of a session and marks the session, so it
  never replays while browsing (file downloads do not use it up).
- **Accessibility:** `aria-hidden="true"` (decoration only), `pointer-events: none` (the page under it can be used at
  once, and the skip link still works), switched off for `prefers-reduced-motion` and in print, and at most 3
  flashes in any one second (WCAG 2.3.1 three-flashes rule).
- **Tests:** `tests/intro.test.js` (2).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C83 — Motion across the system

**Date:** 2026-12-02. Asked for by the team: "animation in all parts of the system so it is not boring", professional but
with a wow factor (not only the thunder intro, C82).

- **CSS only** (CLAUDE.md 8a), one block at the end of `style.css`: pages rise in section by section; cards, tables
  and section titles reveal as they scroll into view (scroll timelines, shown at once in browsers without them);
  table rows arrive one after another and get a gold edge on hover; section underlines draw themselves; status
  pills pop in; success and error banners slide down and a form with errors shakes once; the main button gets a
  light sweep; clickable cards lift with a gold glow and their pictures zoom a little; big numbers arrive with a
  glow; the home banner has slow drifting light; the logo tilts and glows; the unread badge sends a soft ring;
  sidebar links slide; confirm boxes drop open; fields get a gold halo; the theme button turns its icon.
- **Accessibility:** the existing reduced-motion block switches every animation and transition off; no element is
  hidden by a static style (only inside keyframes), so without motion everything is simply shown. Nothing flashes.
- No new package, no JavaScript, no change to any page or test.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C84 — UI/UX patterns: toasts, pop-ups, steps with progress, type-ahead, empty states, skeletons, field sizes

**Date:** 2026-12-02. Asked for by the team. All **without JavaScript** (CLAUDE.md 8a); where a pattern normally needs
JavaScript, the closest HTML/CSS version is used and the difference is written here.

- **Toasts:** the one-time message after a form is a toast in the top-right corner (bottom on phones), with an icon and
  a close ×. Success: fades away by itself after 6 s with a gold timer bar (`role="status"`). Error: stays until closed
  (`role="alert"`). The × is a label for a hidden but focusable checkbox, so it works with the keyboard too.
- **Pop-ups:** every confirm box (`details.confirm`: lock, remove, close a year, cancel accreditation, ...) opens in the
  middle of the screen over a dark, blurred backdrop; a click outside (the backdrop is part of the button) or Enter on
  the button closes it. Not possible without JavaScript: Esc to close and keeping keyboard focus inside the box.
  Page animations are switched off on any element holding an open pop-up, because a transform on an ancestor would
  trap the fixed pop-up inside it.
- **Steps and progress:** registration is 4 steps (Account, School, Organization, Finish) with a progress bar and a
  tick per step when its required fields are valid (`:invalid`). Next / Back are links to `#reg-step-N` (`:target`),
  so Tab, Enter and the browser Back button work. Still one form and one POST; after a 422 every step is shown
  together so no error hides. Browsers without `:has()` show all steps.
- **Type or scroll:** search boxes suggest while typing with `<datalist>` (organizations, the SASO inbox, the
  superadmin accounts list), and the result lists still scroll. No list of students is ever sent as suggestions to
  anyone who could not already see it.
- **Empty states:** one design everywhere (dashed card, icon, muted line), applied by CSS to all 57 empty states.
- **Skeletons:** JPG / WebP photos shimmer until they load. The pages themselves come complete from the server, so
  there is no data-loading moment for a page skeleton.
- **Field sizes:** dates, times, money, student numbers and sections get short boxes; registration fields have the
  right `autocomplete`, `inputmode`, `spellcheck` and examples.
- **Fix:** the intro no longer replays right after logging in or out (the session is renewed, so the mark is carried over).
- **Tests:** `tests/ux-patterns.test.js` (6).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C85 — One small JavaScript file (progressive enhancement)

**Date:** 2026-12-02. **Approved by the team** ("add the javascript") after C84 listed what CSS alone cannot do.
This is an exception to "no JavaScript for effects" (CLAUDE.md 8a, updated).

- **One file, plain JavaScript, no framework or library:** `public/js/app.js`, loaded with `defer` from `foot.ejs`.
  The CSP stays `script-src 'self'` (no inline script). **Every page works without it** (tested: all tests run without a
  browser, so without the script).
- **Pop-ups:** Esc closes an open `details.confirm`; focus moves to its first button, Tab stays inside the box, and
  focus returns to the button that opened it; only one pop-up is open at a time; `role="dialog"` and
  `aria-modal="true"` are added.
- **Live search:** an input with `data-live-filter="<selector>"` hides the items that do not match while typing (all
  typed words must appear; `data-search` adds words a card does not print, such as an acronym shown only as a logo).
  A hidden `role="status"` line says "3 of 8 shown". Used on the organization directory (with a "no match" card),
  the superadmin accounts list and the New school year table (its Find box is shown only when the script runs).
  The Search button still asks the server, as before.
- **Skeleton screen:** when a link inside the site or a form is used, the page shows a gold loading bar and grey
  placeholders until the next page arrives (only after 0.18 s, so quick pages never flicker); the Back button
  (`pageshow`) clears it. File downloads and links opened in a new tab are left alone.
- **Privacy and security:** the script sends nothing anywhere and stores nothing; it only reads and changes the page.
- **Tested in a real browser** (headless Chrome): live search counts, pop-up focus / Tab / Esc, skeleton, no errors.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C86 — Activity types, required documents, exam weeks, filing deadline (Student Handbook ch. 6)

**Date:** 2026-12-02. From the CSPC Student Handbook 2024 (chapter 6, Appendices IV, V, VIII); team answers: deadline
is a **warning only**.

- `events.activity_type`: on-campus, off-campus, overnight, community service/outreach/immersion, field trip /
  educational tour (allow-list). `events.sent_to_saso_at` records the filing date.
- **Required documents** (`event_documents`, `models/eventDocumentModel.js`): every kind needs Permission to Conduct,
  proposal, budget/source of funds, participants, program, house rules, Responsibility Acceptance Slip; off-campus,
  overnight, outreach and tours add the CMO 63 form; overnight, outreach and tours the syllabus; tours the medical
  clearance. Any officer of the activity page uploads (PDF/JPG/PNG, C13 checks, private folder). **The SASO head
  approves only when every document is in** (Appendix VIII: "with complete attachments").
- **Filing deadline** (ch. 6, 3e: 5 days on-campus, 10 off-campus/overnight, 15 outreach/tours): shown as a warning to
  the organization and as "Late filing" to SASO; never blocks (team choice; ch. 7 says 10/15 working days).
- **Exam periods** (`exam_periods`, `/saso/exams`, SASO staff): no activity may be dated during exams or in the 7 days
  before them (ch. 6, 3b) — the event form refuses it (422).
- **Existing databases:** see the C86 `ALTER TABLE events` and the two `CREATE TABLE` lines in `schema.sql`.
  Activities already waiting for SASO need their documents uploaded before the SASO head can approve them.
- **Tests:** `tests/activity-rules.test.js` (9); approval tests use `completeEventDocuments`.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C87 — Parents' permits (Student Handbook ch. 6, 3f; Appendix IV)

**Date:** 2026-12-02. Team answer: **the student uploads the signed permit** (per activity or semestral).

- Off-campus, overnight, outreach/immersion and field-trip activities (`needsParentPermit`, C86) need the parent's or
  guardian's signed permit. `parent_permits` (`models/parentPermitModel.js`): `event_id` set = this activity only;
  `event_id` NULL = **semestral**, covering every activity of the term (Aug–Dec first semester, Jan–May second,
  Jun–Jul midyear, `termOf`). A new upload replaces the old one of the same kind.
- Student: the event page shows a "Parent's permit" box; POST `/events/:id/parent-permit` (requireLogin **before** multer,
  C13 type + first-bytes check, private `uploads-private/permits`); GET the same URL opens their own permit. (The
  name avoids `/events/:id/permit`, the C60 activity permit.)
- **Registration and the waitlist are refused without a covering permit** (flash + 303 to the permit box); on-campus
  activities need none (upload is 404).
- Officers: a "Parent's permit" column on the registrants list; `/manage/events/:id/parent-permits/:permitId` is
  org-scoped (`findById` with `req.org.id`) and only serves a permit whose owner registered for that activity → else 404.
- SASO: "Parents' permits (x of y registrants)" on the review page of a published/completed activity, with
  `/saso/reviews/events/:id/parent-permits/:permitId` (SASO staff only).
- **Existing databases:** run the `CREATE TABLE parent_permits` block of `schema.sql`.
- **Tests:** `tests/parent-permits.test.js` (8).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C88a — Only accredited organizations send activity proposals to SASO

**Date:** 2026-12-02. Team answer: option **A** (block sending; drafts still allowed).

- `accreditationModel.isAccredited(orgId, schoolYear)`: true when the accreditation for the **active school year** is
  `approved`. The **SSC is exempt** (student government, not an accredited club; same as C78).
- Officers may still draft and submit inside the organization, but "Approve and send to SASO" is refused (flash + 303)
  until the organization is accredited; the event page explains why beforehand.
- The **SASO head** check is repeated on approval, because SASO may cancel an accreditation (C78) while a proposal waits;
  SASO then returns the proposal with remarks.
- **Tests:** `tests/accredited-only.test.js` (3).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C87b — Each student's medical certificate (with the parent's permit)

**Date:** 2026-12-02. Team answers: **each student uploads** their own; required for **every off-campus kind**
(off-campus, overnight, outreach/immersion, field trip — the same kinds as the parent's permit).

- Replaces C87's table: `participant_documents` (`doc_kind` ENUM(`parent_permit`, `medical_certificate`)) in
  `models/participantDocumentModel.js`; `parent_permits` is gone. Same rules for both: per activity or semestral; a new
  upload replaces the old one of the same kind and scope.
- The organization's single "Medical clearance of the students" is **removed** from the SASO checklist (C86).
- Student: "Before you register" box; POST/GET `/events/:id/documents/:kind` (`parent-permit`, `medical-certificate`,
  allow-listed → anything else 404). **Registration and the waitlist need both.**
- Officers: two columns on the registrants list, files at `/manage/events/:id/participant-documents/:docId` (org-scoped,
  registrant only → else 404). SASO: "Participants' documents (x of y complete)" with links to
  `/saso/reviews/events/:id/participant-documents/:docId`.
- **Existing databases:** `DROP TABLE IF EXISTS parent_permits;` then run the `CREATE TABLE participant_documents` block.
- **Tests:** `tests/participant-documents.test.js` (8, replaces `parent-permits.test.js`).

## C88b — Sidebar grouped and folding

- Each account's tools are grouped by task (Activities, Organization, SASO requirements, Records; SASO: Reviews,
  Organizations, Reports, School year). Each group is a `<details>` section (no JavaScript): the group holding the current
  page opens; on a home page the first group opens; menus with two groups or fewer stay open. SASO accounts get an
  "Office home" link at the top. Links are unchanged, so every route keeps its server-side role check.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C89a — Safety reports after off-campus activities

**Date:** 2026-12-02. Student Handbook ch. 6: the organization and its adviser answer for the students' safety.

- After an off-campus, overnight, outreach or field-trip activity (published or completed, date reached), the
  **organization President** files one report (`event_safety_reports`, UNIQUE `event_id`, **final once filed**):
  "No incident", or an incident with **what happened** and **what was done** (both required, 422 otherwise).
- An incident notifies **every SASO staff member** (in-app + e-mail, never breaks the action); the filing is audited.
- SASO: `/saso/safety-reports` (Filed, incidents first / Still missing), read-only, sidebar "Reviews"; the report also
  shows on the SASO review page. Another organization's officer → 404; PRO/VP → 403 (President only).

## C89b — The adviser's signed endorsement

- Advisers do not log in (Won't list), so their approval is recorded as a **required document** of every activity
  proposal: "Adviser's signed endorsement" (C86 checklist, now 8 for on-campus). SASO cannot approve without it.
- **Existing activities** waiting for SASO need this page uploaded before the SASO head can approve them.

## C89c — Activity deadline reminders

- `reminders.js` (hourly, never throws) now also sends, once each (`reminder_log`), in-app + e-mail:
  1. **Proposal filing**: a draft/pending activity within 3 days of the handbook's filing deadline (5/10/15 days) →
     its author and the President;
  2. **Post-activity report**: still "published" the day after the activity, and again on day 5 → author and President;
  3. **Safety report** (C89a) due → the President;
  4. **Exam blackout** starting within 7 days → every active organization President.
- Queries in `models/reminderModel.js`. (Accreditation deadline and expiring-document reminders already existed, C65.)
- **Existing databases:** run the `CREATE TABLE event_safety_reports` block of `schema.sql`.
- **Tests:** `tests/safety-adviser-reminders.test.js` (6).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C90 — DAGI, the FAQ and tutorial assistant (free, no AI service)

**Date:** 2026-12-02. The team first chose a real AI model (Claude API), then **decided on a free version**: no
outside service, no API key, no cost, and nothing leaves the CSPC server. The package installed for the AI version
(`@anthropic-ai/sdk`) was uninstalled again.

- **What:** DAGI answers frequently asked questions and shows step-by-step tutorials, to lessen SASO staff work.
  It matches the words of the question against the FAQ and tutorials **SASO staff write** (`dagi_faqs`), so every
  answer is one staff approved. When nothing matches well, it says so and offers **"Ask SASO staff"**.
- **Handoff:** needs login (like concerns, C8); stored in `dagi_questions`; SASO staff are notified, reply at
  `/saso/dagi`, and the student is notified. A reply can be saved as a new FAQ entry in the same step.
- **Where:** a floating button (with the night/light mode button) on every page, and the full page `/dagi`.
  A normal POST form + Post/Redirect/Get; works without JavaScript. The last few questions stay in the session only.
- **Who:** anyone can ask DAGI; SASO staff (moderators and the head) manage the FAQ and answer questions.
- **Hello (C90a):** on the first page of a visit (the same moment as the C82 intro) DAGI greets the person in a
  speech bubble beside its button, shown after the intro ends; the x closes it (hidden checkbox, no JavaScript).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C91 — Logged in, the site opens on My dashboard; "My tools" easy to find on phones

- **Dashboard first:** a logged-in user who opens `/` is sent to `/dashboard` (SASO and the administrator go on to
  their office home from there). The public front page stays for visitors, so "Home" is shown in the menu to
  visitors only. Login itself already returned to `/dashboard` (or the page that asked for login).
- **My tools on phones and tablets (under 1024px):** the officer and SASO menu was a plain "My tools" line that
  people missed. It is now a clear button (icon, page count, arrow), pinned under the header while scrolling;
  the open menu scrolls inside the box. Still a `<details>`, no JavaScript. Hiding links stays cosmetic: every
  router checks the role.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C92 — Two-step sign-in by e-mail code, and more account security (W11, W12, W13)

Chosen by the team: option A (an e-mail code), **for every account**, plus items 1–7 below. No new package:
codes come from Node's built-in `crypto`, e-mail from the existing `nodemailer` (C37).

- **Two-step sign-in (everyone):** after the right password, a 6-digit code is e-mailed. It works for
  10 minutes and only once; only an HMAC of it is kept, in the pre-login session (never the code itself).
  5 wrong codes end the try; each wrong code also counts toward the login limit (5 per account / 15 minutes),
  so guessing cannot go on forever. "Send a new code" at most 3 times, one minute apart. The session id is
  renewed after the password and again after the code (session fixation).
- **When e-mail fails (W13: a third-party failure must not lock people out for good):** the page says the code
  could not be sent; the superadmin can **allow one sign-in without a code** for an account (30 minutes,
  recorded in the audit log). For the superadmin's own account: `node database/allow-login.js <e-mail>` on the
  server. On a computer without SMTP (demo, tests) the code is printed in the server log, never in production.
- **1. Confirm the e-mail:** the first code a person enters proves they own the mailbox; `users.email_verified_at`
  is set then. Registering goes straight to the code page. (C10's "format only" check is now a real check.)
- **2. New sign-in alert:** a browser gets a random id in a cookie (`ssc.device`); only its SHA-256 hash and a
  short label such as "Chrome on Windows" are stored (`user_devices`). A sign-in from a browser not seen before
  sends an in-app notification and an e-mail, except on the very first sign-in.
- **3. Enter your password again for sensitive actions:** the superadmin pages, starting a new school year and
  closing a school year, and "Log out of all other devices" ask for the password again when it was last entered
  more than 15 minutes ago (a sign-in counts).
- **4. Log out of all other devices:** a button on My profile, with the list of browsers that signed in.
- **5. Password rules:** 8 to 72 characters, not a common password (a built-in list; "Password123!" counts as
  "password"), not the student number or the e-mail name, not one repeated character. Used on register, reset,
  change password and new office accounts.
- **6. More rate limits:** registering (30 per hour per address, generous because a campus shares one address),
  concerns (5 per 10 minutes per person), DAGI questions (20 per 5 minutes) and questions to SASO (5 per hour).
  Kept in memory like the login limit; a restart clears them.
- **7. Failed sign-ins for the superadmin:** failed passwords, wrong codes and blocked tries were already in the
  audit log; the superadmin's Accounts page now shows a 24-hour summary and the audit log has a
  "Sign-in and security" filter.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C92a — Two-step sign-in per account (for the demo)

The team cannot open the demo accounts' mailboxes, so the e-mailed code (C92) is a setting per account:
`users.two_factor` (1 = password + code, 0 = password only).

- **On by default:** every account created from now on (registration and new office accounts) needs the code.
- **Seed:** only the two accounts with team members' real school e-mails have it on: the SASO head
  (`caacbang@my.cspc.edu.ph`) and the SSC President (`jodelatorre@my.cspc.edu.ph`). The other demo accounts sign in
  with the password only, so they can be demonstrated.
- **Turn on, never off:** a person with it off can turn it on from My profile (password again, C92 item 3). There
  is no "turn off" button, so a stolen session cannot remove it. The superadmin's Accounts page shows who has it.
- Everything else in C92 (alerts, rate limits, password rules, password again) applies to every account.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93 — Officer elections; registering sends the request to the college council

**Date:** 2026-12-03. Asked for by the team: "when students sign up and choose their department they request to be
part of the organization of the same department (or the current officers add them directly). The election happens
3 weeks before the end of the school year; the current term ends after graduation. SASO only proclaims the winners,
who are added after the current term ends. Make it simple and easy to navigate."

- **Registration:** the organization drop-down is gone. Step 3 shows which council each department goes to
  (CCS → CCS-CSC …), and the request goes to the council of the department chosen in step 2 (the server finds it;
  no organization id is read from the form). "Join as" (member, or asking for an officer position, C74) stays.
  The request is **pending**: the council's Governor approves it, or the officers add the student directly
  (existing bulk add, which also approves a waiting request). Other organizations are joined from Organizations.
- **Who runs it:** the organization's President (Governor) on one page, `/manage/elections`, with six steps shown
  at the top: voting dates → candidates → open the ballot → members vote → SASO proclaims → take office.
  The election is always for the **next** school year (`term_year`), one per organization per term (UNIQUE).
- **Dates:** the form suggests May 10–12 (three weeks before May 31). Checked: not in the past, end not before
  start, and voting over by May 31 of the current school year. The three-week rule is a suggestion, not enforced,
  so an organization can hold it earlier (and the demo works in December).
- **Candidates:** active members of the organization this school year, entered by student number; one position
  each (UNIQUE). Positions: President/Governor and the officer positions that organization has (C19, C74).
  Candidates and dates are locked once the ballot is open; "Close the ballot to fix it" works only while nobody
  has voted. Only a draft can be deleted.
- **Voters:** active members of the organization in the year it is held (pending members do not vote). One ballot:
  a choice or "Abstain" for every position, plus a confirm tick. `election_voters` (primary key election + user)
  refuses a second ballot, also from two tabs at once (the insert and the counts are one transaction).
- **Secret ballot:** a vote only adds 1 to `election_candidates.votes`. Who voted is kept (turnout, once only),
  for whom is never stored: no ballot table, no audit detail. Counts are hidden from everyone until voting ends.
- **SASO:** staff and the head see every election (`/saso/elections`) with the turnout; results after voting
  ends. **Only the SASO head proclaims** (separation of duties, C32). For each position the head can choose only
  a candidate with the most votes (a clear winner is pre-chosen; a tie or no votes must be decided) or
  "Leave vacant". Proclaiming marks the winners and saves them as officers of `term_year` through the C81 code
  (`writeOfficers`) in **one transaction**. They get their officer pages only when the SASO head starts that
  school year (after graduation), so the current officers finish their term. Winners and members are notified.
- **Navigation:** students see an election banner on the Dashboard ("Vote now", "Meet the candidates", "See the
  winners") and `/elections`; Presidents and SASO have "Elections" in the sidebar. DAGI has an FAQ and a tutorial.
- **Decided by the team the same day:** see C93a (turnout, ties, COMELEC, candidacy filing, visibility).
- **Existing databases:** run the three `CREATE TABLE` statements for `elections`, `election_candidates` and
  `election_voters` from `database/schema.sql`.
- **Tests:** `tests/elections.test.js` (17); `college.test.js` and `officer-request.test.js` updated for the new
  registration rule.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93a — Election rules: 50% + 1 turnout, ties to SASO, a COMELEC of 3, candidacy filed with SASO

**Date:** 2026-12-03. The team answered the four questions left open in C93:
"1. 50% + 1 of total members. 2. Ties will go to the SASO office. 3. There should be a COMELEC and the SASO head will
put 3 members on it. 4. Students file to SASO; once approved, SASO gives them to the head of the current council or the
secretary to input. The election is visible only at election time; if the head did not publish it, nobody sees it."
Then: the COMELEC **watches and certifies**, and its members are **active members of the organization who are not
candidates**.

- **Turnout:** the count is valid only when at least `floor(members / 2) + 1` active members voted (3 → 2, 6 → 4),
  counted when voting ends. Below that the COMELEC cannot certify and the SASO head cannot proclaim; the SASO head may
  **extend the voting** (a new last day, not in the past, by May 31). The votes already cast stay; members are told.
- **Ties:** the SASO office decides; the SASO head records it by choosing among the tied candidates (or "Leave vacant").
- **COMELEC:** new table `election_comelec` (primary key election + user). Only the **SASO head** names the 3 members
  (`/saso/elections/:id`), and can replace them until the count is certified. A COMELEC member cannot be a candidate
  and a candidate cannot be on the COMELEC (checked both ways). The members are notified, see the election from the
  day they are named (also before it is published), watch the turnout, see the count when voting ends, and one of
  them **certifies** it (with a confirm tick): `elections.certified_by / certified_at`. The SASO head can proclaim
  only after that. SASO staff see everything but change nothing.
- **Candidacy:** students file with SASO (outside the system). The council **President or Secretary** enters the
  approved candidates (`/manage/elections` is mounted with `requireOrgRole('president', 'secretary')`). Only the
  **President publishes** (needs at least one candidate and the full COMELEC), unpublishes (before any vote) or deletes
  a draft; the Secretary gets 403 on those.
- **Visibility:** a draft is seen only by the council's President/Secretary, the COMELEC and SASO. A published election
  appears to members only **from the first day of voting** (list, dashboard, page; before that: 404). The publish
  notification gives the dates and links to `/elections`.
- **Demo data:** three fake CCS students (Jasmine Obias, Carlo Mendoza, Trisha Velasco) are CCS-CSC members and the
  demo election's COMELEC; CCS-CSC now has 6 active members, so 4 votes are needed.
- **Existing databases:** `ALTER TABLE elections ADD COLUMN certified_by INT UNSIGNED NULL AFTER created_by, ADD COLUMN certified_at DATETIME NULL AFTER certified_by, ADD CONSTRAINT fk_elections_certifier FOREIGN KEY (certified_by) REFERENCES users (id) ON DELETE SET NULL;`
  and the `CREATE TABLE election_comelec` statement from `database/schema.sql`.
- **Tests:** `tests/elections.test.js` (20): Secretary 403s, COMELEC rules, hidden before voting, turnout below
  50% + 1, extend, certify, proclaim only after certification.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93b — The SASO head publishes the election; until then only the SASO head (and the council preparing it) sees it

**Date:** 2026-12-03. The team: "the election will be published by SASO, not the President. It is only visible to the
SASO head, not to others, until published."

- **Publish / unpublish** moved from the council to the **SASO head**: `POST /saso/elections/:id/open` and
  `/saso/elections/:id/draft` (`requireRole('saso_admin')`). Publishing still needs at least one candidate and the
  COMELEC of 3; unpublishing only while nobody has voted. The council's `/manage/elections/:id/open` and `/draft`
  routes are gone (404). Audited as `saso.election.publish` / `saso.election.unpublish`; members are notified on publish.
- **Who sees a draft:** the **SASO head**, and the council President and Secretary who enter its dates and candidates
  (they must, to prepare it). **SASO staff** (not listed, 404), the **COMELEC** and **members** (404) do not. After
  publishing: SASO staff and the COMELEC see it at once; members from the first day of voting (C93a).
- The President still creates the election, enters the candidates (with the Secretary) and may delete a draft.
- **Tests:** `tests/elections.test.js` updated (20).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93c — Candidate photos on the ballot

**Date:** 2026-12-03. Asked for by the team: "add upload photos so they can easily recognize" the candidates.

- **Who uploads:** the council President or Secretary, when entering an approved candidate (optional field) or later with
  "Add photo / Change photo", only while the election is a draft (before the SASO head publishes it). Afterwards the
  ballot is locked, photos included (404).
- **Rules (same as C13 / logos):** `singlePhotoUpload('candidates')` runs AFTER `requireOrgRole` at the mount; JPG, PNG
  or WebP; 5 MB; the first bytes are checked (`isRealImage`); the server picks the file name; the CSRF field is checked
  right after multer reads the form (a forged form's file is deleted). A refused form keeps no file.
  Saved in `public/uploads/candidates/` (git-ignored); `election_candidates.photo_path`.
- **Cleanup:** changing a photo deletes the old file; removing a candidate or deleting a draft deletes its photos.
- **Shown:** on the ballot (96 px, inside the radio label, so tapping the photo chooses the candidate), the candidate
  lists, the results and SASO's page (36 px). No photo: the candidate's initials. `alt=""` because the name is
  printed beside it.
- **Privacy (RA 10173):** the privacy notice now lists the candidate photo and why it is kept.
- **Existing databases:** `ALTER TABLE election_candidates ADD COLUMN photo_path VARCHAR(255) NULL AFTER platform;`
- **Tests:** `tests/elections.test.js` (+3): fake image and wrong type refused with no file kept, server-chosen name,
  change deletes the old file, remove deletes the photo, forged form 403, published or other organization 404.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93d — The SASO head creates the election and hands it to the council

**Date:** 2026-12-03. Decided by the team: council officers must not see the election before SASO opens it to them
("SASO opens it for council input"). Replaces the council's "create / dates / delete" of C93.

- **Steps:** the SASO head creates the election on `/saso/elections` (organization + voting dates, suggested May 10–12)
  → a draft **only the head** sees → **Hand to the council** (`elections.handed_over_at`) → the council's President or
  Secretary now see it on `/manage/elections` and enter the candidates SASO approved (with photos, C93c) → the head
  names the COMELEC and publishes (C93b) → members see it when voting starts.
- **Before the hand-over** the council page says "No election yet" and every council URL for it is **404**;
  publishing is refused (`open()` needs `handed_over_at`). The President and Secretary are notified at the hand-over.
- **Only the SASO head** creates, changes the dates (draft only), hands over and deletes (draft only; candidate photos
  go with it). SASO staff get 403. The council no longer has create, dates or delete routes (404).
- **Choosing the organization:** the head picks it from SASO's own list (`listPublicNames`); the id is checked against
  that list on the server. One election per organization per term (`UNIQUE (org_id, term_year)` → 422).
- **Existing databases:** `ALTER TABLE elections ADD COLUMN handed_over_at DATETIME NULL AFTER created_by;`
  then `UPDATE elections SET handed_over_at = created_at WHERE status <> 'draft';`
- **Tests:** `tests/elections.test.js`: hidden before the hand-over, staff 403, council 404 on create / dates / delete /
  publish, the hand-over notification, dates locked after publishing, delete only a draft.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93e — Sign-up makes the student a member of the college council and of the SSC

**Date:** 2026-12-03. Decided by the team: signing up adds the student to their college council directly (no
approval), and every member of every student council (the six college councils and the Buhi Campus council) is also
a member of the SSC. Replaces "registering sends a pending request" of C93.

- **Sign-up:** `joinAtSignUp` writes an **active** member row in the council of the department chosen, then
  `alsoJoinSsc` writes an active SSC member row. An officer position asked for at sign-up stays on the active row as
  `requested_position`; the council President gives it (choose it and Save) or declines it (Save as Member). Either
  clears the request.
- **Every other way into a council** also adds the SSC membership: a President approving a join request (e.g. a Buhi
  student), adding by student number, carrying members over to a new year, and SASO assigning a President.
  `alsoJoinSsc` checks the organization is a `student_government` and not the SSC itself.
- **Asking for an SSC officer position:** an active plain member can still ask on the organization page
  ("Ask for an officer position"); one open request at a time (`askPosition`).
- **Not changed:** leaving or being removed from a council does not remove the SSC membership (SASO or the SSC
  President can remove it). Clubs are still joined by request.
- **Existing databases:** add the SSC rows once:
  `INSERT IGNORE INTO org_members (org_id, user_id, school_year, position, status, decided_at)
   SELECT 1, m.user_id, m.school_year, 'member', 'active', NOW() FROM org_members m
   JOIN organizations o ON o.id = m.org_id
   WHERE o.category = 'student_government' AND o.id <> 1 AND m.status = 'active';`
- **Also fixed (reported by the team):** on a computer screen Settings could not be found: the header had no link to
  My profile or Settings (only the phone menu had them). The header now has an **Account** menu (initials; opens
  without JavaScript) with My profile, My organizations, Settings, Change password and Log out, and the dashboard has
  a Settings button.
- **Tests:** `tests/elections.test.js`, `tests/officer-request.test.js`, `tests/college.test.js` updated.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C93f — The Menu (sidebar) for every logged-in user; no "My dashboard" button

**Date:** 2026-12-03. Asked for by the team: "the menu is visible to all after log in so the dashboard button is not
needed".

- **Wide screens (1024px and up):** the header's **Menu** button and the left sidebar now show for every logged-in
  user on every page (before: officers and SASO only, on their tool pages). Hidden by default; the choice is kept in
  the session (`POST /preferences/sidebar`, no JavaScript). Visitors have no Menu.
- **Sidebar for students:** Dashboard, then a **Me** group: My organizations, Elections, My event registrations,
  My concerns, SSC services, My profile, Settings. Officers keep their tool groups above it.
- **The "My dashboard" pill in the header is removed.** Dashboard is the first link of the Menu, and the logo
  still opens the dashboard when logged in.
- **Phones and tablets:** unchanged. The header's hamburger Menu keeps My dashboard, My profile and Settings; the pinned
  "My tools" box stays on the officer and office pages only (`app-shell-phone-tools`).
- Cosmetic only: hiding or showing a link never replaces the server's role checks.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C94 — Meaning colours: five colours, defined once, for every status

**Date:** 2026-12-03. Asked for by the team ("add color theory to everything so it is user friendly"); the team chose
"meaning colours" over a colour per module or a calmer redesign. Navy and gold (§8a) do not change.

- **Five meanings, always with a word (never colour alone):** grey = not started, amber = waiting (for someone, or for
  you), blue = in progress, green = done, red = a problem / stopped / cannot undo. Gold stays the "look here" accent;
  blue stays the action colour (buttons, links).
- **Defined once** in `public/css/style.css`: `--{done,wait,progress,problem,neutral}-bg` and `-text` (the §8a tints,
  the same in both themes), `-edge` (borders, bars, the stepper line: light edges on the dark palette, darker edges on
  the light palette), and `--done-solid` / `--problem-solid` (the stepper dots with white text).
- **Used by:** status pills (now with a thin edge in their colour, so a pale tint still shows on a white card),
  alerts (error, info, success, warning), document and venue tags, the stepper, overdue loans, low bars, warning
  boxes, and the dashboard's "To do" tile, which gets an amber edge when something waits for you.
- **Meanings made consistent:** an election's "Voting now" is in progress (blue, was the solid "published" blue);
  "Waiting for SASO" waits (amber, was blue); a concern's "Answered" is in progress (blue, was its own indigo);
  "Returned" waits for the organization to fix it (amber, the word says so).
- **Contrast (WCAG 2.2), measured:** text on its tint 6.4:1 to 8.5:1; white on the solid dots 7.1:1 and 8.3:1; edges
  8.2:1 to 11.1:1 on the dark card and 4.8:1 to 6.7:1 on a white card (3:1 needed for borders).
- **Not changed:** decorative colours (the hero art, the certificate print style, the gold gradients).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C95 — Auto-refresh on dashboards, lists and election pages

**Date:** 2026-12-03. Asked for by the team ("add auto refresh"); the team chose the dashboard and notifications,
the SASO and officer lists, and the election pages, every 60 seconds with an off switch.

- **Which pages (server, `app.js`):** GET pages of a logged-in user under `/dashboard`, `/notifications`, `/elections`,
  `/saso` and `/manage`, except create or edit forms (`/new`, `/edit`). A page showing form errors (422) is never
  marked, so typed values are not lost. The view writes `<body data-auto-refresh="60">`.
- **How (`public/js/app.js`, C85 file, no new package, no JSON API):** every 60 seconds the page reloads itself with a
  plain GET of the same address (`location.replace`, so a form is never sent again). It waits while the tab is hidden,
  while a field has focus or any field was changed (typed text, a ticked box, a chosen file), and while a pop-up,
  the account menu, the phone menu, "My tools" or DAGI is open. The scroll position is kept for that one reload.
- **Off switch (WCAG 2.2.1 Timing Adjustable):** "Turn off auto-refresh" in the footer, remembered in this browser
  (`localStorage`). Without JavaScript nothing refreshes and the switch is not shown.
- **Tests:** `tests/auto-refresh.test.js` (which pages are marked; forms, public pages, visitors and 422 pages are not).

## C95b — File fields say whether a file is chosen

**Date:** 2026-12-03. Asked for by the team: "No file chosen" should say something different once a file is chosen.

- `public/js/app.js` adds a status line under every file field: "No file chosen yet" (grey), then
  "✓ Ready to upload: report.pdf (244 KB)" (green, the C94 "done" colour), or "✓ 3 files ready to upload: …".
  It is linked to the field (`aria-describedby`) and read out when it changes (`aria-live="polite"`).
- The browser's own small "No file chosen" text is hidden only when the script runs (`.js-files`); without
  JavaScript the browser's text stays. The "Choose file" button is styled like our outlined buttons.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C96 — Marking an event completed asks for photos (optional)

**Date:** 2026-12-03. Asked for by the team: officers mark an event completed when it is done, and "upon marking it
should ask for photos but it is optional".

- **Who:** unchanged (CLAUDE.md §5): the PRO or the President marks a published event completed, on or after its
  date, by filing the post-activity report (what happened + attendance, FR-ACT-03). The VP Internal cancels.
- **The same form now has "Photos of the event (optional)":** up to 10 JPG, PNG or WebP photos, 5 MB each. They go
  to the event's photo gallery (shown on its public page once it is completed). Skipping it is fine; photos can be
  added later from "Photos and videos".
- **Upload rules (C13), the same as the Photos page:** `writersOnly` runs BEFORE multer; wrong types are skipped and
  counted; first bytes checked (`isRealImage`); server-chosen names; CSRF checked right after multer reads the form.
  If anything in the form is refused (report or photos), nothing is saved and every uploaded file is deleted (422);
  the photos must be chosen again (a browser cannot refill a file field).
- **Tests:** `tests/complete-photos.test.js` (the form asks for photos; a fake image is refused and nothing is kept;
  two real photos are saved; a forged form is 403 with its files deleted). Completing without photos is still covered
  by `tests/activity-reports.test.js` and `tests/compliance.test.js`.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C97 — DAGI words its answers with an AI (Claude Haiku 5.5), from SASO's FAQ only, at most ₱30 a month

**Date:** 2026-12-05. Changes part of C90 ("no AI service"): the team chose a real AI for DAGI, a small and cheap
model, with a spending limit. Package `@anthropic-ai/sdk` installed after the team approved it (`npm audit`: 0).

- **What it reads:** only the FAQ and tutorials SASO staff wrote (`dagi_faqs`) and the question that was typed.
  Never a name, account or record (RA 10173). The question goes in its own message, apart from the instructions,
  so a question cannot change DAGI's rules. If the FAQ does not answer it, the AI says so and DAGI offers
  "Ask SASO staff", as before.
- **How it shows:** the answer is labelled "Worded by AI from SASO's FAQ. It can make mistakes." with a link to the
  staff-written entry it used. Answers are plain text shown with `<%= %>`.
- **Never breaks DAGI (W13 rule, like e-mail in C37):** `dagiAi.js` never throws. With no `ANTHROPIC_API_KEY`, in
  the tests, at the monthly limit, after 10 seconds, or on any error, DAGI uses its free word matching (C90).
- **₱30 a month:** every answer's token counts are turned into pesos (US$0.10 / US$0.50 per million tokens in / out,
  `DAGI_AI_PESOS_PER_DOLLAR`, default 58) and added to `dagi_ai_usage` (one row per month, no question text).
  At `DAGI_AI_MONTHLY_PESOS` (default 30) DAGI stops asking the AI until next month. About ₱0.03 per answer, so
  roughly 1,000 answers a month. The last answer before the limit can pass it by a few centavos. Second guard:
  load only a small prepaid credit on the Anthropic account.
- **Where:** SASO staff see "AI answers: n this month, ₱x of ₱30 used" on `/saso/dagi`. The privacy notice says
  questions may go to Anthropic and asks people not to type personal details.
- **Settings (.env, never committed):** `ANTHROPIC_API_KEY`, `DAGI_AI_MONTHLY_PESOS`, `DAGI_AI_PESOS_PER_DOLLAR`.
- **Tests:** `tests/dagi-ai.test.js` uses a fake AI (no real calls, no cost): the AI answer with its label and link,
  the cost counted, "not in the FAQ", a failing service, the monthly limit, the privacy line.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C97a — "DAGI can make mistakes"; general advice; DAGI can ask back and remembers the conversation

**Date:** 2026-12-05. The team chose to let DAGI go beyond the FAQ for general questions, clearly marked.

- **Warning:** under both ask boxes (the floating panel and `/dagi`), linked to the field with `aria-describedby`:
  "DAGI can make mistakes. Check important details with SASO staff." Shown whether the AI is on or off.
- **How DAGI answers now, in this order:**
  1. **From the FAQ**: "Worded by AI from SASO's FAQ" and a link to the staff-written entry.
  2. **Closest FAQ answer**: it says "I don't have that exactly, but…" and gives the nearest entry, with its link.
  3. **A follow-up question**: when one detail is missing (member or officer?), "DAGI needs one more detail:".
  4. **General advice** (proposal writing, running a meeting, promoting an event): marked "General advice, not from
     SASO's FAQ. Check rules and deadlines with SASO staff." It must never state a CSPC or SASO rule, date, fee,
     office, person or deadline.
  5. **Otherwise** (CSPC rules not in the FAQ, records, off-topic): "I'm not sure" and "Ask SASO staff", as before.
- **Memory:** the last 3 questions and DAGI's answers in the session (C90, never stored in the database) are sent
  with the new question, so "as an officer" makes sense after DAGI asks back. A few hundred more tokens per
  question; still inside the ₱30 limit (C97).
- **Tests:** added to `tests/dagi-ai.test.js` (fake AI only).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C98 — The DAGITAB story page on the first login; the thunder intro for visitors only

**Date:** 2026-12-05. Asked for by the team: after logging in, a landing page that tells what DAGITAB is while
scrolling (scrollytelling), ending with a "Go to Home" button.

- **When:** once per account, on its first login (`users.welcome_seen_at`, set in the same step as the login by
  `userModel.markWelcomed`: an UPDATE that changes a row only while the column is NULL). Login, two-step sign-in and
  the first sign-in after registering all finish in `completeLogin`, so all three are covered. Later logins go
  Home as before. Anyone can open it again at `/welcome` ("About DAGITAB" in the account menu and the footer).
- **The story:** what DAGITAB is, for students, for officers, for SASO, help (DAGI, privacy), then "You're ready"
  with **Go to Home** (`/dashboard`). "Skip to Home" at the top. A visitor gets "Log in" instead.
- **Full-screen scenes, CSS only** (no JavaScript, CLAUDE.md 8a; the team picked style 2 of five): each scene fills
  the screen below the header and snaps into place (`scroll-snap-type: y proximity`, so the footer is still
  reachable). Scenes alternate deep navy with gold and the light theme. As a scene enters, a giant background word
  (decoration, `aria-hidden`) zooms in and the heading and text rise (scroll-driven animations,
  `animation-timeline: view()`). A gold progress bar follows the scroll; dots on the right jump to each scene.
  Browsers without these features, reduced motion and print show everything still; nothing is hidden by a static style.
- **Thunder intro (C82):** now for visitors only (`!req.session.userId`). A logged-in person never sees it.
- **Demo and tests:** `npm run db:reset` leaves `welcome_seen_at` empty, so each demo account sees the page once.
  In the tests the seed marks every account as welcomed (they check where login normally lands);
  `tests/welcome.test.js` sets one back to NULL to test the first login.
- **Deployment:** `ALTER TABLE users ADD COLUMN welcome_seen_at DATETIME NULL AFTER two_factor;` (existing users then
  see the page once on their next login).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C98b — Visitors see the DAGITAB story on their first visit

**Date:** 2026-12-05. The team chose "first visit only" (of four options: story on the front page, first visit only,
every visit, a button on Home).

- **What:** a browser that opens the public front page (`/`) for the first time, not logged in, is sent to
  `/welcome`. The thunder intro (C82) plays there first, then the story scenes; **Go to Home** leads to `/`.
- **Once:** opening `/welcome` sets the cookie `dagitab.welcomed=1` (HttpOnly, SameSite=Lax, Secure online, one
  year, no name or id), so later visits go straight to Home. The privacy notice says so.
- **Only the front page:** a shared link to an event, organization or form opens as usual, never redirected.
- Logged-in accounts keep C98: the story opens once, on the first login.
- **Tests:** `tests/welcome.test.js` (first visit redirected, thunder plays on the story, the cookie, Home after,
  other pages never redirected). Front-page tests send the cookie as a returning visitor.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C98c — A cinematic DAGITAB story page

**Date:** 2026-12-06. The team found the first version plain and asked for a page that makes people say "wow".

- **Opening (plays by itself):** a moving aurora and drifting gold stars; the logo turns in with a pulsing ring;
  DAGITAB rises letter by letter with a gold shimmer; a scroll cue. When the thunder intro (C82) plays first, the
  opening waits for it (`.story-after-intro`).
- **A moving picture beside each scene** (CSS scroll-driven animations; `aria-hidden`, the same facts are in the
  text): scattered "paper forms, group chats, spreadsheets, lost files" fly in and settle, then the DAGITAB badge
  lands; a phone gets four notifications; the approval path lights up step by step to "Approved"; a checklist
  ticks itself and an APPROVED stamp slams down; a DAGI chat plays (question, typing, answer).
- **By the numbers:** real totals from the database (`organizationModel.storyNumbers`: recognized organizations,
  active student members, published or completed activities; totals only, no names). They count up when they
  come into view: the one JavaScript part, in `public/js/app.js` (C85, part 6), because the CSP allows no inline
  styles for CSS to read the number from. Without JavaScript the number is simply shown.
- **Finale:** gold rays turn slowly behind a glowing "Go to Home".
- All scenes are navy with white and gold text in both themes; giant outline words slide sideways behind them.
- **Accessibility:** reduced motion turns every animation off (and the snapping); browsers without scroll-driven
  animations show each scene complete; nothing flashes; the title stays a real `<h1>` (the letters are
  `aria-hidden`, a hidden "DAGITAB" is read instead).
- Class names start with `open-`, `scene-` and so on, so they never mix with the Home page banner (`hero-*`).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C99 — A professional public front page

**Date:** 2026-12-06. The team asked for a front page (`/`, for visitors) that looks professional and holds the
information a first-time visitor needs. Logged-in users still go to their dashboard.

- **Banner:** who the site is for (SASO, school year, every recognized organization of CSPC), "Browse
  organizations" and "Create your account" (plus a "Log in" line), and three real totals beside it
  (`organizationModel.storyNumbers`, the same totals as the story page, C98c: no names).
- **What you can do here:** six cards: organizations, campus calendar, SASO forms, venue schedules, concerns,
  and the SSC's published reports and resolutions.
- **Get started in three steps:** register with an @my.cspc.edu.ph e-mail; you are placed in your college
  council and the SSC (C93e); then join clubs, activities, elections and concerns. This is the page's one
  primary button.
- **Student organizations by kind:** grouped with `orgCategoryLabels` (student government, academic,
  non-academic); empty groups are left out; probation and suspension still show as words.
- **For organization officers / How SASO oversees:** two short panels that explain the review chain (C32, C74).
- **Need help?** Ask DAGI (with the "DAGI can make mistakes" warning, C97a) and the privacy notice.
- C46 is kept: no mixed news or events feed on the front page; each organization's news stays on its own page.
- New classes start with `home-` (CSS block "C99"), so they never mix with the story page or the old hero.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C99a — Front page banner: "centered spotlight"

**Date:** 2026-12-06. The team found the first C99 banner (title left, number boxes right) unappealing and chose
"centered spotlight" from four options (centered spotlight, campus photo split, search-first portal, logo wall).

- The DAGITAB logo in a gold glow, then the eyebrow, a large centered title ("Organizations" in gold with a short
  gold line), the lead text, the two buttons and the "Log in" line.
- The three real totals are one slim strip across the bottom of the banner, split by thin lines.
- The banner stays navy in both themes (white and gold text, at least 7:1). A soft spotlight breathes slowly
  behind the logo; reduced motion stops it. The logo and glow are decoration (`aria-hidden`).
- **Fits the first view:** the title is one line on wide screens, and the logo, title, spacing and totals shrink
  on short screens (sizes use `vh`), so the whole banner, totals included, shows without scrolling on a laptop
  (checked at 1280×720 and 1534×680).
- **C99b, the center logo moves:** it spins and grows in once, then floats gently while its gold glow pulses
  like a charge, and a gold arc with a spark at its head circles it. CSS only; decoration (`aria-hidden`);
  reduced motion turns all of it off.

## C100 — The superadmin edits and deletes accounts

**Date:** 2026-12-06. Asked by the team (the live SASO head still had the old demo e-mail and could only be fixed
with SQL). Choices made: **all accounts**, **delete only while unused**, **office e-mails may use either CSPC
domain**. This widens the "account-management UI" Won't item for the superadmin only (C32: the superadmin
manages accounts, never organization records).

- **Edit** (`/admin/accounts/:id/edit`, an "Edit" button on every row): first and last name, e-mail, and the
  student number for student accounts. Students keep @my.cspc.edu.ph (C10); office accounts may use
  @cspc.edu.ph or @my.cspc.edu.ph (also for new office accounts). Duplicates are refused (422). A changed e-mail
  shows "not confirmed yet" until the person's next sign-in code reaches it. Roles keep their own form;
  passwords are reset by their owner. The audit log says which fields changed, never the values.
- **Delete** (a confirm pop-up on the edit page): only an account with **no records**. Every table that points
  to `users` is checked, read from MySQL's catalogue (`information_schema`), so new tables are covered too. The
  person's own housekeeping goes with the account (devices, notifications, password resets, reminders; the
  audit log's actor becomes empty) and a plain council membership from registration (C93e) does not count.
  An account with records is kept and the page lists why and says "Lock it instead", so the history of who
  did what stays true. Never your own account, never the last superadmin. The check and the delete run in one
  transaction with the account's row locked. The log keeps who was deleted (role and name).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C101 — System tools for the superadmin

**Date:** 2026-12-06. The team asked for superadmin features beyond account management and chose all four
offered. Each one stays on the system side (C32): counts, sizes and settings, never an organization's records.

- **System health** (`/admin/system`, first in the superadmin's menu): database (answering, version, tables,
  size), e-mail (set up or not, plus **Send me a test e-mail** to the superadmin's own address, which waits for
  the mail server's answer), DAGI's AI (on/off, this month's answers and spend against the cap, C97), signed-in
  sessions, file storage (files and size of the public and private upload folders), accounts per role and how
  many are locked, and the server (app version, Node.js, mode, time since the last restart).
- **Site-wide notice:** a short message (up to 200 characters), Information or Warning (shown as a word,
  "Notice:" / "Important:", not colour alone), with an end date and time (up to 60 days). Everyone sees it under
  the header of every page until it ends; it can be removed early. Stored in `site_notice` (one row); read with
  a 30-second memory cache so it is not one more query per page; if it cannot be read, pages still open.
- **Sign out everywhere:** the Accounts page shows on how many devices each account is signed in, and a
  confirm button signs that account out of all of them **without locking it** (a lost phone, a shared
  computer). Not for your own account (use Log out).
- **Audit log filters and CSV:** filter by the start of the action name, by who (name or e-mail) and by a date
  range; the filters stay in the page links. **Download CSV** gives the filtered rows (up to the newest 5,000).
  Cells that start with = + - @ get a leading apostrophe so a spreadsheet never runs them as formulas (CSV
  injection). The download itself is recorded (`system.audit_export`). The SASO head's decisions log is unchanged.
- Audit entries: `system.test_email`, `system.notice_set`, `system.notice_clear`, `system.audit_export`,
  `account.sign_out`.
- **Deployment:** run the `site_notice` CREATE TABLE from `database/schema.sql` on the live database.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C102 — Visitor menu, and deleting an account that has records

**Date:** 2026-12-06. Asked by the team.

- **Visitor menu:** Home, Organizations, Calendar, **About DAGITAB** (`/welcome`), Log in, Join now. Concerns and
  SASO forms (for people already in an organization) are still on the front page cards and in the footer; the
  logged-in menu is unchanged.
- **Delete, even with records** (replaces C100's "only while unused"): an unused account is still removed
  completely. An account with records is **erased**: a real DELETE would have to remove other people's history
  (concerns and transactions are never deleted; authors and approvers are RESTRICT), so the row stays only as an
  anchor. Its login (random unusable password, `is_active = 0`) and every personal detail (name, e-mail,
  student number, school details, consent and sign-in dates) are wiped; it shows "Deleted account", gets
  `users.deleted_at`, and can never be signed in to, unlocked or edited again (404), and it leaves the account
  lists and counts. Its notifications, devices, password resets and reminders go; its memberships of **this**
  school year end (an officer's position becomes vacant), earlier years stay as history. One transaction with the
  row locked; never your own account or the last superadmin. Audit: `account.delete` with "(records kept)".
- **Deployment:** `ALTER TABLE users ADD COLUMN deleted_at DATETIME NULL AFTER welcome_seen_at;`

**Assisted-by:** Claude Code (to be reviewed by the team).
- **C102a:** the team could not find Delete (it was only on each account's Edit page). Every row of the Accounts
  list now has a **Delete** button next to Lock, with the same confirm pop-up; afterwards the list opens again with
  the same search. Not on your own row.

## C103 — "Continue with Google" (sign in and sign up)

**Date:** 2026-12-06. **Approved by the team** although it is outside the CCIT 106 boundary (OAuth is not in the
handout; Passport is on the not-allowed list). Chosen: strict CSPC accounts only; CSPC uses Google Workspace for
students; a new account must still enter the e-mailed code (two-factor on registering).

- **No package:** OpenID Connect "authorization code" flow written by hand with Node's built-in `fetch`
  (`googleSignIn.js`). Off (no button) until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; password
  login stays, so nothing depends on Google.
- **Flow:** `GET /auth/google` sends the browser to Google with a random `state` (one use, 10 minutes, checked
  with a timing-safe compare; stops forged callbacks) and `nonce`. Google sends it back to
  `/auth/google/callback` with a one-time code; the server swaps it (with the client secret, server to server,
  HTTPS) for an ID token and checks: issuer, audience = our client id, not expired, nonce, `email_verified`,
  e-mail ends in `@my.cspc.edu.ph`, and **`hd` = `my.cspc.edu.ph`** (CSPC's own Workspace: a personal Google
  account made with a CSPC address has no `hd` and is refused). The signature is not checked with Google's keys:
  OpenID Connect Core 3.1.3.7 allows this for a token received directly from the token endpoint over TLS.
- **Existing account:** signed in (Google proved mailbox ownership); a locked account is refused.
  **New account:** `/register/google`, the same checks as the password form (student number, names, school
  details, council position, privacy consent) with the e-mail taken from Google (never a form field), then the
  6-digit code is e-mailed and must be entered before the account is used. No password is chosen (an unusable
  random hash is stored); "Forgot your password?" can set one later.
- Audit: `auth.google_login`, `auth.google_refused` (reason only). Privacy notice updated (Google sees that you
  signed in; we keep only the CSPC e-mail and name).
- **Setup:** Google Cloud console → OAuth consent screen (Internal, if the project is in CSPC's Workspace) →
  Credentials → OAuth client ID (Web application) → authorised redirect URI `SITE_URL/auth/google/callback`.

**Assisted-by:** Claude Code (to be reviewed by the team).

### C103a — Google button below the e-mail form
- **Decision (team, after seeing the page):** the "Continue with Google" / "Sign up with Google" button moves from
  the top of the log-in and registration cards to the bottom, under an "or" line. The CSPC e-mail and password form
  is the main way in; Google is the alternative.
- **Live setup used:** app published ("In production", External); redirect URI `https://dagitab.online/auth/google/callback`.

## C104 — SASO forms page redesign
- **Decision (team):** the public `/forms` page becomes a grid of cards: a "PDF" file tile, the title and
  description, the size and the date added, a **Download** button and an "Open in a new tab" link. Above them, a
  three-step strip (Download → Fill in → Submit at the SASO office), and a live search box (C85 `app.js`; the page
  still works without JavaScript). The file size is read from disk on the server; a missing file just shows no size.
- No new package, no schema change.

## C105 — Membership by sign-up and Governor confirmation; officers and clubs only by invitation

**Date:** 2026-12-07. Decided by the team (replaces the join requests of C74 and the "active at once" of C93e).

- **Sign-up:** the student is placed in the council of the department they chose as **pending**. Its Governor sees the
  student's program, year and section on the Members page and **confirms** (or rejects) them. Confirming makes them a
  member of the council **and of the SSC**. Until then they use only student features. The Governor is notified.
  The form no longer has "Join as": officer positions are never asked for.
- **No join requests anywhere:** the "Ask to join" form and `POST /orgs/:id/join` are removed (404). The organization
  page says how membership works there.
- **Invitations (`org_invitations`):** SASO (head **or staff**) invites a student as the head (President / Governor) or
  an officer, from the SASO organization page (`POST /saso/organizations/:id/invite`, replaces `/president`). An
  organization's President invites members (clubs, up to 100 at once) or one officer at a time from Members
  (`POST /manage/members/invite`, replaces `/bulk`); choosing an officer position for a member also sends an invitation.
  Taking a position back (Member) stays direct.
- **The student decides:** a notification ("SASO would like to invite you as Governor of CCS-CSC … accept or decline?")
  links to **My organizations → Invitations**, also shown on the organization page. Accept / Decline are POST forms.
  Accepting runs in one transaction with the invitation row locked (`FOR UPDATE`), re-checks the year, the
  organization's status and the college rule (C75), then writes the membership (a new head: the old one becomes a
  member). Whoever sent it is notified either way. One open invitation per student, organization and year
  (`UNIQUE (org_id, user_id, school_year, open_key)`, where `open_key` is 1 only while pending).
- **Still direct (already decided by others):** election results (C93), SASO entering elected officers (C81), the
  handover the SASO head approves (C51), carrying members over to a new year.
- **Existing members:** stay active; only new sign-ups wait for the Governor.
- **Account delete (C102):** being invited is not "use"; erasing an account cancels its open invitations.
- **Live database:** run once:
  ```sql
  CREATE TABLE org_invitations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    org_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    school_year CHAR(9) NOT NULL,
    position ENUM('member', 'president', 'vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor') NOT NULL,
    invited_by INT UNSIGNED NOT NULL,
    from_saso TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('pending', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at DATETIME NULL,
    open_key TINYINT AS (IF(status = 'pending', 1, NULL)) STORED,
    UNIQUE KEY uq_org_invitations_open (org_id, user_id, school_year, open_key),
    INDEX idx_org_invitations_user (user_id, status),
    CONSTRAINT chk_org_invitations_year CHECK (school_year REGEXP '^[0-9]{4}-[0-9]{4}$'),
    CONSTRAINT fk_org_invitations_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT,
    CONSTRAINT fk_org_invitations_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_org_invitations_by FOREIGN KEY (invited_by) REFERENCES users (id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  ```

**Assisted-by:** Claude Code (to be reviewed by the team).

## C106 — Only SASO and the superadmin change a student's school details

**Date:** 2026-12-07. Decided by the team (changes C75's Settings).

- **Students:** Settings changes the **name only**. Department, program, year level and section are shown as text
  with "ask the SASO office to correct it". School fields sent to `POST /settings` are ignored.
- **SASO head and staff:** new **Students** page (`/saso/students`, sidebar → Organizations): search by student number
  or name, then edit the four fields (`POST /saso/students/:id`). Office accounts are not found (404); students 403.
- **Superadmin:** the same four fields on Edit account for student accounts (only checked when one is filled in, so an
  old account without them can still have its name fixed). This is an account correction, not an organization
  decision, so it does not break C32.
- **A new department** (one transaction, `orgMemberModel.changeSchoolDetails`): this year's plain memberships and open
  invitations of organizations tied to another college end, and the student waits (pending) in the new department's
  council for its Governor (C105). **Refused** while the student is an officer of an organization of the old college.
  The SSC membership stays. The student is notified; the audit log records which fields changed, never the values.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C107 — Stay signed in, superadmin turns two-step off, no scene dots

**Date:** 2026-12-07. Decided by the team.

- **Stay signed in:** the login page has a "Stay signed in for 30 days" checkbox (unticked by default, with a warning
  for shared computers). Unticked: as before, 2 hours without activity signs you out. Ticked: that one session gets
  `cookie.maxAge` = 30 days, set after `regenerate()` in `completeLogin`; `rolling` keeps counting from the last request,
  and the MySQL store copies the cookie's expiry, so the stored session lasts as long as the cookie. The choice is kept
  in `pendingLogin` through the e-mailed code step. Logout, a password change and "sign out of all devices" still end it.
- **Turn off two-step (superadmin only):** Accounts → "Turn off two-step" (asks once more) on accounts that have it on,
  never your own (`POST /admin/accounts/:id/two-step-off`). Any unused "sign in once without a code" allowance is
  cleared too. The person is notified (in the app and by e-mail), it is audit-logged as `auth.two_step_off`, and they
  can turn it on again from My profile. My profile no longer says "it cannot be turned off again"; students still
  cannot turn it off themselves. Use it when someone has lost access to their mailbox, after checking who they are.
- **Welcome story page:** the column of scene dots on the right was removed (markup and CSS); scrolling is unchanged.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C108 — Pop-ups: an × to close, and no blink

**Date:** 2026-12-07. Decided by the team.

- Every confirm pop-up (delete, lock, two-step, close a year…) gets an **×** button in its top corner ("Close" for
  screen readers). It is added by `public/js/app.js`; without the script, a click outside or Esc closes it as before.
- **No blink:** the pop-up no longer fades, drops or zooms in. The real cause of the blink was the row or card
  behind it: its entrance animation was switched off while the pop-up was open (so the fixed pop-up is not trapped)
  and came back on when it closed, so it played again. The script now marks those elements `no-replay` the first time
  a pop-up opens in them, so their animation stays off.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C109 — "Have a question?" and the footer follow the organization shown

**Date:** 2026-12-07. Decided by the team.

- **Announcement page:** the end box said "Ask the SSC" on every organization's post. It now asks the organization
  that posted it ("Ask CCS-CSC" → `/concerns/new?org=<id>`); SSC posts keep "Ask the SSC".
- **Footer:** on an organization's pages (`res.locals.publicOrg`, other than the SSC), the contact column is
  "Talk to {acronym}": its officers, its concern form, its organization page and its adviser's name. The adviser's
  e-mail is not shown (it is not public anywhere else). All other pages keep the SSC's contacts.
- **"Ask to join" → "How to join"** on a council's About, Officers and Documents pages, because membership is by
  invitation (C105); it leads to the organization page, which explains how.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C110 — The footer speaks for SASO

**Date:** 2026-12-07. Decided by the team (SASO is the client, C28).

- **Logo:** the footer shows the DAGITAB mark, not the SSC logo.
- **Contact column:** "Talk to SASO" on every page that is not an organization's: Ask DAGI (which can pass a question on
  to SASO staff), SASO forms, and the SASO Office in CSPC, Nabua. The SSC's own pages keep "Talk to the SSC"; other
  organizations' pages keep their own column (C109). SASO's e-mail and social accounts are **not** listed: the team
  has not given them yet, and none are made up.
- **Quick links:** Find an organization, Campus calendar, Venue schedules, My organizations (logged in) or Create your
  account (visitors), Track a concern, About DAGITAB, Privacy notice. "SSC reports and resolutions" moved out (the SSC's
  menu bar has it); "SASO forms" moved to the SASO column.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C111 — Student councils lend items to their own members (changes C29 for Item Borrowing)

**Date:** 2026-12-07. Decided by the team.

- **Who lends:** the SSC (as before) and every **student council**: the college councils and BUHI-SC. Clubs do not.
- **Who may borrow:** the SSC lends to **every student**. A council lends only to its **active members** this school
  year (`orgMemberModel.canBorrowFrom`). A college council's members are confirmed by its Governor as students of that
  college (C105), so another department cannot borrow; BUHI-SC's members are Buhi Campus students, so **Nabua
  students cannot borrow from BUHI-SC**. No campus field was added: membership already decides it.
- **Who manages:** the same positions as in the SSC, inside the council. The Property Custodian (now a position a
  council may have, by invitation) and the President manage items and the borrowing desk. The PRO puts requests
  under review, and the VP Internal or President approves or rejects them. The pages stay `/manage/items` and
  `/manage/transactions`. They act for the **active** council when the officer holds the position there, otherwise
  for the SSC as before (`requireLendingRole`). Every query has `org_id = ?`, so another organization's item,
  request or loan is **404**.
- **Students:** `/items` is the SSC's list and `/items?org=<id>` a council's. Each council's menu bar has
  "Borrow items". A non-member may look, but the Borrow button says "Members only", and the form and a typed POST
  are **403**. Clearance and SSC appointments stay SSC-only (C29).
- **Data:** `items.org_id` and `transactions.org_id` (default 1 = SSC). Item names are unique per organization.

Live database (run once, before redeploying):

```sql
ALTER TABLE items ADD COLUMN org_id INT UNSIGNED NOT NULL DEFAULT 1 AFTER id,
  DROP INDEX uq_items_name, ADD UNIQUE KEY uq_items_org_name (org_id, name),
  ADD CONSTRAINT fk_items_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT;
ALTER TABLE transactions ADD COLUMN org_id INT UNSIGNED NOT NULL DEFAULT 1 AFTER user_id,
  ADD INDEX idx_transactions_org (org_id, status),
  ADD CONSTRAINT fk_transactions_org FOREIGN KEY (org_id) REFERENCES organizations (id) ON DELETE RESTRICT;
```

**Assisted-by:** Claude Code (to be reviewed by the team).


## C112 — Profile pictures and reporting uploads

**Date:** 2026-12-07. Decided by the team (questions answered on 2026-12-07). The AI check first planned here was
dropped before release (C113).

- **Profile picture (Settings):** every account may add one (C13 rules: JPG/PNG/WebP, 5 MB, real image bytes,
  server-chosen name, login checked before multer). It is shown beside the name to **everyone** (header, sidebar,
  Settings). Remove goes back to initials; erasing the account clears it.
- **Report (logged-in users):** a "Report" link on photos and videos (photo viewer, video lists) asks why. One report
  per person per file. The first report notifies the superadmin; the file is **held** once **3 different people**
  report it, so one person alone cannot hide someone else's photo (team default, easy to change: `REPORTS_TO_HOLD`).
  A held file is not served to anyone (`middleware/heldUploads.js`, before `express.static`); a picture shows an
  "Under review" placeholder instead.
- **Superadmin, System → Flagged uploads (`/admin/uploads`):** held first, then reported. A picture opens only on
  "Show the picture". **Release** shows it again; **Delete** removes the file for good (it stays hidden, a profile
  picture goes back to initials). Both are audit-logged. This is a system safety task like locking an account, not a
  review of an organization's records (C32).
- No new package (multer, C13).

Live database (run once, before redeploying):

```sql
ALTER TABLE users ADD COLUMN photo_path VARCHAR(255) NULL AFTER section;

CREATE TABLE upload_flags (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  file_key VARCHAR(255) NOT NULL,
  uploaded_by INT UNSIGNED NULL,
  reason VARCHAR(255) NULL,
  report_count INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('reported', 'held', 'released', 'removed') NOT NULL,
  reviewed_by INT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_upload_flags_file (file_key),
  INDEX idx_upload_flags_status (status),
  CONSTRAINT fk_upload_flags_uploader FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_upload_flags_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE upload_reports (
  flag_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  reason ENUM('sexual', 'violent', 'hateful', 'other') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (flag_id, user_id),
  CONSTRAINT fk_upload_reports_flag FOREIGN KEY (flag_id) REFERENCES upload_flags (id) ON DELETE CASCADE,
  CONSTRAINT fk_upload_reports_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

**Assisted-by:** Claude Code (to be reviewed by the team).

## C113 — No AI service: DAGI answers from SASO's FAQ, with follow-up questions

**Date:** 2026-12-07. Decided by the team: "we will not use Claude Haiku anymore". This **replaces C97** (DAGI's AI
answers) and the AI upload check planned in C112.

- **Removed:** `dagiAi.js`, the AI upload check, the `@anthropic-ai/sdk` package (`npm uninstall`), the
  `dagi_ai_usage` table and the settings `ANTHROPIC_API_KEY`, `DAGI_AI_MONTHLY_PESOS`, `DAGI_AI_PESOS_PER_DOLLAR`.
  Nothing a user types or uploads is sent to an AI service; the privacy notice says so.
- **DAGI answers only from the FAQ SASO staff write**, by word matching (C90), improved:
  - word endings and a few Filipino and short forms count as the same word ("approved" = "approve",
    "humiram" = "borrow", "pfp" = "photo");
  - **follow-up questions:** `dagi_faqs.parent_id` links an entry to the entry it follows. After an answer, DAGI shows
    its follow-ups as buttons (a button answers exactly that entry), and the next typed question is matched to those
    follow-ups first, so a short "how long does it take?" or "can I cancel it?" gets the answer about the last topic;
  - when DAGI is not sure, it still offers the last answer's follow-ups, related entries and "Ask SASO staff".
- **Starter FAQ:** `database/dagi-faq.js` holds 64 entries (59 questions and 5 tutorials; 15 are main topics and 49 are follow-ups) about
  joining, accounts and sign-in, profile pictures and reports, events, field trips, borrowing, appointments, concerns,
  proposals, venues, accreditation, financial reports, elections and contacting SASO. The seed uses it;
  `node database/dagi-faq.js` adds the missing ones to an existing database without changing SASO's own edits.
- **SASO staff** choose "Follow-up of" when they add or edit an entry; an unknown entry or a loop is refused (422).
- **Superadmin System page:** the "DAGI's AI" card is now "DAGI": number of entries and follow-ups, questions waiting.

Live database (run once, before redeploying; then run `node database/dagi-faq.js` once):

```sql
ALTER TABLE dagi_faqs ADD COLUMN parent_id INT UNSIGNED NULL AFTER link,
  ADD CONSTRAINT fk_dagi_faqs_parent FOREIGN KEY (parent_id) REFERENCES dagi_faqs (id) ON DELETE SET NULL;
DROP TABLE IF EXISTS dagi_ai_usage;
```

On the host, the `ANTHROPIC_API_KEY` setting can be deleted.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C114 — Promo video on the About DAGITAB page

**Date:** 2026-12-08. Decided by the team: "add it in About DAGITAB".

- The 1:53 promo explainer (hook, the four top features, a short "much more" montage) is a new section of `/welcome`,
  before "You're ready". It is a web copy: `public/video/dagitab-promo.mp4` (720p, 12 MB) and a poster image.
  The full-quality file stays outside the repository.
- Plain HTML `<video controls>`: no autoplay, `preload="none"` (nothing downloads until Play), no new package,
  no outside service. The CSP already allows `media-src 'self'`.
- Accessibility (WCAG 2.2): subtitles are burned into the picture, and the full narration is in a "Read the
  transcript" section under the video. A download link is the fallback for browsers that cannot play it.
- The video was made with code (screenshots of the app with fake seed data, original synthesized music and sound
  effects, the Windows built-in voice), so it uses no outside media and shows no real student data.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C115 — DAGI answers "what is DAGITAB / SASO / the SSC" and prefers focused questions on a tie

**Date:** 2026-12-08. Reported by the team: "DAGI only says it cannot answer, ask SASO".

- Checked: on a database with the C113 FAQ, DAGI answered 27 of 30 everyday questions. DAGI gives the "not sure"
  reply to almost everything when the database it reads **has no FAQ entries yet**: run `node database/dagi-faq.js`
  (or `npm run db:reset` on a demo copy) on that database.
- **Five new starter entries** in `database/dagi-faq.js` (now 69: 64 questions and 5 tutorials):
  What is DAGITAB?, What is SASO?, What is the SSC?, Where can I see upcoming activities?, Can I cancel my appointment?
  `node database/dagi-faq.js` adds them to an existing database without touching SASO's own edits.
- **Tie-break:** when two entries score the same, DAGI now picks the one with the shorter, more focused title
  ("what is SASO" → "What is SASO?", not "Why can our organization not send a proposal to SASO?"), then the older one.
  Tested in `tests/dagi.test.js`.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C116 — DAGI stays floating: ask SASO staff from the panel

**Date:** 2026-12-08. Decided by the team: "DAGI should stay floating unless the user chooses full page".

- When DAGI is not sure, the floating panel offers **"Send this question to SASO staff"** (logged in) or
  "log in to send it" (visitor). It posts to the same `POST /dagi/handoff` with `from=panel` and `back`, and comes
  back to **the same page with the panel open**. DAGI confirms there ("Sent to SASO staff…") and the button
  disappears, so the question is not sent twice. An error (e.g. too short, 5 questions already waiting) also returns
  to the panel, as a flash message.
- The full DAGI page opens only from "Full page" in the panel's header; its own "Ask SASO staff" form is unchanged.
- What SASO sees is unchanged (C90): the question goes to `dagi_questions`, every active SASO staff member and the
  SASO head gets a notification (and e-mail), they answer it in SASO > DAGI questions (`/saso/dagi`), and the student is
  notified of the reply.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C117 — Pop-ups close only with the ×; election set-up buttons in one row

**Date:** 2026-12-08. Decided by the team: "remove all click anywhere to cancel, just put x".

- **Confirm pop-ups** (delete, lock, change dates, close a year…): a click on the dark background no longer closes
  them, and the "Click outside this box to cancel." line is gone. The **×** in the top corner closes them; **Esc**
  still works for keyboard users (WCAG 2.2: a dialog must be closable from the keyboard). `public/js/app.js` stops the
  background click and now adds the × to every pop-up when the page loads, so a pop-up the page sends already open
  (a form with errors) has its × too. Without JavaScript, the background click remains the only way to close one.
- **SASO election set-up:** "Hand to the council", "Change the dates" and "Delete this election" sit in one
  `.action-row` with even gaps and the same height.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C118 — The SASO head can start an election's voting now

**Date:** 2026-12-08. Decided by the team: SASO may open an election at any time (needed for the presentation, and
useful when SASO moves an election earlier).

- On a **published** election whose voting has not started yet, the SASO head sees **"Start voting now"** (with a
  confirm pop-up). `POST /saso/elections/:id/start-now` sets `voting_starts` to today; the end date does not change.
  Members see the ballot at once and every voter is notified ("voting is open now"). It is recorded in the audit log
  (`saso.election.start_now`).
- Refused (flash message, nothing changes) when the election is a draft, already voting, or over. SASO staff: 403.
- **The other rules stay:** publishing still needs the hand-over, at least one candidate and 3 COMELEC members;
  secret ballot, one vote per member, 50% + 1 turnout, certification and proclamation are unchanged.
- No schema change. Tested in `tests/elections.test.js`.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C119 — Only organizations accredited this school year are public

**Date:** 2026-12-08. Asked by the team: "only active org is visible, so why is the not accredited org still
visible?" Chosen option: **hide unless accredited**.

- **Cause:** the public pages used only `organizations.status` (`active`, `probation`, `suspended`). Accreditation is
  **per school year** (`accreditations`), and nothing reset the status at a new school year, so an `active`
  organization without an approved accreditation for this year was still listed.
- **Now:** the directory (`/orgs`), an organization's page, its type-ahead names, the calendar filter, the concern
  form's council list, "My organizations" and the co-host partner list show an organization only when its status is
  public **and** its accreditation for the **current school year** is `approved` (`organizationModel.accreditedNow()`).
  The **SSC is always shown** (student government, exempt: C29, C78). Otherwise its page is a 404.
- **Unchanged:** SASO's memo and election drop-downs use the new `listActiveNames()` (status only), because SASO must
  still reach organizations that have not renewed. The registration form's council list, SASO registry, tracker and
  reports are unchanged. Officers still use their own `/manage` pages.
- **Seed:** CEA-SC, CHS-SC, CTHBM-CSC and BUHI-SC get an approved accreditation for this year; CTDE-SC (sent, waiting)
  and CAS-SC (not sent) stay hidden until SASO approves them, which is a live demo step.
- **Tests:** `tests/accredited-public.test.js` (5); `cohost-events` and `announcement-audience` approve CTDE-SC first.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C120 — Uploaded photos are checked for 18+ content on our own server

**Date:** 2026-12-08. Asked by the team: "I uploaded a girl in a bikini and it was not flagged. Can the system check
uploads itself, without waiting for reports?" Chosen: a **local detector** (nothing is sent to an outside service,
so the C113 promise stays true). Google Cloud Vision was considered and dropped.

**Packages (approved by the team before `npm install`):**

| Package | Version | Licence | Why |
|---|---|---|---|
| `nsfwjs` | 4.4.0 | MIT | the open-source detector and its bundled model (Neutral, Drawing, Sexy, Porn, Hentai) |
| `@tensorflow/tfjs` | 4.22.0 | Apache-2.0 | runs the model in plain JavaScript (peer dependency of nsfwjs) |
| `buffer` | 6.x | MIT | peer dependency of nsfwjs |
| `sharp` | 0.35.6 | Apache-2.0 | turns an uploaded JPG, PNG or WebP into pixels for the model |

- **When:** right after multer saves a photo (`middleware/upload.js`: event and completion photos, news posters,
  profile pictures, candidate photos, item photos, logos, covers, resolution photos). The upload never waits:
  `imageCheck.js` queues the photo and a **worker thread** (`imageCheckWorker.js`) scores it, about 6 seconds per
  photo, so the website never freezes. The model loads when the server starts (`warmUp`, about 35 seconds).
  PDFs, videos and private accreditation files are not checked.
- **Rule (`imageCheck.verdict`):** the model gives Neutral, Drawing, Sexy, Porn and Hentai scores. Held when
  Porn + Hentai ≥ 0.50, or Sexy ≥ 0.70 (swimwear, underwear, revealing poses), or Sexy + Porn + Hentai ≥ 0.80.
- **Held = the C112 rules:** hidden at once ("Under review" picture), listed on the superadmin's Flagged uploads
  with the reason (e.g. "Auto-check: revealing or suggestive (92%)"), audited as `upload.auto_hold`; the superadmin
  and the uploader are notified. **Never deleted automatically.** A photo the superadmin released is not held again.
  User reports (3 people) still work as before.
- **Accuracy (honest limit):** on the demo's 97 real, normal event photos, 94 passed and **3 were held wrongly**
  (about 3%; one clothed student scored Porn 0.95). Scoring the whole photo as well did not fix it. The superadmin
  releases a wrong hold in one click. The bundled smaller model (MobileNetV2) was faster but wrong more often.
- **Never breaks an upload (W13):** if the model fails, times out (2 minutes) or is off, the photo stays and the
  error is only logged. Settings: `UPLOAD_CHECK=off`, `UPLOAD_CHECK_MODEL=MobileNetV2` (small host).
- **Privacy notice** updated: photos are checked automatically on this server; nothing is sent anywhere.
- **Tests:** `tests/image-check.test.js` (8) with a fake detector (the real model is never loaded in the tests).
- **`npm audit --omit=dev`:** 0 vulnerabilities.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C121 — The home banner numbers count only what the public sees

**Date:** 2026-12-09. Reported by the team: the banner's totals did not match the database as the site shows it.

- **Cause:** `storyNumbers()` counted every active organization (also those not accredited this school year, hidden
  since C119), members of **every** school year, and activities of hidden organizations.
- **Now:** organizations = the same list as the Organizations page (`accreditedNow()`, C119); members = students
  who are active members of one of those organizations **this school year** (each counted once); activities =
  published or completed activities of those organizations. Same numbers on the home page and `/welcome`.
- **Tests:** `tests/accredited-public.test.js` (+1): the count equals the public list; an old-year membership and a
  hidden organization's member are not counted; once that organization is accredited it is.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C122 — Front-page polish after a design review

**Date:** 2026-12-09. Asked for by the team (five points from a review of the home page).

- **Main button:** "Browse organizations" is a **solid white** button with navy text (it looked disabled). The
  review offered gold or white; white was chosen because gold is never a background behind text (CLAUDE.md 8a).
- **Fewer sign-in links:** the hero's "Already registered? Log in" line is gone; the header has Log in and Join now.
- **Heading underline:** the gold line under "Organizations" has more room above the paragraph.
- **Totals strip:** shown only from **100 student members** up; with the small demo data it is hidden, so the site
  does not look empty to a panel. The numbers themselves are C121. The `/welcome` story page is unchanged.
- **Banner edge:** a short fade from the dark banner into the page background (`var(--page)`, so it also works in
  dark mode) instead of a hard edge.
- CSS only in `public/css/style.css` (C122 block, home banner only); no JavaScript.
- **Tests:** `tests/welcome.test.js`: strip hidden below 100 members, shown with 1,450; no "Already registered?".

**Assisted-by:** Claude Code (to be reviewed by the team).

## C123 — Gold main button, DAGITAB tab title, clearer home-page cards

**Date:** 2026-12-09. Asked for by the team after a second design review of the front page.

- **Main button:** "Browse organizations" is **solid gold with dark navy text** (#050A2E on #F2B705, about 10:1).
  The white button of C122 still read as washed out. **This is the one exception** to "gold is an accent only,
  never a background behind text" (CLAUDE.md 8a): only this hero button, and the text is navy, not white.
- **Tab title:** every page is now "<page> | DAGITAB" (was "| SSC Student Organization Management System"); the
  meta description names DAGITAB instead of the Supreme Student Council.
- **Cards:** on the home page, the service and step cards are see-through navy with a thin gold border and a soft
  shadow in dark mode, so they stand apart from the blue page; white in light mode (`--home-card` variables).
- **Texture:** the banner's dot pattern is covered by a dark oval in the middle, so it shows only near the edges
  and not behind the heading and text.
- CSS only (C123 lines in `public/css/style.css`) and `views/partials/head.ejs`; no JavaScript.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C124 — One story for how students become members (wording follows C105)

**Date:** 2026-12-09. Reported by the team: one part of the system said the council President approves joins,
other parts put SASO in the middle. The code already follows C105; only the words were mixed.

- **The rule (C105, unchanged):** sign-up places the student in their college council as *Pending*; the council's
  **Governor confirms** them (then they are also an SSC member). Clubs and other organizations take members **by
  invitation**: the organization's **President invites members**; **SASO invites the President (Governor) and
  officers**. The student accepts or declines in My organizations. There is no "Join" button and no join request.
- **Fixed wording:** DAGI's answers (join, join-wait, join-many, join-officer, join-declined, the sign-up tutorial),
  the organization page note (it said SASO invites members), the welcome page's DAGI bubble ("press Join"), the home
  card ("ask to join") and the user guide ("Ask to join").
- **Existing databases (local and live):** run `node database/dagi-faq.js` once. It now also replaces these
  answers, but only while they are still exactly an old text (`OUTDATED`, older versions included), so an answer
  SASO edited is never overwritten. No reset needed; nothing else changes.
- **Tests:** `tests/dagi-faq-refresh.test.js` (2); `tests/dagi.test.js` updated.

**Assisted-by:** Claude Code (to be reviewed by the team).

## C125 — Accessibility fixes from a review of the story page

**Date:** 2026-12-09. Six points from a review of `/welcome` read without its styles (as a screen reader or search
engine meets it).

1. **"DAGITAB DAGITAB":** the title had a hidden copy plus the animated letters. Now the word is written once (the
   letters, which still animate) with `aria-label="DAGITAB"` on the `<h1>`. The thunder intro's letters stay
   `aria-hidden` (decoration, first visit only).
2. **Logo text:** the main logo on `/welcome` and on the home banner now has
   `alt="DAGITAB logo: a gold lightning bolt and a silver letter D"`. The smaller repeats (header has its own alt,
   DAGI button, chat bubbles, footer) stay `alt=""` because the name is printed beside them.
3. **Words running together:** a space between the two parts of "Draft / Your plan and documents", the numbers and
   their labels (story page and home banner). The layout is grid/block, so nothing moves on screen.
4. **Video:** a real **caption track** `public/video/dagitab-promo.en.vtt` (21 cues, the same words and times as the
   burned-in subtitles, made from the video's build timeline), off by default (CC to turn on). The download is a
   visible link "Download the promo video (MP4, 12 MB)"; the text inside `<video>` only points to it.
5. **Theme button:** once a theme was chosen, only the button that applies is written into the page. With no
   choice yet (the computer's setting decides) both stay and CSS hides one; `display: none` also hides it from
   screen readers.
6. **"Skip to Home"** is now "Skip the story: go to the home page" (or "… go to my dashboard" when logged in), so it
   is not confused with the "Skip to main content" link.

**Tests:** `tests/welcome.test.js` (+2, 1 updated).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C126 — Story page: "Welcome", both approvals on the officer path, totals from 100 members

**Date:** 2026-12-09. Second review of the live `/welcome` page.

- **Eyebrow:** "Welcome · This is" read like an unfinished sentence; now just "Welcome" ("Welcome, <first name>"
  when logged in).
- **Officer path:** matches the narration and C35/C74: Draft → **President approves** (then it goes to SASO) →
  SASO review → **SASO head approves** (published). Still four steps, so the scroll animation is unchanged.
- **Totals:** the story page follows the home banner rule (C122): the numbers show only from **100 student members**
  (`organizationModel.SHOW_NUMBERS_FROM`; `storyNumbers()` returns `show`). Below that the scene says that every
  accredited organization joins as its accreditation is approved. One rule, one place, for both pages.
- **Not changed (checked on the live page):** the video path appears only in `src`/`href`, never as text (the link
  reads "Download the promo video (MP4, 12 MB)"); the `<track>` caption element is there (C125); both theme
  labels are in the HTML only before a visitor chooses a theme, and CSS `display: none` keeps the other one from
  screen readers (C125).
- **Tests:** `tests/welcome.test.js` (+1, 2 updated).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C127 — The officers' "Next step" trackers name who approves

**Date:** 2026-12-09. The team saw an approval timeline that seemed to skip the President.

- `/welcome` already showed Draft → President approves → SASO review → SASO head approves (C126, live).
- The officers' trackers did not name anyone: events showed "Draft → Waiting for approval → With SASO → Published".
  Now: **events** Draft → *VP or President approves* → *SASO review (staff check, SASO head approves)* → Published →
  Completed; **announcements** Draft → *VP or President approves* → Published; **financial reports, resolutions and
  documents** (shared `review-actions` partial) Draft → With the President → *SASO review (staff check, SASO head
  approves)* → Published. The statuses and the server checks are unchanged (labels only).

**Assisted-by:** Claude Code (to be reviewed by the team).

## C128 — Fix: Office check-in and the duty pages showed the error page

**Date:** 2026-12-09. Reported by the team from the live site: an SSC officer (Treasurer) opening *Office check-in*
got "Something went wrong" (500).

- **Cause:** C112 (profile pictures) rewrote `views/partials/avatar.ejs` to take a `cls` value, but the office-duty
  pages still called it the older way (`size`, `duty`). The template stopped at `cls is not defined`. Broken since
  C112: `/office/check-in`, `/manage/duty/now`, `/manage/duty/performance`, and the officer pictures on the
  appointment calendar. No test opened those pages, so it was not caught.
- **Fix:** the partial accepts both ways again: `cls` when the page gives one, otherwise `avatar` + `avatar-<size>`
  + `avatar-duty`. Pictures stay decorative (`alt=""`, the name is written beside them, C112).
- **Tests:** `tests/avatar-pages.test.js` (5): both ways of calling it, and the check-in and duty pages open (200).
- **Defect log:** add a row (found on the live site in UAT; cause: a shared partial changed without checking its
  other callers).

**Assisted-by:** Claude Code (to be reviewed by the team).
