# Defect log (W14) — Round 2

One row per defect, newest at the bottom. **Severity:** Critical (data of another user or organization exposed,
or data lost) · Major (a workflow cannot be finished) · Minor (works, but wrong or confusing) · Cosmetic.
A defect is **Closed** only when the fix is merged **and** a test (manual case or automated) proves it.

The first rows are defects found while building Round 2 with Claude Code (see `docs/ai-log.md`). Testers add
their own rows below.

| ID | Date | Found by / how | Where | What happened | Severity | Cause | Fix | Test that proves it | Status |
|---|---|---|---|---|---|---|---|---|---|
| D-01 | 2026-11-20 | Code review (R1) | office duty, nav, sidebar | Any account that was not a student (SASO, superadmin) counted as an SSC officer | Critical | The check was "role is not student" | Positions come from `org_members` (C28) | access.test.js "SSC services need an SSC position" | Closed |
| D-02 | 2026-11-20 | `node --check` (R2) | login | The return-to-page check did not even compile | Major | Regular expression lost its backslashes when written through the shell | Rewritten in the editor | security.test.js "returns to the page they asked for" | Closed |
| D-03 | 2026-11-20 | Code review (R3) | SASO checklist | Saving the checklist reset the "received on" date of documents already ticked | Minor | Every line was updated on every save | Only changed lines are updated | TC-D7 | Closed |
| D-04 | 2026-11-20 | Accessibility script (R5) | financial report sheet | The page had no `<h1>` | Minor | The title was a paragraph | Heading element | accessibility script | Closed |
| D-05 | 2026-11-20 | Visual check (R5) | registration, organizations | Some Round 2 boxes had no colours | Cosmetic | CSS used Palette A variables the dark theme does not define | Theme variables | TC-B1 (look) | Closed |
| D-06 | 2026-11-20 | Test design (R6) | `database/seed.js` | The seed always rebuilt `ssc_db`, even when `DB_NAME` named another database, so tests would have wiped the demo data | Critical | `schema.sql` names `ssc_db` and the seed ran it as is | The seed puts `DB_NAME` into the schema (C38) | Demo data unchanged after `npm test` (checked) | Closed |
| D-07 | 2026-11-21 | Automated test (R6) | tests | A test passed or failed depending on which test file ran first | Minor | Shared database between test files | Every test file rebuilds the test database | `npm test` twice in a row | Closed |
| D-08 | 2026-11-21 | Mutation check (R6) | tests | Two rules were not really tested: "members are not officers" in `loadUser`, and the SQL guard against giving the "president" position | Minor | The route checks in front of them hid the missing tests | Added a switcher test for a member of two organizations and a direct `setPosition` test | `npm run test:mutation`: 13 of 13 killed | Closed |
| D-09 | 2026-11-22 | Code review (F1) | event form | A `return renderForm(...)` that now returns a promise would have let a database error escape the route's `try/catch` | Major | `renderForm` became async to load the venue list | `return await renderForm(...)` | compliance.test.js venue 422 cases | Closed |
