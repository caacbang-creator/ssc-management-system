# Accessibility check — WCAG 2.2 level AA (W13) — Round 2

**Date:** 2026-11-20 · prepared with Claude Code; **the manual checks below must be done by a team member**
before the showcase (automated tools find only part of the problems).

## 1. Automated check (all pages, 9 accounts)

A script logged in as a visitor, an SSC President, PRO, Treasurer and Property Custodian, a YEC President,
a SASO moderator, the SASO head and the superadmin, then followed every link: **910 pages**. On each page it
checked:

| Check | WCAG | Result |
|---|---|---|
| `<html lang>` present | 3.1.1 | pass on every page |
| A non-empty, page-specific `<title>` | 2.4.2 | pass |
| Exactly one `<h1>` | 1.3.1 | **1 failure fixed**: the financial report sheet had no `<h1>` (R5) |
| Skip link to `#main` and `<main id="main">` | 2.4.1 | pass |
| Every input, select and textarea has a `<label for>` (or `aria-label`) | 1.3.1, 3.3.2, 4.1.2 | pass |
| Every `<img>` has `alt` (empty for decoration) | 1.1.1 | pass |
| Buttons and links have text | 2.4.4, 4.1.2 | pass. The only links without their own text are the image links of the gallery, which take their name from the image's alt text, and decorative duplicates hidden with `aria-hidden="true" tabindex="-1"` |
| No duplicate `id` on a page | 4.1.1 | pass |
| Table headers have `scope` | 1.3.1 | pass |
| Error lists have `role="alert"` | 4.1.3 | pass |

## 2. Contrast (computed from the colour values in `style.css`)

| Pair | Ratio | Needed |
|---|---|---|
| Body text (white) on a card | 15.6 : 1 | 4.5 : 1 |
| Secondary text on a card | 10.0 : 1 | 4.5 : 1 |
| Links on a card | 9.0 : 1 | 4.5 : 1 |
| Gold eyebrow text on a card | 9.3 : 1 | 4.5 : 1 |
| White on the primary button | 7.0 : 1 | 4.5 : 1 |
| White on the danger button | 5.6 : 1 | 4.5 : 1 |
| Input border on a card (non-text) | 5.0 : 1 | 3 : 1 (1.4.11) |

Status pills always show a word, never colour alone (1.4.1).

## 3. WCAG 2.2 criteria that are new since 2.1

| Criterion | What we did |
|---|---|
| 2.4.11 Focus not obscured | The header is sticky, so `html { scroll-padding-top: 6rem }` keeps a focused field below it (R5) |
| 2.5.7 Dragging movements | Nothing needs dragging (photo order uses Up / Down buttons) |
| 2.5.8 Target size (minimum) | The smallest buttons (`.btn-sm`) are 36 px high; normal buttons 44 px |
| 3.2.6 Consistent help | The privacy notice and contact links are in the same footer on every page |
| 3.3.7 Redundant entry | Forms keep what was typed when they come back with errors (status 422) |
| 3.3.8 Accessible authentication | Login is e-mail + password with paste allowed; no puzzle or memory test |

## 4. Manual checks — to do by a team member

- [ ] Keyboard only: register, log in, join an organization, approve a member, send a report to SASO,
      endorse and approve as SASO, lock an account. Every step reachable with Tab / Enter / Space, focus ring visible.
- [ ] The `<details>` confirm steps ("Remove", "Lock") open with Enter and Space.
- [ ] Screen reader (NVDA on Windows): the status pills, the "Working in" switcher and form errors are read out.
- [ ] Zoom to 200% and a 320 px wide window: no sideways scrolling except inside tables (1.4.4, 1.4.10).
- [ ] Turn on "reduce motion" in Windows: no animation plays.
- [ ] Record the results and any new problem in `docs/defect-log.md` (R6).
