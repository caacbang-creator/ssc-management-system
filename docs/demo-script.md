# DAGITAB: Showcase Script

**Speakers:** John Louis → Alby → Carl · **Total time:** about 15 minutes

- **Plain text** is what you say. **[Brackets]** are what you click.
- ★ marks the parts Carl must stress: they are what makes the system strong.

**Set up before you start:**

| Window | Account | Who uses it |
|---|---|---|
| Normal window | Not logged in | John Louis |
| Incognito window | Student: `paolo.reyes@my.cspc.edu.ph` | Alby, then Carl |
| Second browser | President: `jodelatorre@my.cspc.edu.ph` | Carl |

Password for every account: the `SEED_PASSWORD` in `.env`. Never show `.env` on screen.

---

## Part 1: John Louis (about 4 minutes)

### Introduction

"Good morning, everyone. We are **[team name]**, and this is our Campus System for CCIT 106.

Our Supreme Student Council does a lot every day: posting news, running events, answering student concerns,
signing clearances, lending equipment and reporting how money was spent. Today most of that happens through
Facebook posts, paper forms and chat messages. Things get buried, students don't know what happened to their
requests, and officers repeat the same work.

So we built one place for all of it."

### The name: DAGITAB

[Point to the logo in the top-left corner]

"We call it **DAGITAB**. *Dagitab* is the Filipino word for a **spark**. That's why our logo is a lightning
bolt with a small star. We want this system to be the spark that connects students and their student council.
Under the name you can see who it belongs to: **CSPC Supreme Student Council**."

> If your team chose the name for a different reason, change this line.

### Home page

[Open http://localhost:3000]

"This is the home page. Anyone can open it, even without logging in.
- At the top is the menu: Home, About, News, Events, Concerns, Services and Documents.
- The newest news and upcoming events show first, so students see what matters without searching.
- The cards below take students straight to the main services."

[Scroll slowly, then click **About**]

"On About, students see the council's mission, vision and goals, and the real SY 2026–2027 officers with
their photos. Students know exactly who their leaders are."

### News

[Click **News**, then open one post]

"This is News. Every post has a date and its own photo gallery.

[Click a photo]

Clicking a photo opens it large. This works **without any JavaScript**, only HTML and CSS, which is what our
course taught us.

Students only ever see **published** news. A post goes through approval first. Alby will show you how."

### Events

[Click **Events**]

"These are the SSC events. Upcoming events come first, and past events stay as a record with photos and
videos of what happened. Alby, over to you."

---

## Part 2: Alby (about 4 minutes)

### Events: registering and how events get posted

[Switch to the **student** window. Open an upcoming event]

"I'm logged in as a student. This event page shows the date, place, details and photos.

[Click **Register**]

I'm registered. If I click again, the system says I'm **already registered**. Even if someone tries to cheat,
the database itself refuses a second registration for the same student.

Behind the scenes, an event goes through steps:
1. The **PRO** writes the event and uploads photos and videos.
2. The **VP Internal or the President approves** it, or sends it back with remarks.
3. Only then does it appear here.

That way, nothing reaches students without a second pair of eyes."

### Services

[Click **Services**]

"Services has three separate services, each with its own simple form.

**Clearance appointment:**

[Click **Clearance appointment**]

You get a calendar. Each day shows the **Officer of the Day**, the officer on duty in the SSC office.
- Weekends with no officer are **Closed**.
- Past days are **Past**.
- Open days can be picked.

[Click an open day]

Now I see who will be there, their photo and their time. I enter my time and reason and send the request.

**Borrow an item:**

[Go back, click **Borrow an item**]

This is a catalog with photos. Each item shows **Available**, **Not available** or **All out on loan**, and how
many are in the office.

[Click **Borrow** on an item]

I choose how many and the pick-up and return dates. The **Property Custodian** hands it over and keeps a
borrowing log, so the SSC always knows who has what.

**SSC appointment** works like clearance, for meeting the council.

[Open **My requests**, then one request]

Every request has a tracker: **Sent → Being reviewed → Approved → Completed**. I can cancel while it's still
waiting."

### Documents

[Click **Documents**]

"Documents is where the SSC is **transparent**.
- **Financial reports** list every receipt and every sale, the total, and how much of the yearly ₱1,000,000
  budget is left. The system adds up the totals itself, so nobody can type a wrong total.
- **Resolutions** show the signed document. You can **preview the PDF** or download it.

Each one is written by the Treasurer or the Secretary, but **only the President can publish it**.
Carl, over to you."

---

## Part 3: Carl (about 5 minutes) ★

### Logging in ★

[In the **normal** window, click **Log in**]

"Some things need you to know **who** you are. That's what logging in is for.

- ★ **Only CSPC students can join.** Registration needs an e-mail ending in **@my.cspc.edu.ph**.
  [If there's time: try a Gmail address on **Join now** and show it is refused.]
- ★ **Passwords are never stored as they are typed.** They are scrambled with **bcrypt**, so even we can't read
  them.
- ★ **If you're not logged in, you can't get in.** [Type `localhost:3000/concerns/new` while logged out]
  You're sent straight to the login page.

[Log in as the student]

Once I'm logged in, the system remembers me with a secure session, and I land on **my own dashboard**:
my requests, my events, my concerns. Nobody else's."

### Concerns: the heart of the system ★

[Click **Concerns** → **Submit a concern**]

"Now the part we're proudest of. **Concerns are the bread and butter of DAGITAB.**

The whole point of a student council is to **listen to students**. Here a student writes a subject and a
message about their concern, like slow lines at the registrar or a broken classroom fan.

- ★ **You can stay anonymous.** [Point to the anonymous checkbox] If I tick this, my name is **not saved at
  all**, not just hidden. Students can speak up without fear.

[Submit]

- ★ **Every concern gets a reference number**, like **C-2026-0001**.
- ★ **Anyone can track it with that number.** [Open the tracking page and enter the number] The tracking page
  shows **only the status and the SSC's response**, never the message or the student's name. That protects
  privacy.

[Switch to the **President** window → **Menu** → **Concerns**]

On the officer side, the **PRO, VP Internal and President** see every concern and move it forward:

**Submitted → Under review → Responded → Resolved**

[Open the new concern, start the review, then type a response and save]

- ★ A concern **cannot be marked Responded without an actual written response**. The system refuses it.
- ★ Concerns are **never deleted**, so there's always a record of what students raised and how the SSC
  answered.

[Back in the student window, refresh **My concerns**]

The student sees the answer right away. **No more messages lost in a chat.**"

### The roles of CSPC officers ★

[Stay in the **President** window. Show **My dashboard** and open the **Menu**]

"Every officer logs in to the same system but sees **only their own job**. Each dashboard shows
**Needs your attention**, the tasks waiting for that role.

| Role | What they do in DAGITAB |
|---|---|
| **Student** | Reads news and events, registers, sends concerns, books services |
| **PRO** | Writes news and events, uploads photos and videos, handles requests and concerns |
| **VP Internal** | **Approves** news, events and requests |
| **Treasurer** | Writes financial reports line by line, sets the annual budget |
| **Secretary** | Uploads resolutions with the signed PDF, writes documents |
| **Property Custodian** | Item photos, availability and the borrowing log |
| **President** | **Publishes** reports and resolutions, approves officer roles, runs the duty schedule |

- ★ **Roles are checked by the server, not just hidden.** [In the **student** window, type
  `localhost:3000/manage/financial-reports`] A student who types an officer's address gets
  **403 Forbidden**.
- ★ **Students only see their own records.** If a student opens another student's request, the system answers
  **Not found**, because the check is built into the database query itself.
- ★ **Nobody approves their own work.** The PRO writes and the VP approves. The Treasurer writes and the
  President publishes.

One more officer feature: **Office check-in**. [Click **Office check-in** in the Menu] Officers time in with
the office code and their password. The President sees **who's in the office right now** and each officer's
**attendance and late record**. It replaces a biometric scanner with **no extra equipment**."

### Closing ★

"So that's **DAGITAB**:
- one place for news, events, services, documents and concerns;
- every student hears back;
- every officer sees exactly their own work;
- everything is checked by the server and kept on record.

We built it only with what CCIT 106 taught us: Node, Express, EJS and MySQL, with no shortcuts we can't
explain.

Thank you! We're happy to answer your questions."

---

## If something goes wrong during the demo

- **A page won't load:** say "Let me refresh," and check the terminal running `npm run dev`.
- **You're logged out:** log in again in the same window. Sessions last 2 hours.
- **Demo data looks messy:** run `npm run db:reset` **before** the presentation, not during.
- **You get a question you can't answer:** "Good question. Carl, can you take that?" Carl keeps the list of
  likely questions at the end of `docs/presentation.md`.
