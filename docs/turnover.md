# Turnover note (W16)

For whoever maintains or continues this system after the CCIT 106 team (the next team, or the CSPC IT office).

**Deployed URL:** _to be filled in by the team (docs/deployment.md)_
**Repository:** this GitHub repository, branch `main`. **Licence:** MIT.
**Client contact:** the Student Affairs and Services Office (SASO).

## 1. What it is, in one paragraph
A server-rendered Express + EJS + MySQL app. SASO oversees student organizations; each organization manages its
own content and members; the SSC also runs campus services for every student. `README.md` explains how to run
it; `docs/decisions.md` explains **why** it is built this way — read C28–C39 first.

## 2. The five rules that keep it safe (do not break them)
1. **Every officer query has `AND org_id = ?`** with `req.org.id` (the active organization, checked in
   `middleware/auth.js` on every request). A record of another organization must be a 404 (C28, C34).
2. **Positions come from `org_members`**, never from a form or `users.role` (C28).
3. **Every POST form has the hidden `_csrf` field** (C36). A new form without it is refused with 403.
4. **SASO's two steps:** a moderator endorses, only the SASO head approves; the superadmin never touches
   organization records (C32, C35).
5. **All SQL lives in `models/`** with `?` placeholders; every user value in a view uses `<%= %>`.

`npm test` checks these; `npm run test:mutation` checks that the tests themselves would notice a break.

## 3. Accounts and secrets
- The first superadmin comes from the seed; it creates the SASO accounts. Hand the superadmin password over in
  person and change it at once (*there is no password change page yet — see Known issues*).
- Secrets live only in environment variables (`.env` locally, the host's settings online): `SESSION_SECRET`,
  `DB_PASSWORD`, `SMTP_PASS`. Changing `SESSION_SECRET` logs everyone out.
- **Never run `npm run db:reset` on the live database** once real people use it: it deletes everything.

## 4. Regular tasks
| When | What |
|---|---|
| Start of every school year (June) | Memberships are per school year: organizations re-apply for accreditation; SASO assigns the Presidents; Presidents approve their members again |
| Monthly | `npm audit --omit=dev`; update a package only after reading its changelog, then run `npm test` |
| When SASO changes a rule | Record it in `docs/decisions.md` first, then change the code and the tests |
| Backups | Export the database regularly (host's backup or `mysqldump`). Uploaded files in `public/uploads/` need their own backup |

## 5. Known issues and unfinished work
| Item | Notes |
|---|---|
| SASO interview | Every SASO rule is a proposal until confirmed (`docs/saso-interview.md`, C30, C35) |
| Password reset needs e-mail | Built (C42); it only works once the SMTP settings are filled in |
| Uploaded files on free hosts | Many hosts erase files on redeploy; photos would disappear |
| Login limiter in memory | Fine for one server; several servers would need a shared store (C39) |
| CLAUDE.md §8a vs the stylesheet | §8a describes the light "Palette A"; `style.css` uses a dark navy theme. The team must decide which is the official design and update the other |
| Features F1–F3 (C33) | Built (C40–C44) with **defaults to confirm with SASO**. Not built: the installable phone app (#23, team decision) and organization logos on the directory (needs an upload for Presidents) |
| Nodemon warnings | `npm audit` (dev only) shows 2 moderate findings in nodemon; it is never deployed |

## 6. Where to look when something breaks
- **"Something went wrong" with a reference:** search the server log for `[error <reference>]`; the stack is there.
- **E-mail not arriving:** the log shows `[mail] failed to send …` or `not configured`.
- **Someone sees the wrong organization:** check `loadUser` in `middleware/auth.js` and the model's `org_id` filter;
  add a test in `tests/access.test.js` before fixing.
