# Demo accounts

Every account below is created by `npm run db:reset` (`database/seed.js`).

**Password:** all accounts use the same password, the value of `SEED_PASSWORD` in your `.env` file.
It is never written in the repository (CLAUDE.md §6). Do not add it here, and never show `.env` on screen.

> These are demo accounts. The SSC officers' names and e-mails are the real SY 2026–2027 officers (C15), but
> their student numbers are placeholders. Two accounts use team members' own school e-mails, so the sign-in
> code (C92) reaches a real mailbox: the SASO head is Carl Anthony Acbang (`caacbang@my.cspc.edu.ph`) and the
> SSC President's login is `jodelatorre@my.cspc.edu.ph`. Everyone else is fake.

## SASO and the system

| Account | Role | Use it to |
|---|---|---|
| `caacbang@my.cspc.edu.ph` (Carl Anthony Acbang) | SASO head (`saso_admin`) | Final approvals (accreditation, activities, financial reports, budgets, post-activity reports), suspend an organization, lift a violation, venues, deadline, ranking |
| `saso.staff.demo@cspc.edu.ph` | SASO staff (`saso_moderator`) | Review and return, tick accreditation documents, record violations, statistics |
| `superadmin.demo@cspc.edu.ph` | System administrator (`superadmin`) | SASO accounts, lock and unlock users, the audit log (no organization records) |

## Supreme Student Council (SSC)

| Account | Name | Position | Use it to |
|---|---|---|---|
| `jodelatorre@my.cspc.edu.ph` | Jester Carl SJ. Sumpay | President | Approve everything in the SSC, members, duty schedule, budget proposal, send reports to SASO |
| `raabonal@my.cspc.edu.ph` | Ralph Joe Francis Abonal | VP for Internal Affairs | Approve announcements and events, transactions |
| `jemartinez@my.cspc.edu.ph` | Jessil Martinez | Member (VP External in the directory) | Student features |
| `matulabot@my.cspc.edu.ph` | Ma. Lourdes Tulabot | Secretary | Resolutions and documents |
| `rjsernal@my.cspc.edu.ph` | Rj Patrick Sernal | Treasurer | Financial reports, budget lines, dues |
| `krgospe@my.cspc.edu.ph` | Krystine Gospe | Member (Auditor in the directory) | Student features (make them Auditor on the Members page to try C69) |
| `casalvadora@my.cspc.edu.ph` | Camille Salvadora | PRO | Announcements, events, concerns |
| `luronquillo@my.cspc.edu.ph` | Luke Ronquillo | Property Custodian | Items and the borrowing desk |

## Other councils (fake demo accounts)

| Account | Name | Organization and position | Use it to |
|---|---|---|---|
| `mika.delapena@my.cspc.edu.ph` | Mika Dela Peña | CCS-CSC Governor (President) | Accreditation uploads, members, Violations page, budget, a second organization |
| `rafael.odicta@my.cspc.edu.ph` | Rafael Odicta | CCS-CSC Treasurer | Financial reports and dues of another organization (₱75 fee) |
| `joshua.tan@my.cspc.edu.ph` | Joshua Tan | CTDE-SC President | An accreditation waiting for SASO |

## Students

| Account | Name | Memberships | Use it to |
|---|---|---|---|
| `paolo.reyes@my.cspc.edu.ph` | Paolo Reyes | SSC and CCS-CSC member | Register for events, attendance code, certificate, evaluation; one student in two organizations |
| `aisha.mamalinta@my.cspc.edu.ph` | Aisha Mamalinta | CCS-CSC request waiting | Concerns, transactions, a pending membership |
| `liza.ramos@my.cspc.edu.ph` | Liza Ramos | SSC request waiting | Join requests, item borrowing |

## Notes

- The CTHBM-CSC officers in its directory (C71) are **directory entries only**: they have no login accounts.
- New students can also register at `/register` with an `@my.cspc.edu.ph` e-mail.
- If you ever need the password written down for a demo, keep it on paper or in a password manager, not in a
  file inside this project folder.
