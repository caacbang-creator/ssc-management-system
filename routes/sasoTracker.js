// Accreditation tracker (C65): for every public organization this school year, which documents are
// missing, expired or expiring soon, and the deadline. Mounted in app.js at /saso/tracker for SASO staff.
//   GET  /saso/tracker            the tracker (moderator and admin)
//   POST /saso/tracker/deadline   set this school year's deadline (SASO admin only)
const express = require('express');
const accreditationModel = require('../models/accreditationModel');
const auditModel = require('../models/auditModel');
const { PUBLIC_STATUSES } = require('../models/organizationModel');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);   // UTC on both sides, so the time zone cannot shift the day
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

async function renderTracker(req, res, httpStatus, oldDeadline, errors) {
  const schoolYear = req.app.locals.schoolYearOf();
  const rows = await accreditationModel.tracker(schoolYear, PUBLIC_STATUSES);
  const details = await accreditationModel.trackerItems(schoolYear);
  const deadline = await accreditationModel.findDeadline(schoolYear);
  res.status(httpStatus).render('saso/tracker', {
    title: 'Accreditation tracker',
    schoolYear,
    rows: rows.map((r) => ({ ...r, details: details.filter((d) => d.org_id === r.org_id) })),
    deadline,
    expiringDays: accreditationModel.EXPIRING_DAYS,
    oldDeadline: oldDeadline === null ? (deadline ? deadline.due_date : '') : oldDeadline,
    errors
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderTracker(req, res, 200, null, []);
  } catch (err) {
    next(err);
  }
});

router.post('/deadline', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const dueDate = String(req.body.due_date ?? '').trim();
    const schoolYear = req.app.locals.schoolYearOf();
    // Inside this school year: June 1 of the first year to May 31 of the second
    const [first, second] = schoolYear.split('-');
    if (!isValidDate(dueDate) || dueDate < `${first}-06-01` || dueDate > `${second}-05-31`) {
      return renderTracker(req, res, 422, dueDate, [`Enter a date inside school year ${schoolYear} (June 1, ${first} to May 31, ${second}).`]);
    }
    await accreditationModel.setDeadline(schoolYear, dueDate, req.user.id);
    await auditModel.record(req, 'saso.accreditation.deadline', { targetType: 'school_year', details: `${schoolYear} ${dueDate}` });
    req.session.flash = { type: 'success', message: 'Deadline saved. Presidents are reminded 7 days and 1 day before it.' };
    res.redirect(303, '/saso/tracker');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
