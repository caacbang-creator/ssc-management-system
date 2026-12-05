# SSC Student Organization Management System: Showcase Presentation

**CCIT 106, Campus System, Round 1** · Camarines Sur Polytechnic Colleges · SY 2026–2027
**Time:** 15 minutes (about 11 minutes talking and demo, 4 minutes for questions)

> Replace **Member 1 / 2 / 3** with your names. Rehearse once with a timer.

---

## Run sheet

| Time | Part | Who |
|---|---|---|
| 0:00 – 0:45 | 1. Title and the problem | Member 1 |
| 0:45 – 2:15 | 2. How it is built (stack, database, roles) | Member 1 |
| 2:15 – 4:15 | 3. Demo: public pages and a student | Member 2 |
| 4:15 – 6:15 | 4. Demo: Services (appointments and borrowing) | Member 2 |
| 6:15 – 8:15 | 5. Demo: officers (approval, documents, finance) | Member 3 |
| 8:15 – 9:45 | 6. Demo: Officer of the Day (check-in, Office Now, Performance) | Member 3 |
| 9:45 – 10:45 | 7. Security and "what if it goes wrong" | Member 1 |
| 10:45 – 11:15 | 8. Teamwork, GitHub and AI use, closing | Member 1 |
| 11:15 – 15:00 | Questions | All |

---

## Before you start (5 minutes before)

- [ ] XAMPP: MySQL is running. Run `npm run db:reset` for clean demo data, then `npm run dev`.
- [ ] Open http://localhost:3000. Make the browser full screen and zoom to 110–125% so the back row can read.
- [ ] Open one browser window per account, so you never log in and out during the demo:
  - Normal window: **student** `paolo.reyes@my.cspc.edu.ph`
  - Incognito window: **President** `jodelatorre@my.cspc.edu.ph`
  - Second browser (Edge/Firefox): **Property Custodian** `luronquillo@my.cspc.edu.ph`
- [ ] Have one item photo ready on the desktop (e.g. a projector picture) for the upload demo.
- [ ] The password for every demo account is the `SEED_PASSWORD` in your `.env`. **Never show `.env` on screen.**

---

## 1. Title and the problem (Member 1, 0:45)

**Slide: SSC Student Organization Management System**

**Say:**
"The Supreme Student Council handles announcements, events, student concerns, clearance appointments,
borrowed equipment and financial reports, mostly through Facebook posts, paper and chat messages.
Things get lost, students don't know the status of their requests, and officers can't see who is on duty.
We built one website where students **see and request**, and each officer **handles only their own job**."

---

## 2. How it is built (Member 1, 1:30)

**Slide: Technology (all from the CCIT 106 handout, Weeks 2–9)**

| Part | What we used |
|---|---|
| Server | Node.js + Express 4 (routers, middleware, 404 and 500 handlers) |
| Pages | EJS server-side rendering with `head` / `nav` / `foot` partials |
| Database | MySQL with `mysql2/promise`, **every query uses `?` placeholders** |
| Login | `express-session` + `bcrypt` (cost 12), approved by the team |
| Design | Plain CSS only: no Bootstrap, no frameworks, **no client-side JavaScript** |
| Uploads | `multer` for photos, videos and PDFs, approved by the team (decision C13) |

**Slide: Database (24 tables, utf8mb4)**

- Core: `users`, `officers`, `committees`, `about_ssc`
- Content: `announcements`, `events` (+ photos, videos, registrations)
- Student services: `concerns`, `transactions`, `items`, `item_loans`
- Documents: `financial_reports` (+ expenses, sales), `annual_budgets`, `resolutions`, `documents`
- Office duty: `duty_schedule`, `office_code`, `office_logs`

**Say:** "Balances and totals are **computed in SQL**, never stored, so they can't get out of sync.
A student can register only once per event because of `UNIQUE(event_id, user_id)` in the database, not only a check in the code."

**Slide: Seven roles, each sees only their own work**

| Role | Main job |
|---|---|
| Student | View news and events, register, send concerns, book services |
| PRO | Write news and events, upload photos and videos, process requests |
| VP Internal | **Approve** news, events and requests |
| Treasurer | Liquidation reports and the annual budget |
| Secretary | Resolutions (photo + signed PDF) and documents |
| Property Custodian | Items, photos, availability, borrowing log |
| President | Publishes reports, approves officer roles, runs the duty schedule |

**DEFENSE NOTE:** Hiding a link is only cosmetic. Every officer router is protected **where it is mounted**:
`app.use('/manage/items', requireRole('property_custodian', 'president'), router)`.
Not logged in → redirect to `/login`. Wrong role → **403**. Someone else's record → **404**, because the
owner check is **inside the SQL** (`WHERE id = ? AND user_id = ?`).

---

## 3. Demo: public pages and a student (Member 2, 2:00)

**Show, in this order (student window):**

1. **Home**: latest news and upcoming events. Point out the top menu.
2. **About**: mission, vision, goals; **Officers**: real SY 2026–2027 officers with portraits.
3. **News**: a post with its photo gallery. Click a photo: it opens large (**CSS only, no JavaScript**).
4. **Events**: an event page with photos and videos. Click **Register**. Click it again → "already registered".
5. **Concerns**: submit a concern. Show the **reference number** (`C-2026-0001`).
   Show that the **public tracking page** shows only the status and response, never the message or the name.
   Mention: a concern can be sent **anonymously**.
6. **Documents**: published liquidation reports, resolutions with photo and **PDF preview/download**.
7. **My dashboard**: the student's own numbers only.

**Say:** "Everything a student sees is either public or their own. They can never open someone else's concern or request."

---

## 4. Demo: Services (Member 2, 2:00) ★ new

**Show (student window): Services in the top menu**

1. **Three service cards**: Clearance appointment, Borrow an item, SSC appointment. Each one has its **own page and form**.
2. **Clearance appointment**: a **month calendar**.
   - Every day shows the **Officer of the Day** and how many appointments are booked.
   - **Open** days can be clicked; weekends without an officer show **Closed**; earlier days show **Past**.
   - Click an open day → see the officer's photo, role and time, then fill in the time and reason → **Request appointment**.
3. **Borrow an item**: the **photo catalog** with Available / Not available / All out on loan.
   Click **Borrow** → the item's photo and details beside the form (how many, pick-up and return dates).
4. Open the request just made: a **progress tracker** (Sent → Being reviewed → Approved → Completed) and **Cancel** while it is still pending.

**Switch to the Property Custodian window:**

5. **Manage items** → **Edit** → **upload a photo** → Save. Switch back to the student and refresh the catalog: the photo is there.
6. **History and status**: the **borrowing log** (who borrowed, when it went out, due date, returned, condition) and the **last borrower**.
   Mark an item **Not available** with a reason ("Under repair"): students see the reason and can't request it.
7. **Borrowing desk**: hand over approved requests, record a **walk-in** loan, mark returns.

**DEFENSE NOTE:** The calendar is built **on the server** from the duty schedule. If someone sends a Sunday date
by editing the form, the server refuses it (422: "No officer is on duty that day"). The request type comes
from the **URL**, not from a form field, so it can't be changed by editing the form.
Uploaded files are checked by their **first bytes**: a renamed text file is rejected, and the server picks the file name.

---

## 5. Demo: officers (Member 3, 2:00)

**Show (President window):**

1. **My dashboard**: "Needs your attention" lists only this role's tasks, with counts. **Menu** (top-left) opens the officer sidebar.
2. **News / events approval flow**: **Draft → Pending → Published**.
   - The PRO writes and submits; the **VP Internal or President approves** or **returns it with remarks**.
   - Editing a published post sends it **back to Pending** (C14). The PRO can post past events (C20) and set the news date (C24).
3. **Requests**: PRO puts a request under review → VP/President **approves or rejects** (reason required) → PRO marks it **completed**.
4. **Financial reports** (Treasurer submits, **only the President publishes**): a liquidation report with every
   **receipt line and sales line**, the totals and the **₱1,000,000 annual budget** with what's left (computed).
5. **Resolutions**: the Secretary uploads the **photo and the signed PDF**; the President publishes.
6. **Officer role requests**: a user asked to be PRO at registration; the President approves or rejects.

**DEFENSE NOTE:** Status changes are checked **inside the UPDATE**, e.g.
`UPDATE ... SET status = 'approved' WHERE id = ? AND status = 'under_review'`.
If `affectedRows` is 0, the move was illegal or already done (for example after a double click), and nothing changes.

---

## 6. Demo: Officer of the Day (Member 3, 1:30) ★ new

**Show (President window → Menu → Duty):**

1. **Schedule and code**: who is on duty each weekday, and the **office code**. The President can type their own
   code or generate a random one. The old code stops working immediately.
2. **Office check-in** (any officer): enter the office code **and their password** → **Time In**. Later → **Time Out**.
   More than 15 minutes after the start time → marked **late**.
3. **Office Now**: who is in the office right now, who has left, and who is scheduled but **not in yet**.
4. **Officer Performance**: attendance rate, late count, duties per month and a comparison of all officers,
   with **bar charts drawn with plain CSS**. Filter by officer and period (this school year, last month, a custom range).

**DEFENSE NOTE:** Times come from the **database clock** (`NOW()`, `CURDATE()`), never from the browser, so
they can't be faked. Duty or visit is decided on the server from the schedule. A double click can't create two
time-ins (`INSERT ... SELECT ... WHERE NOT EXISTS`). This replaces a biometric scanner with **no extra packages**.

---

## 7. Security and "what if it goes wrong" (Member 1, 1:00)

Show **two or three** of these live; the rest are on the slide:

| Try this | What happens |
|---|---|
| Open `/manage/items` while logged out | Redirected to **Login** |
| Student types `/manage/financial-reports` | **403 Forbidden** |
| Student opens another student's request `/transactions/1` | **404 Not found** (ownership is in the SQL) |
| Submit a form with empty fields | **422**: error list beside the form, typed values kept |
| Book an appointment on a closed day or outside 8 AM – 5 PM | **422** with a clear message |
| Register for the same event twice | Refused by the route **and** the database `UNIQUE` key |
| Upload a text file renamed to `.png` | Rejected: "not a real JPG, PNG or WebP image" |
| Register with a Gmail address | Refused: must end in `@my.cspc.edu.ph` |
| A server error | A neutral "Something went wrong" page; no stack trace or SQL shown |

**Also:** passwords hashed with **bcrypt (cost 12)**, the session ID is **regenerated at login and logout**,
the cookie is `httpOnly` and `sameSite=lax`, every query uses `?` placeholders (no SQL injection), every
value in a page is escaped with `<%= %>` (no script injection), and every change is a **POST** followed by
**303 redirect** (Post/Redirect/Get), so refreshing never submits twice.

---

## 8. Teamwork, GitHub and AI use, closing (Member 1, 0:30)

- **GitHub:** one branch per feature (`feat/event-photos`, `feat/office-duty`, `feat/services-booking`, …),
  Conventional Commits, and pull requests reviewed by a teammate.
- **Documentation:** `docs/requirements.md`, `docs/decisions.md` (decisions C1–C27 with reasons), `docs/ai-log.md`.
- **AI use:** we used Claude Code as an assistant. Every AI-assisted commit says so (`Assisted-by:`),
  the AI log lists what it produced and what **we** tested or changed, and we can explain every line.
- **Data privacy (RA 10173):** we store only what a screen needs: no birthdate, address or phone.
  Anonymous concerns have no user link at all.

**Closing line:** "One place for the SSC: students always know the status, and every officer sees exactly their own work. Thank you!"

---

## Possible questions (study these)

**Why no React or Bootstrap?**
The course boundary is the CCIT 106 handout. Everything is server-rendered EJS and plain CSS, and the
lightbox, menus and charts work **without JavaScript**.

**Why is multer used if file uploads were deferred?**
The team approved it on purpose (decision C13) because photos, signed PDFs and receipts are central to the SSC.
It is wrapped with safety rules: type allow-list, size limits, first-byte check, server-chosen names, and only after the role check.

**How do you stop a student from seeing another student's data?**
The owner check is inside the query (`WHERE id = ? AND user_id = ?`). A different user simply gets no row → 404.

**What stops the PRO from publishing their own post?**
The approve route is mounted for VP Internal and President only, and the UPDATE only works when the status is `pending`.

**How is the remaining budget calculated?**
In the SELECT: budget minus the sum of expense lines. It's never stored, so it can't go stale.

**What if two people book the same time?**
Decision C11: there are no fixed slots. The calendar shows how many are booked, and an officer reviews each request.

**How does check-in stop someone timing in for a friend?**
Time In needs the office code shown only in the office **and** the officer's own password, and the officer
is always the logged-in user (`req.user.id`), never a form field.

**What would you add in Round 2?**
CSRF tokens, helmet and rate limiting (Week 12), e-mail notifications (Week 13), automated tests (Weeks 14–15), and deployment (Week 16).
