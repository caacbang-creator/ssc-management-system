// SASO's semester report (FR-RPT-01/02). Mounted at /saso/report with sasoStaff (SASO head and moderators, C62).
//   GET /saso/report      printable page
//   GET /saso/report/csv  the same counts as a file (no personal data)
// ?from=YYYY-MM-DD&to=YYYY-MM-DD picks the period; without them, the current semester.
const express = require('express');
const reportModel = require('../models/reportModel');

const router = express.Router();

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// The semester a date falls in (default, to be confirmed with SASO, C43):
// 1st semester June-October, 2nd semester November-March, midyear April-May
function semesterOf(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth();   // 0 = January
  if (m >= 5 && m <= 9) return { label: `1st semester ${y}-${y + 1}`, from: `${y}-06-01`, to: `${y}-10-31` };
  if (m >= 10) return { label: `2nd semester ${y}-${y + 1}`, from: `${y}-11-01`, to: ymd(new Date(y + 1, 3, 0)) };
  if (m <= 2) return { label: `2nd semester ${y - 1}-${y}`, from: `${y - 1}-11-01`, to: ymd(new Date(y, 3, 0)) };
  return { label: `Midyear ${y - 1}-${y}`, from: `${y}-04-01`, to: `${y}-05-31` };
}

// The period asked for, or the current semester; errors when the dates are wrong
function readPeriod(query) {
  const semester = semesterOf();
  if (query.from === undefined && query.to === undefined) return { ...semester, errors: [] };
  const from = String(query.from ?? '');
  const to = String(query.to ?? '');
  const errors = [];
  if (!isValidDate(from) || !isValidDate(to)) errors.push('Enter two valid dates.');
  else if (from > to) errors.push('The start date must be on or before the end date.');
  return errors.length > 0 ? { ...semester, errors } : { label: `${from} to ${to}`, from, to, errors };
}

router.get('/', async (req, res, next) => {
  try {
    const period = readPeriod(req.query);
    const data = await reportModel.summary(period.from, period.to);
    res.status(period.errors.length > 0 ? 422 : 200).render('saso/report', { title: 'Semester report', period, data, errors: period.errors });
  } catch (err) {
    next(err);
  }
});

// A cell for the CSV file: quoted, with quotes doubled, and a leading = + - @ neutralised so a
// spreadsheet never runs it as a formula (CSV injection)
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

router.get('/csv', async (req, res, next) => {
  try {
    const period = readPeriod(req.query);
    if (period.errors.length > 0) return res.status(422).type('text/plain').send(period.errors.join(' '));
    const { orgs, events, reports, perOrg } = await reportModel.summary(period.from, period.to);
    const lines = [
      ['Period', period.from, period.to],
      [],
      ['Organizations', 'Active', 'On probation', 'Pending', 'Inactive'],
      ['', orgs.active, orgs.probation, orgs.pending, orgs.inactive],
      [],
      ['Activities', 'Proposed', 'Approved by SASO', 'Returned by SASO', 'Completed', 'Cancelled', 'Reports overdue now'],
      ['', events.proposed, events.approved, events.returned, events.completed, events.cancelled, events.reports_overdue],
      [],
      ['Financial reports', 'Acknowledged', 'Returned', 'Waiting now'],
      ['', reports.acknowledged, reports.returned, reports.waiting],
      [],
      ['Organization', 'Acronym', 'Activities approved', 'Activities completed', 'Financial reports acknowledged'],
      ...perOrg.map((o) => [o.name, o.acronym, o.events_approved, o.events_completed, o.reports_acknowledged])
    ];
    res.set('Content-Disposition', `attachment; filename="saso-report-${period.from}-to-${period.to}.csv"`);
    res.type('text/csv').send(lines.map((row) => row.map(csvCell).join(',')).join('\r\n'));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.semesterOf = semesterOf;   // for the unit tests
module.exports.csvCell = csvCell;   // shared with the statistics downloads (C70)
