# User acceptance testing (UAT) plan — Week 17

**Goal:** real users from each group finish real tasks on the deployed site, without help, and say whether the
system is acceptable. This is different from our own testing (`docs/test-cases.md`): we watch, we do not help.

## Participants (at least one per role; never use their real data in the system)
| Role | Who (to be arranged by the team) | Account to use |
|---|---|---|
| SASO staff | a SASO staff member | `saso.staff.demo@cspc.edu.ph` |
| SASO head | the SASO head or a delegate | `caacbang@my.cspc.edu.ph` |
| Organization President | the President of a real organization (not one of us) | `mika.delapena@my.cspc.edu.ph` |
| Organization officer | a treasurer or PRO of a real organization | `rafael.odicta@my.cspc.edu.ph` |
| Student | 2–3 students who are not in the team | they register themselves with a test e-mail |

Before starting: explain that the data is fake, that we are testing the **system**, not them, and ask for their
consent to take notes (no recording without written consent; RA 10173).

## Tasks
| ID | Role | Task (read it to them; do not show them where to click) | Success = |
|---|---|---|---|
| U1 | Student | "Create an account as a College of Computer Studies student." | Placed in CCS-CSC as Pending; the Governor is notified to confirm (C105) |
| U2 | Student | "Find out when the Leadership Training Seminar is and register for it." | Registered |
| U3 | Org President | "Approve the student who asked to join, and make another member your Secretary." | Both done |
| U4 | Org officer | "Write a financial report for a coding bootcamp with two receipts, and send it to your President." | Status "With the President" |
| U5 | Org President | "Send that report to SASO." | Status "With SASO" |
| U6 | SASO staff | "Check the report and pass it to the SASO head." | Endorsed |
| U7 | SASO head | "Publish the report." | Published |
| U8 | SASO staff | "CTDE-SC brought all its documents today. Record that." | Six ticked |
| U9 | SASO head | "Accredit CTDE-SC." | CTDE-SC accredited |
| U10 | Student | "You have a problem with the canteen. Tell the SSC without giving your name, and later check if they answered." | Concern sent and tracked |

## What to record per task
Finished without help? (yes / with a hint / no) · time taken · where they hesitated or clicked wrong ·
what they said. After all tasks, ask each person to rate from 1 to 5: easy to use, would use it, trust it with
their organization's records, and one thing to change.

## Results (fill in after the sessions)
| Task | Participants | Finished alone | Average time | Problems seen |
|---|---|---|---|---|
| U1 | | | | |

Every problem becomes a row in `docs/defect-log.md` or a GitHub issue. **Acceptance:** each role finishes its
tasks without help, and nobody rates "trust it" below 3. Record SASO's acceptance (name, date) here.
