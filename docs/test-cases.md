# Manual test cases (W14) — Round 2

Run on a fresh demo database (`npm run db:reset`). Every demo account uses the `SEED_PASSWORD` from `.env`.
Write **Pass / Fail**, the tester's name and the date in the last column. A failure goes to `docs/defect-log.md`.
The automated suite (`npm test`) covers many of these too; the column **Auto** names the test file.

**Accounts used:** SSC President `jodelatorre@`, SSC VP Internal `raabonal@`, SSC PRO `casalvadora@`,
CCS-SC President `mika.delapena@`, CCS-SC Treasurer `rafael.odicta@`, CTDE-SC President `joshua.tan@`, member `paolo.reyes@`,
student `aisha.mamalinta@` (all `@my.cspc.edu.ph`); SASO staff `saso.staff.demo@`, SASO head `caacbang@my.cspc.edu.ph`,
superadmin `superadmin.demo@` (all `@cspc.edu.ph`).

## A. Accounts and login

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-A1 | Register with an `@gmail.com` e-mail | 422, "Must end in @my.cspc.edu.ph", typed values kept | – | |
| TC-A2 | Register without ticking the privacy box | 422, privacy message | – | |
| TC-A3 | Log in with a wrong password, then with an unknown e-mail | The same "Incorrect e-mail or password." both times | security | |
| TC-A4 | Wrong password 5 times, then the right one | 6th try: "Too many tries. Please wait …" (429) | security, unit | |
| TC-A5 | Open `/manage/members` logged out, then log in as the SSC President | Back on `/manage/members` after login | security | |
| TC-A6 | Superadmin locks the member account while the member is logged in elsewhere | The member's next click goes to the login page; they cannot log in | security | |

## B. Organizations and membership

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-B1 | Logged out, open Organizations, search "CCS", filter "Academic" | CCS-SC shown | – | |
| TC-B2 | Type `/orgs/<id of an organization SASO set to pending>` | 404 | access | |
| TC-B3 | Student asks to join the SSC twice | First: "Request sent"; second: "You already have … this school year" | workflows | |
| TC-B4 | SSC President approves the request, then presses Back and approves again | First: approved; second: 404 | workflows | |
| TC-B5 | SSC President gives a member the position "Treasurer" | Position saved; the member now sees Financial reports | – | |
| TC-B6 | In the browser's developer tools change the position value to `president` and save | "Choose a position from the list."; nothing changes | workflows | |
| TC-B7 | Remove a member: click Remove, then "Yes, remove" | Asks first; then removed | – | |
| TC-B8 | Paolo (SSC member + CCS-SC member) is made President of a new organization | Sidebar shows "Working in"; switching changes the officer pages | – | |

## C. Organization-scoped access (another organization's record)

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-C1 | As CCS-SC Treasurer, type `/manage/financial-reports/<an SSC report id>` | 404 | access | |
| TC-C2 | As CCS-SC President, type `/manage/events/<an SSC event id>` | 404 | access | |
| TC-C3 | As CCS-SC President, open `/manage/concerns` and `/office/check-in` | 403 (SSC services only) | access | |
| TC-C4 | As SSC President, send the switcher form with CCS-SC's id (developer tools) | 403 | access | |

## D. SASO review

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-D1 | SSC VP approves "Campus Clean-up Drive" | "Approved and sent to SASO"; status "With SASO"; not on the public Events page | workflows | |
| TC-D2 | SASO head opens it before a moderator checks it | "Not checked by a SASO moderator yet. You can still decide now." and the Approve button (C74) | workflows | |
| TC-D3 | SASO head approves it without an endorsement | Published; visible on the public Events page | workflows | |
| TC-D3b | Student registers choosing CCS-CSC, *Join as* Treasurer; the CCS-CSC Governor opens *Members* | Pending row, *Approve as* preselected "Treasurer", note "Asked to be Treasurer"; after approval the student is Treasurer (C74) | officer-request | |
| TC-D3c | Same, but *Join as* is changed to "president" in the browser's developer tools | 422 "Choose a position from the list."; no account created | officer-request | |
| TC-D4 | SASO staff returns "Web Development Workshop" with empty remarks, then with remarks | 422 first; then a draft with "SASO: …" remarks the CCS-SC President can read | workflows | |
| TC-D5 | SSC President presses "Send to SASO" on a pending financial report | Status "With SASO"; SASO acknowledges → published | workflows | |
| TC-D6 | CTDE-SC accreditation: staff takes it for review; head tries to approve | Approve not possible until all six documents are ticked | workflows | |
| TC-D7 | Staff ticks all six; head approves | Approved for this school year | workflows | |
| TC-D8 | Superadmin types `/saso` | 403 (the superadmin never reviews records) | access | |

## E. Security

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-E1 | Open any form, delete the hidden `_csrf` field in developer tools, submit | 403 "This form has expired …" | security | |
| TC-E2 | Leave a form open, log out in another tab, submit the form | 403 form expired (no data changed) | – | |
| TC-E3 | Check the response headers of `/` (developer tools → Network) | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`; no `X-Powered-By` | security | |
| TC-E4 | Paste a 200 KB text into the login e-mail field | Error page with a short reference id, no technical details | security | |
| TC-E5 | Superadmin → Audit log | Logins, failed logins (without e-mails), SASO decisions, account changes | – | |

## F. E-mail and accessibility

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-F1 | Without SMTP settings, approve a membership | The server log says `[mail] not configured, would send to …` | – | |
| TC-F2 | Set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1`, restart, approve a membership | The approval still works; the log says `[mail] failed to send …` | – | |
| TC-F3 | Do TC-B3, TC-B4 and TC-D3 with the keyboard only | Every step reachable; the gold focus ring always visible | – | |
| TC-F4 | Zoom to 200%; make the window 320 px wide | No sideways scrolling except inside tables | – | |

## G. F1 features

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-G1 | Logged out, open Events → *Calendar view*; go to next and previous month; filter by CCS-SC | Month grid with event titles and organization; filters kept when changing month; on a phone, a list | features | |
| TC-G2 | Type `/calendar?month=2026-13` | This month is shown (no error) | features | |
| TC-G3 | SSC President approves Liza's request; log in as Liza | Bell shows 1; Notifications lists "Your request to join SSC was approved" | features | |
| TC-G4 | Liza → *Mark all as read* | The number disappears | features | |
| TC-G5 | Paolo → My profile → *Download my data* | `my-data.json` with his memberships; no password anywhere | features | |
| TC-G6 | Change password with a wrong current password; then correctly | 422 "not correct"; then success, another browser logged in as the same user is logged out | features | |
| TC-G7 | CCS-SC President: new event at the Gymnasium on the Leadership Training Seminar's date, 10:00–13:00 | 422 "Gymnasium is already booked … Leadership Training Seminar (SSC)" | compliance | |
| TC-G8 | The same, 13:00–15:00; then an off-campus venue at 09:00 | Both saved | compliance | |
| TC-G9 | CCS-SC President opens "Freshmen Coding Orientation" (10 days ago) → file the report with attendance "many" | 422, typed text kept; with a number: completed | compliance | |
| TC-G10 | SASO staff → Compliance; CCS-SC President → Menu → Compliance | SASO: every council, CCS-SC first with "1 overdue"; President: own organization only | compliance | |
| TC-G11 | CCS-SC President → Members → year 2025-2026; back to this year → Carry over 2025-2026 members | Past year read-only; carry over adds the missing members once | compliance | |

## J. SASO gap features (C55–C60)

| ID | Steps | Expected | Auto | Result |
|---|---|---|---|---|
| TC-J1 | Logged out, open SSC News; then log in as Paolo (SSC member) | Logged out: "Members meeting: officer reports" is not listed. Paolo: listed, with a "Members only" tag | announcement-audience | |
| TC-J2 | Log in as Aisha (not an SSC member) and type the members-only post's address `/announcements/<id>` | 404 page | announcement-audience | |
| TC-J3 | SSC PRO → New announcement; change the audience value to `everyone` with the browser's developer tools and save | 422 "Choose who can read this post", nothing saved | announcement-audience | |
| TC-J4 | SSC PRO → New announcement with *Publish on* = tomorrow 09:00 → send; SSC President approves; open SSC News logged out | Officer page says "Scheduled … hidden from students until then"; News does not list it; its address is 404 | scheduled-publishing | |
| TC-J5 | The same with *Publish on* = yesterday | 422 "must be in the future" | scheduled-publishing | |
| TC-J6 | SSC VP returns "Call for student volunteers" with "add the date"; PRO sends it again; VP returns it with "add the venue" | The post's page shows *Review history* with both remarks, oldest first | review-history | |
| TC-J7 | CCS-SC President types `/manage/announcements/<that id>` | 404; no remarks shown | review-history | |
| TC-J8 | SASO staff returns an activity proposal with remarks; the organization's President opens the event | *Review history* shows "SASO: returned" with the remarks | review-history | |
| TC-J9 | SASO staff opens the SASO office page | *Inbox* lists the waiting activity proposal, accreditation, reports and pending organizations, oldest first, each with days waiting and a link | saso-inbox | |
| TC-J10 | Inbox: Type = Activity proposal, Organization = CCS-SC; then search `zzzz` | Only CCS-SC proposals; then "Nothing waiting matches these filters." | saso-inbox | |
| TC-J11 | Type `/saso?type=passwords&org=abc` | The whole inbox (unknown filters ignored), no error | saso-inbox | |
| TC-J12 | Log in as Aisha and type `/saso` | 403 | saso-inbox | |
| TC-J13 | CCS-SC President → a pending event → *Co-hosts and partners*: choose CCS-SC itself; then CTDE-SC twice | 422 "cannot invite itself"; CTDE-SC invited once; the second time 422 "already a partner" | cohost-events | |
| TC-J14 | CCS-SC President → *Approve and send to SASO* while CTDE-SC has not answered | Stays pending; message "1 invited organization has not answered yet" | cohost-events | |
| TC-J15 | CTDE-SC President types `/manage/events/<that id>/edit` | 404 | cohost-events | |
| TC-J16 | CTDE-SC President → Menu → *Co-hosted events* → Accept; open the event | Registrations table; the lead can now send it to SASO | cohost-events | |
| TC-J17 | After SASO approves it, open the public event page and CTDE-SC's events page | "CCS-SC x CTDE-SC" under the title; listed on CTDE-SC's events | cohost-events | |
| TC-J18 | SASO staff endorses an activity; SASO head approves it; the organization's President → event → *Activity permit* | Permit no. `AP-<year>-0001`; *Download PDF* gives a PDF; browser Print shows only the permit | activity-permit | |
| TC-J19 | Aisha types `/events/<that id>/permit`; a CTDE-SC officer does the same | 404 for both | activity-permit | |
| TC-J20 | The President types `/events/<a pending event id>/permit` | 404 (not approved by SASO) | activity-permit | |
| TC-J21 | An activity with an accepted co-host reaches SASO; the SASO head presses *Approve* before anyone verified the co-host | Refused: "Verify or reject the 1 co-host / partner first."; still with SASO | cohost-events | |
| TC-J22 | SASO staff → the activity → *Reject* a partner with empty remarks; then with remarks; *Verify* the other | 422 first; then the partner page shows "Rejected by SASO" with the remarks | cohost-events | |
| TC-J23 | CCS-SC President types `/saso/reviews/events/<id>/partners/<pid>/verify` in a form post | 403 | cohost-events | |
| TC-J24 | After approval: public event page, the permit, and the rejected council's *Co-hosted events* | Only verified partners named; the permit shows the conditions, the validity line and "SASO Administrator"; the rejected council gets 404 on the registrations | cohost-events, activity-permit | |
