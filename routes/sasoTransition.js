// "New school year" (C80): one page for the year-end hand-over. Mounted in app.js with sasoStaff
// (both SASO roles can look); every change is the SASO head's (adminOnly), as on the other SASO pages.
//
//   1. Close the year that ended (the archive, FR-ARC-01): its reports and accreditations become read-only.
//   2. Officers: give every organization its President / Governor for THIS or the NEXT school year.
//      Assigning for next year is allowed before it starts (elections are in April-May): the student
//      gets officer access only when that school year begins, because loadUser reads the current year.
//   3. Progress: members and accreditation per organization for the chosen year.
const express = require('express');
const orgMemberModel = require('../models/orgMemberModel');
const organizationModel = require('../models/organizationModel');
const archiveModel = require('../models/archiveModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const adminOnly = requireRole('saso_admin');

function nextSchoolYear(schoolYear) {
  const start = Number(schoolYear.slice(0, 4)) + 1;
  return `${start}-${start + 1}`;
}

// The two years this page works on: the current one and the next one (allow-list for ?year= and forms)
function yearsOf(req) {
  const current = req.app.locals.schoolYearOf();
  return { current, next: nextSchoolYear(current), previous: orgMemberModel.previousSchoolYear(current) };
}

async function renderPage(req, res, status = 200, errors = [], old = {}) {
  const years = yearsOf(req);
  const year = [years.current, years.next].includes(req.query.year || old.year) ? (req.query.year || old.year) : years.next;
  const organizations = await orgMemberModel.listYearOverview(year);
  const withHead = organizations.filter((o) => o.head_student_no).length;
  res.status(status).render('saso/transition', {
    title: 'New school year',
    years,
    year,
    organizations,
    withHead,
    previousClosed: await archiveModel.isClosed(years.previous),
    isAdmin: req.user.role === 'saso_admin',
    errors,
    old
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res);
  } catch (err) {
    next(err);
  }
});

// Give one organization its President / Governor for the current or the next school year
router.post('/:orgId/head', adminOnly, async (req, res, next) => {
  try {
    const years = yearsOf(req);
    const year = String(req.body.year ?? '');
    const studentNo = String(req.body.studentNo ?? '').trim();
    const orgId = /^[1-9]\d*$/.test(req.params.orgId) ? Number(req.params.orgId) : null;
    const org = orgId ? await organizationModel.findById(orgId) : null;
    if (!org || org.status === 'inactive') return res.status(404).render('errors/404', { title: 'Page not found' });
    const old = { year, orgId, studentNo };
    // Allow-list: only this school year or the next one
    if (![years.current, years.next].includes(year)) {
      return renderPage(req, res, 422, ['Choose this school year or the next one.'], { ...old, year: years.next });
    }
    const head = req.app.locals.positionTitle('president', org);
    const student = /^[A-Za-z0-9-]{4,20}$/.test(studentNo) ? await userModel.findByStudentNo(studentNo) : null;
    if (!student) {
      return renderPage(req, res, 422, [`${org.acronym}: no active student account has the student number "${studentNo}". The student must register first.`], old);
    }
    // C75: a college organization's head must be a student of that college
    if (org.college && student.college !== org.college) {
      return renderPage(req, res, 422, [`${org.acronym}: the ${head} must be a ${org.college} student (${student.first_name} ${student.last_name}: ${student.college || 'department not set'}).`], old);
    }
    await orgMemberModel.assignPresident(org.id, student.id, year, req.user.id);
    await auditModel.record(req, 'saso.org.president', { targetType: 'user', targetId: student.id, orgId: org.id, details: `${head} of ${org.acronym} ${year}` });
    await notify(student.id, year === years.current
      ? `You are now the ${head} of ${org.acronym}.`
      : `You will be the ${head} of ${org.acronym} for ${year}. Your officer pages open when that school year starts.`, '/my-organizations');
    req.session.flash = { type: 'success', message: `${student.first_name} ${student.last_name} is the ${head} of ${org.acronym} for ${year}.` };
    res.redirect(303, `/saso/new-year?year=${year}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.nextSchoolYear = nextSchoolYear;
