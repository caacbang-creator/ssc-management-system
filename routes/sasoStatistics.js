// SASO statistics and organization ranking (C70). Mounted in app.js at /saso/statistics for SASO staff
// only (the ranking is never public, C65). Counts only, never personal data.
//   GET /                 statistics per organization          GET /csv          the same as a CSV file
//   GET /ranking          the ranking with its formula          GET /ranking/csv  /ranking/pdf
// ?year=2025-2026 picks another school year (allow-listed format); the default is this one.
const express = require('express');
const statisticsModel = require('../models/statisticsModel');
const { csvCell } = require('./sasoReport');
const { tablePdf } = require('../pdf');

const router = express.Router();

// A school year like 2026-2027 whose second year follows the first; anything else = this year
function readYear(req) {
  const m = /^(\d{4})-(\d{4})$/.exec(String(req.query.year ?? ''));
  return m && Number(m[2]) === Number(m[1]) + 1 ? req.query.year : req.app.locals.schoolYearOf();
}

function percent(value) {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

function sendCsv(res, filename, lines) {
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.type('text/csv').send(lines.map((row) => row.map(csvCell).join(',')).join('\r\n'));
}

router.get('/', async (req, res, next) => {
  try {
    const year = readYear(req);
    const rows = await statisticsModel.perOrganization(year);
    const total = (key) => rows.reduce((n, r) => n + r[key], 0);
    res.render('saso/statistics', {
      title: 'Statistics', year, rows, percent,
      totals: {
        members: total('members'), officers: total('officers'), events: total('events_approved'),
        completed: total('events_completed'), registrations: total('registrations'), checkedIn: total('checked_in')
      }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/csv', async (req, res, next) => {
  try {
    const year = readYear(req);
    const rows = await statisticsModel.perOrganization(year);
    sendCsv(res, `saso-statistics-${year}.csv`, [
      ['School year', year],
      [],
      ['Organization', 'Acronym', 'Members', 'Officers', 'Pending requests', 'Activities approved', 'Activities completed',
        'Registrations', 'Checked in', 'Participation', 'Reported attendance', 'Accreditation', 'Financial reports sent',
        'Overdue post-activity reports', 'Open warnings', 'Open violations'],
      ...rows.map((r) => [r.name, r.acronym, r.members, r.officers, r.pending_members, r.events_approved, r.events_completed,
        r.registrations, r.checked_in, percent(r.participation), r.reported_attendance, r.accreditation_status || 'none',
        r.reports_sent, r.overdue_reports, r.open_warnings, r.open_violations])
    ]);
  } catch (err) {
    next(err);
  }
});

router.get('/ranking', async (req, res, next) => {
  try {
    const year = readYear(req);
    const ranked = statisticsModel.rank(await statisticsModel.perOrganization(year));
    res.render('saso/ranking', { title: 'Organization ranking', year, ranked, max: statisticsModel.MAX, percent });
  } catch (err) {
    next(err);
  }
});

router.get('/ranking/csv', async (req, res, next) => {
  try {
    const year = readYear(req);
    const ranked = statisticsModel.rank(await statisticsModel.perOrganization(year));
    sendCsv(res, `saso-ranking-${year}.csv`, [
      ['School year', year],
      ['Formula', 'Activities 40 + Compliance 40 + Participation 20 = 100'],
      [],
      ['Rank', 'Organization', 'Acronym', 'Activities', 'Compliance', 'Participation', 'Total'],
      ...ranked.map((r) => [r.rank, r.name, r.acronym, r.score.activities, r.score.compliance, r.score.participation, r.score.total])
    ]);
  } catch (err) {
    next(err);
  }
});

router.get('/ranking/pdf', async (req, res, next) => {
  try {
    const year = readYear(req);
    const ranked = statisticsModel.rank(await statisticsModel.perOrganization(year));
    const pdf = tablePdf(
      `Organization ranking, school year ${year}`,
      `CSPC Student Affairs and Services Office. Printed ${req.app.locals.formatDate(new Date())}. For SASO use only.`,
      [['Rank', 40], ['Organization', 80], ['Activities (40)', 430], ['Compliance (40)', 530], ['Participation (20)', 630], ['Total (100)', 740]],
      ranked.map((r) => [r.rank, `${r.acronym} - ${r.name}`, r.score.activities, r.score.compliance, r.score.participation, r.score.total]),
      'Activities: 4 per completed activity (max 10). Compliance: accredited 20, a financial report sent 10, no overdue report 10, minus 2 per open warning and 5 per open violation. Participation: check-ins / registrations x 20.'
    );
    res.set('Content-Disposition', `attachment; filename="saso-ranking-${year}.pdf"`);
    res.type('application/pdf').send(pdf);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
