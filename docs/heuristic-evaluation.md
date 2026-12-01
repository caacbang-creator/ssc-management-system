# Heuristic evaluation (W13) — Round 2

**System:** CSPC Student Organization Management System (Round 2, SASO client)
**Method:** Nielsen's 10 usability heuristics. Each problem has a severity from 0 to 4:
0 = not a problem, 1 = cosmetic, 2 = minor, 3 = major, 4 = catastrophe.
**Evaluators:** a first pass prepared with Claude Code on 2026-11-20 (see `docs/ai-log.md`).
**Each team member must still do their own pass**, on their own, before the problems are merged into this table.
Nielsen recommends 3–5 evaluators because one person finds only about a third of the problems.

**Pages covered:** public pages, registration, login, the student dashboard, organization pages, officer pages
(members, events, financial reports), the SASO office (queue, accreditation, reviews, registry) and the
superadmin's accounts page.

| # | Heuristic | Problem found | Where | Sev. | Fix | Status |
|---|---|---|---|---|---|---|
| H1 | Visibility of system status | After an organization approved an event, nothing showed that it was waiting for SASO. It looked lost. | manage/events | 3 | New "With SASO" step, status pill and filter; the message says when it will be published | Fixed (R3) |
| H1 | Visibility of system status | A student with a pending membership could not see it anywhere | dashboard, profile | 2 | Dashboard notice "Waiting for approval: YEC"; profile lists memberships with a status pill | Fixed (R2) |
| H2 | Match with the real world | "Publish" on a financial report no longer publishes it (SASO must acknowledge it first) | manage/financial-reports | 3 | Button renamed "Send to SASO"; four steps shown | Fixed (R3) |
| H2 | Match with the real world | Accreditation documents are on paper, but the first design asked for uploads | accreditation | 2 | The checklist records which paper documents arrived (C30, C35) | Fixed (R3) |
| H3 | User control and freedom | An officer of two organizations could not choose which one to work in | sidebar | 3 | "Working in" switcher | Fixed (R2) |
| H3 | User control and freedom | SASO could only approve, not send something back | SASO reviews | 3 | "Return with remarks" on every SASO step; the record becomes a draft again | Fixed (R3) |
| H4 | Consistency and standards | Status words differed ("Pending", "Waiting", "For approval") between modules | status pills | 1 | One shared `status-pill` partial with the same words everywhere | Fixed (R3) |
| H5 | Error prevention | "Remove member" and "Lock account" took effect on one click | members, accounts | 3 | A `<details>` confirm step ("Yes, remove", "Yes, lock") that needs no JavaScript | Fixed (R5) |
| H5 | Error prevention | The SASO head could approve an accreditation with missing documents | SASO accreditation | 3 | The Approve button appears only when all six are ticked; the SQL refuses it too | Fixed (R3) |
| H6 | Recognition rather than recall | The SASO head had to remember which records a moderator had already checked | SASO queue | 2 | A "Checked" column ("Endorsed by …") and separate counts on the SASO home | Fixed (R3) |
| H7 | Flexibility and efficiency | The organization directory had no search | /orgs | 2 | Search by name or acronym and a category filter (a GET form, so it can be bookmarked) | Fixed (R2) |
| H8 | Aesthetic and minimalist design | The SASO home could list everything at once | /saso | 1 | Five numbers only, each linking to its list | Fixed (R3) |
| H9 | Help users recognize, diagnose, recover from errors | A form sent after the session expired failed with no explanation | every POST form | 3 | 403 page: "This form has expired … reload the page and try again" | Fixed (R4) |
| H9 | Help users recognize, diagnose, recover from errors | A server error showed nothing a user could report | 500 page | 2 | The page shows a short reference id that matches the server log | Fixed (R4) |
| H10 | Help and documentation | The registration form did not say what is done with personal data | /register | 3 | Privacy summary beside the consent box, and a full `/privacy` notice | Fixed (R2) |
| H10 | Help and documentation | No user guide for SASO staff | — | 2 | User guide (R7) | Open |

## Still to evaluate with real users (UAT, R7)
- Can a SASO moderator find the next thing to check within 10 seconds of logging in?
- Does an organization President understand "With SASO" without help?
- Is the "Working in" switcher noticed by officers of two organizations?
