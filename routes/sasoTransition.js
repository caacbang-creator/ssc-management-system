// "New school year" (C80, C81): the year-end hand-over on one page. Mounted in app.js with sasoStaff.
//
//   - Officers (SASO head AND SASO staff, C81): enter each organization's newly elected officers for THIS
//     or the NEXT school year. Officers named for next year get their pages only when that year starts,
//     because loadUser reads the current year's roster.
//   - Start the next school year (SASO head only, C81): the year changes when the head says so, not only
//     by itself on June 1. Last year's officers then lose their pages; every record of it stays (archive).
//   - Close the year that ended (SASO head only, the archive, FR-ARC-01): its records become read-only.
const express = require('express');
const orgMemberModel = require('../models/orgMemberModel');
const organizationModel = require('../models/organizationModel');
const archiveModel = require('../models/archiveModel');
const schoolYearModel = require('../models/schoolYearModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { requireRole, requireRecentPassword } = require('../middleware/auth');

const router = express.Router();
const adminOnly = requireRole('saso_admin');
const { nextSchoolYear, previousSchoolYear } = orgMemberModel;
const STUDENT_NO = /^[A-Za-z0-9-]{4,20}$/;

// The years this page works on. Forms may only use the current year or the next one (allow-list).
function yearsOf(req) {
  const current = req.app.locals.schoolYearOf();
  return { current, next: nextSchoolYear(current), previous: previousSchoolYear(current) };
}

// The positions SASO fills for one organization: President first, then the officer positions it has
// (Property Custodian only where items are lent, C19, C111)
function positionsFor(org) {
  return ['president', ...orgMemberModel.requestablePositions(org.id, org.category)];
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const years = yearsOf(req);
    const year = [years.current, years.next].includes(req.query.year) ? req.query.year : years.next;
    const organizations = await orgMemberModel.listYearOverview(year);
    res.render('saso/transition', {
      title: 'New school year',
      years,
      year,
      organizations,
      withHead: organizations.filter((o) => o.head_student_no).length,
      previousClosed: await archiveModel.isClosed(years.previous),
      setting: await schoolYearModel.find(),
      isAdmin: req.user.role === 'saso_admin'
    });
  } catch (err) {
    next(err);
  }
});

// ---------- Start the next school year (SASO head) ----------
// C92 item 3: starting a school year changes every page, so the password is asked again after 15 minutes
router.post('/start', adminOnly, requireRecentPassword, async (req, res, next) => {
  try {
    const years = yearsOf(req);
    // Only the year right after the current one: no skipping years, no going back by a typed value
    if (String(req.body.school_year ?? '') !== years.next) {
      req.session.flash = { type: 'error', message: `Only ${years.next} can be started now.` };
      return res.redirect(303, '/saso/new-year');
    }
    await schoolYearModel.start(years.next, req.user.id);
    await auditModel.record(req, 'saso.year.start', { details: years.next });
    req.session.flash = {
      type: 'success',
      message: `${years.next} has started. Its officers now have their pages; ${years.current} stays in the archive.`
    };
    res.redirect(303, `/saso/new-year?year=${years.next}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Officers of one organization (SASO head and SASO staff) ----------
async function findOrg(req) {
  const id = /^[1-9]\d*$/.test(req.params.orgId) ? Number(req.params.orgId) : null;
  const org = id ? await organizationModel.findById(id) : null;
  return org && org.status !== 'inactive' ? org : null;
}

async function renderOfficers(res, status, org, year, years, old, errors) {
  res.status(status).render('saso/transition-officers', {
    title: `${org.acronym} officers ${year}`,
    org, year, years, positions: positionsFor(org), old, errors
  });
}

router.get('/:orgId/officers', async (req, res, next) => {
  try {
    const org = await findOrg(req);
    if (!org) return notFound(res);
    const years = yearsOf(req);
    const year = [years.current, years.next].includes(req.query.year) ? req.query.year : years.next;
    // The form starts with the officers already named for that year
    const old = {};
    for (const o of await orgMemberModel.listOfficersForYear(org.id, year)) old[o.position] = o.student_no;
    await renderOfficers(res, 200, org, year, years, old, []);
  } catch (err) {
    next(err);
  }
});

router.post('/:orgId/officers', async (req, res, next) => {
  try {
    const org = await findOrg(req);
    if (!org) return notFound(res);
    const years = yearsOf(req);
    const year = String(req.body.year ?? '');
    if (![years.current, years.next].includes(year)) {
      return renderOfficers(res, 422, org, years.next, years, {}, ['Choose this school year or the next one.']);
    }
    const positions = positionsFor(org);
    const old = {};
    for (const p of positions) old[p] = String(req.body[p] ?? '').trim().toUpperCase();

    // Check every filled box: a real student, of the organization's college (C75), not twice
    const errors = [];
    const officers = [];
    const seen = new Map();
    for (const p of positions) {
      const studentNo = old[p];
      if (studentNo === '') continue;   // empty = no change for this position
      const title = req.app.locals.positionTitle(p, org);
      const student = STUDENT_NO.test(studentNo) ? await userModel.findByStudentNo(studentNo) : null;
      if (!student) {
        errors.push(`${title}: no active student account has the student number "${studentNo}".`);
      } else if (org.college && student.college !== org.college) {
        errors.push(`${title}: ${student.first_name} ${student.last_name} is not a ${org.college} student.`);
      } else if (seen.has(student.id)) {
        errors.push(`${student.first_name} ${student.last_name} is named twice (${seen.get(student.id)} and ${title}). One position each.`);
      } else {
        seen.set(student.id, title);
        officers.push({ position: p, userId: student.id, name: `${student.first_name} ${student.last_name}`, title });
      }
    }
    if (officers.length === 0 && errors.length === 0) errors.push('Enter at least one student number.');
    if (errors.length > 0) return renderOfficers(res, 422, org, year, years, old, errors);

    await orgMemberModel.setOfficers(org.id, year, officers, req.user.id);
    await auditModel.record(req, 'saso.org.officers', {
      targetType: 'organization', targetId: org.id, orgId: org.id,
      details: `${year}: ${officers.map((o) => `${o.position}=${old[o.position]}`).join(', ')}`.slice(0, 250)
    });
    for (const o of officers) {
      await notify(o.userId, year === years.current
        ? `You are now the ${o.title} of ${org.acronym}.`
        : `You will be the ${o.title} of ${org.acronym} for ${year}. Your officer pages open when that school year starts.`,
        '/my-organizations');
    }
    req.session.flash = { type: 'success', message: `${officers.length} officer${officers.length === 1 ? '' : 's'} of ${org.acronym} saved for ${year}.` };
    res.redirect(303, `/saso/new-year?year=${year}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.nextSchoolYear = nextSchoolYear;
