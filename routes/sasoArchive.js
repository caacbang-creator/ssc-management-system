// The archive of closed school years (FR-ARC-01). Mounted in app.js with requireRole for SASO
// staff (both can look); closing a year is the SASO head's (requireRole('saso_admin') below).
const express = require('express');
const archiveModel = require('../models/archiveModel');
const auditModel = require('../models/auditModel');
const { requireRole, requireRecentPassword } = require('../middleware/auth');

const orgMemberModel = require('../models/orgMemberModel');   // C81: officers of a past year
const router = express.Router();
const YEAR = /^(\d{4})-(\d{4})$/;

// Only a school year that has already ended may be closed: never the current one or a future one
function isPastYear(schoolYear, currentYear) {
  const m = YEAR.exec(String(schoolYear));
  return Boolean(m) && Number(m[2]) === Number(m[1]) + 1 && schoolYear < currentYear;
}

router.get('/', async (req, res, next) => {
  try {
    const currentYear = req.app.locals.schoolYearOf();
    const closed = await archiveModel.listClosed();
    const closedYears = closed.map((c) => c.school_year);
    const closable = (await archiveModel.listYearsWithRecords()).filter((y) => isPastYear(y, currentYear) && !closedYears.includes(y));
    res.render('saso/archive/index', { title: 'Archive', closed, closable });
  } catch (err) {
    next(err);
  }
});

// C92 item 3: closing a year cannot be undone, so the password is asked again after 15 minutes
router.post('/close', requireRole('saso_admin'), requireRecentPassword, async (req, res, next) => {
  try {
    const schoolYear = String(req.body.school_year ?? '').trim();
    if (!isPastYear(schoolYear, req.app.locals.schoolYearOf())) {
      req.session.flash = { type: 'error', message: 'Only a school year that has already ended can be closed.' };
      return res.redirect(303, '/saso/archive');
    }
    const changed = await archiveModel.close(schoolYear, req.user.id);
    if (changed === 1) await auditModel.record(req, 'saso.year.close', { details: schoolYear });
    req.session.flash = changed === 1
      ? { type: 'success', message: `${schoolYear} is closed. Its reports and accreditations are now read-only.` }
      : { type: 'error', message: `${schoolYear} was already closed.` };
    // C80: back to the New school year page when closed from there (allow-list, never a typed address)
    res.redirect(303, req.body.back === 'new-year' ? '/saso/new-year' : '/saso/archive');
  } catch (err) {
    next(err);
  }
});

router.get('/:year', async (req, res, next) => {
  try {
    const schoolYear = req.params.year;
    // C81: any school year that has ended can be read (closed or not); the current and future ones are 404
    const closed = YEAR.test(schoolYear) && await archiveModel.isClosed(schoolYear);
    if (!closed && !isPastYear(schoolYear, req.app.locals.schoolYearOf())) {
      return res.status(404).render('errors/404', { title: 'Page not found' });
    }
    const data = await archiveModel.findYear(schoolYear);
    // C81: each organization's officers that year, grouped by organization
    const officersByOrg = new Map();
    for (const o of await orgMemberModel.listAllOfficersForYear(schoolYear)) {
      if (!officersByOrg.has(o.org_id)) officersByOrg.set(o.org_id, { acronym: o.acronym, name: o.org_name, org: o, officers: [] });
      officersByOrg.get(o.org_id).officers.push(o);
    }
    res.render('saso/archive/year', { title: `Archive ${schoolYear}`, schoolYear, data, closed, orgs: [...officersByOrg.values()] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.isPastYear = isPastYear;   // for the unit tests
