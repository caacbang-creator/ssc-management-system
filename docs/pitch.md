# DAGITAB: 10-Minute Pitch

**Goal:** by the last minute, the panel says **"Yes, approve it."**
**Speakers:** Louis → Alby → Dos · **Time:** 10 minutes, with questions after
**Who we are selling to:** SASO (the client) and the panel. Speak to them as **buyers**, not as graders.

- **Plain text** is what you say. **[Brackets]** are what you do.
- ★ is a line you must not skip: it is a reason to say yes.
- Speak in "you" language: *"your staff," "your accreditation season"*, not *"our system has…"*.

---

## The one-sentence pitch (all three of you memorise it)

> **"DAGITAB turns SASO's paper chase into one inbox: every organization, every approval, every document,
> tracked in one place, ready to use this school year."**

---

## Run sheet

| Time | Part | Who | What the panel should feel |
|---|---|---|---|
| 0:00 – 0:20 | The video hook | Louis | "Hey, that's us." |
| 0:20 – 2:30 | The pain and the promise | Louis | "We need this." |
| 2:30 – 6:30 | Live demo: the four reasons to buy | Alby | "It already works." |
| 6:30 – 8:30 | Why it is safe to say yes | Dos | "It's low-risk." |
| 8:30 – 10:00 | The offer and the ask | Dos, then all | "Let's approve it." |

---

## Before you start (15 minutes before)

- [ ] XAMPP: MySQL running. `npm run db:reset` for clean demo data, then `npm run dev`.
- [ ] Browser full screen, zoom 110–125%. **Turn off notifications.** Close every other tab.
- [ ] One window per account, already logged in, so nobody types a password on stage:

| Window | Account | Used by |
|---|---|---|
| Tab 1 | Not logged in: `http://localhost:3000/welcome`, scrolled to the video | Louis |
| Window 2 | **CCS-CSC Governor**: `mika.delapena@my.cspc.edu.ph` | Alby |
| Window 3 | **SASO staff**: `saso.staff.demo@cspc.edu.ph` | Alby |
| Window 4 | **SASO head**: `caacbang@my.cspc.edu.ph` (needs the e-mailed code, so **log in before you start**) | Alby |
| Window 5 | **Student**: `paolo.reyes@my.cspc.edu.ph` | Alby |

- [ ] Password for every demo account: `SEED_PASSWORD` in `.env`. **Never show `.env` on screen.**
- [ ] **Backup:** `Downloads\DAGITAB-promo\DAGITAB-promo-v2.mp4` is open in a video player. If the live demo
      breaks, say *"Let me show you the recorded version"* and play the matching part (times are in Part 2).
- [ ] **Venue clash, rehearse tonight:** as Mika, create an event at a campus venue and send it for approval;
      then try a second event at the **same venue, date and time**. Write down that venue and time for Alby.

---

## Part 1: Louis — the pain and the promise (0:00 – 2:30)

### The hook (0:00 – 0:20)

[Play the video on the About DAGITAB page from 0:00 to 0:16 — "Paper forms. Lost approvals… Meet DAGITAB." Pause on the logo.]

### The pain (0:20 – 1:20)

"Good morning. Quick question for SASO:

**How many folders did you receive during the last accreditation season?**
How many times did an officer ask, *'Ma'am, was our activity proposal approved yet?'*
How many times did two organizations book the same hall on the same day?

Today every one of those is a paper form, a chat message or a walk across campus.
Approvals get lost between offices. Nobody can see where a document is.
And at the end of the semester, someone has to count everything **by hand**."

[Pause for one second. Let it land.]

### The promise (1:20 – 2:30)

"We are Louis, Alby and Dos, and we built **DAGITAB**. *Dagitab* means **spark**.

★ DAGITAB is **one place for every student organization in CSPC**, built for **SASO**:

- **Organizations** submit online: activity proposals, financial reports, accreditation documents.
- **SASO staff** review and return them with remarks; **the SASO head** gives the final approval, in one inbox.
- **Students** join organizations, register for events and get help, from their phones.

We didn't guess what SASO needs. We followed **SASO's own workflow**: staff review, the head approves,
and nothing is published without SASO. Alby will show you, live."

---

## Part 2: Alby — the four reasons to buy (2:30 – 6:30)

> One minute per feature. Click fast and talk about the **benefit**, not the button.
> Backup video times in brackets.

### Reason 1: Approvals that move on their own (2:30 – 3:30) [video 0:16 – 0:34]

[Window 3, SASO staff → `/saso`]
"This is SASO's inbox. Everything waiting for SASO is here: proposals, financial reports, accreditations.
No folders, no chasing."

[Window 4, SASO head → open **"Tech Talk: Careers in IT"** (CCS-CSC), already endorsed by staff → **Approve**]
"Staff already checked this one. The SASO head approves it… **done.**"

[Window 5, Student → `/calendar`, show the Tech Talk]
★ "And it's **already on the campus calendar** for every student. From the officer's draft to published,
every step is recorded with who did it and when."

### Reason 2: Accreditation without the folders (3:30 – 4:30) [video 0:34 – 0:51]

[Window 3, SASO staff → `/saso/accreditations` → open one]
"Each school year, organizations upload all nine required documents to **one checklist**.
Staff tick each one, and anything missing goes back **with remarks**, not a phone call."

[→ `/saso/tracker`]
★ "And this tracker answers the question SASO asks every year: **who still hasn't complied?**
One look, instead of counting folders."

### Reason 3: One calendar, no double bookings (4:30 – 5:30) [video 0:51 – 1:05]

[Window 5 → `/venues`, then Window 2, Mika → new event at the venue and time you rehearsed]
"Every campus venue has its open days and hours. Watch what happens when CCS tries to book a hall
that's already taken…"

[Submit → the "already reserved" message shows]
★ "**Refused**, before anyone prints a letter. Double bookings simply can't happen anymore."

### Reason 4: DAGI, help at any hour (5:30 – 6:30) [video 1:05 – 1:20]

[Window 5, Student → DAGI button → type **"how do I join an organization"**]
"Students ask DAGI instead of lining up at SASO. It answers from **SASO's own FAQ**, which SASO staff edit themselves…"

[Click a follow-up question button]
"…and suggests the next question students usually ask."
★ "Anything it can't answer goes **straight to SASO staff**. Fewer repeated questions at your counter."

"That's four. There's much more, but Dos will tell you why it's **safe** to say yes."

---

## Part 3: Dos — why it is safe to say yes (6:30 – 8:30)

### Everything else, in 30 seconds (6:30 – 7:00) [video 1:20 – 1:38]

"Beyond those four, DAGITAB already includes student dashboards, item borrowing, anonymous concerns, financial reports,
member rosters, elections, notifications and **statistics SASO can download** for its semester report."

### Trust (7:00 – 8:30)

"When you approve a system, you're trusting it with students' data. So here's what protects it:"

★ **"Each organization sees only its own records."** An officer of one organization who types another
organization's address gets *Not found*. We tested exactly that.

★ **"Accounts are protected."** Passwords are hashed with bcrypt, every form has a CSRF token, logins are
rate-limited, and every new account uses **two-step sign-in**: a code sent to the user's e-mail.

★ **"Every decision is on record."** An audit log keeps who approved what, and when, so there are no more
*"who approved this?"* moments.

★ **"It's tested."** More than 650 automated tests run against a separate test database on every change, plus
manual test cases and a defect log.

★ **"It follows the Data Privacy Act."** We only collect what a screen needs: no birthdate, no address, no phone.
There's a privacy notice, and students can download their own data.

---

## Part 4: Dos, then all — the offer and the ask (8:30 – 10:00)

### The offer (8:30 – 9:15)

"So here's what SASO gets **if you approve today**:

1. A system that **already works**: what you just saw is live, not a mock-up.
2. **No licence fee.** It is open source (MIT licence); you only need hosting.
3. A **user guide**, a **turnover note** and **deployment steps**, so CSPC's IT office can run it after us.
4. Start with **one accreditation cycle**. If it doesn't save your staff time, you've lost nothing."

### Before and after (9:15 – 9:40)

[Say it slowly. Each line has a "before" and an "after".]

"Before: folders, follow-ups, double bookings, counting by hand.
After: **one inbox, one checklist, one calendar, one record of every decision.**"

### The ask (9:40 – 10:00)

**Dos:** "So we have one question for SASO…"

**All three, together:**
> **"Will you approve DAGITAB for this school year?"**

[Stop talking. Smile. Wait for the answer. **Don't fill the silence.**]

---

## Answers to likely questions (Q&A)

Keep each answer under 20 seconds: **answer, proof, back to the benefit.**

| They ask | You answer (who) |
|---|---|
| "What if the server goes down?" | "Every action is saved in MySQL, and nothing is lost if a page fails. Users see a safe error page with a reference number, never code. The turnover note explains how to restart it and back it up." (Dos) |
| "Is student data safe?" | "Organizations are separated in every database query, not just hidden in the menu. Passwords are hashed, and everything SASO decides goes in an audit log. We follow RA 10173: we collect only what a screen needs." (Dos) |
| "Who maintains it after you graduate?" | "We prepared a turnover note, a user guide and deployment steps. It's standard Node.js and MySQL, which any IT student or the IT office can run." (Louis) |
| "How much does it cost?" | "No licence fee. It's open source. The only cost is hosting, and a small server is enough." (Louis) |
| "Can advisers log in?" | "Not in this version, on purpose: SASO enters the adviser's name and e-mail. It's on our roadmap if SASO wants it." (Alby) |
| "Does DAGI use AI? Can it give wrong answers?" | "No AI service. DAGI only answers from the FAQ that SASO staff write and can edit, and nothing students type is sent outside. When it isn't sure, it hands the question to SASO staff." (Alby) |
| "What if an organization uploads something inappropriate?" | "Anyone can report it. After three reports it's hidden until the system administrator reviews it. Uploads are checked for file type, and the system names the files itself." (Dos) |
| "Our staff aren't technical." | "The SASO pages are one inbox with Approve and Return buttons. There's a user guide, and DAGI helps too. We can train your staff in one short session." (Alby) |
| "Did you use AI to build it?" | "Yes, as the course allows, and we disclosed it: every AI-assisted commit says so, and our AI log lists each use. We can explain every part; ask us about any screen." (Louis) |
| "Why should we trust a student project?" | "Because you just saw it work, and it's tested: more than 650 automated tests, manual test cases and a defect log. Start with one accreditation cycle and judge it on results." (Dos) |

---

## Delivery tips

- **Rehearse with a timer tonight**, at least twice. If Part 2 runs long, cut Reason 3 and play its video clip.
- **Hand-offs are one sentence.** Louis: *"Alby will show you, live."* Alby: *"Dos will tell you why it's safe to say yes."*
- **Look at the SASO representative**, not the screen, when you say a ★ line.
- **Never apologise for the demo.** If something breaks: *"Let me show you the recorded version,"* and play the backup.
- **Don't read the slides or this script.** Know the ★ lines by heart; the rest can be your own words.
- **Finish on the question, then stay silent.** The first one to speak after the ask loses.
