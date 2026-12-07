// C106: SASO (head or staff) corrects a student's school details: department, program, year level and section.
// Students cannot change these themselves after signing up (Settings shows them only), because the department
// decides their college council and organizations (C75, C105). Mounted in app.js with requireRole('saso_moderator',
// 'saso_admin'). Only student accounts are found (role = 'student' in the SQL); office accounts are 404.
const express = require('express');
const userModel = require('../models/userModel');
const orgMemberModel = require('../models/orgMemberModel');
const collegeModel = require('../models/collegeModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');

const router = express.Router();

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// Reads the four school fields from a form (shared with the superadmin's Edit account page)
function schoolDetailsFrom(body) {
  return {
    college: String(body.college ?? '').trim(),
    program: String(body.program ?? '').trim(),
    yearLevel: String(body.yearLevel ?? '').trim(),
    section: String(body.section ?? '').trim().toUpperCase()
  };
}

// Saves them (validated first). Returns { errors } or { message } for the flash. Tells the student what changed.
async function saveSchoolDetails(req, student, d) {
  const errors = collegeModel.validateAcademic(d);
  if (errors.length > 0) return { errors };
  const result = await orgMemberModel.changeSchoolDetails(student.id, { ...d, yearLevel: Number(d.yearLevel) }, req.app.locals.schoolYearOf());
  if (!result) return { errors: ['This account is not a student account.'] };
  if (result.refusal) return { errors: [result.refusal] };
  const moved = d.college !== student.college;
  const changed = [
    moved ? 'department' : null,
    d.program !== student.program ? 'program' : null,
    Number(d.yearLevel) !== student.year_level || d.section !== student.section ? 'year and section' : null
  ].filter(Boolean);
  await auditModel.record(req, 'student.school_details', { targetType: 'user', targetId: student.id, details: changed.join(', ') || 'no change' });
  if (changed.length > 0) {
    await notify(student.id, `Your school details were updated by ${req.user.role === 'superadmin' ? 'the system administrator' : 'SASO'} (${changed.join(', ')}).${result.council ? ` You now wait for the Governor of ${result.council} to confirm you.` : ''}`, '/settings');
  }
  return {
    message: changed.length
      ? `Saved ${student.first_name} ${student.last_name}'s school details (${changed.join(', ')}).${result.council ? ` They now wait for the ${result.council} Governor to confirm them.` : ''}`
      : 'Nothing was changed.'
  };
}

// The list: a search by student number or name
router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim().slice(0, 60);
    const students = q.length >= 2 ? await userModel.searchStudents(q) : [];
    res.render('saso/students/index', { title: 'Students', q, students });
  } catch (err) {
    next(err);
  }
});

function renderEdit(res, status, student, old, errors) {
  return res.status(status).render('saso/students/edit', {
    title: `${student.first_name} ${student.last_name}`, student, old, errors,
    colleges: collegeModel.COLLEGES, yearLevels: collegeModel.YEAR_LEVELS
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const student = id ? await userModel.findStudentForSaso(id) : null;
    if (!student) return notFound(res);
    renderEdit(res, 200, student, {
      college: student.college || '', program: student.program || '',
      yearLevel: student.year_level ? String(student.year_level) : '', section: student.section || ''
    }, []);
  } catch (err) {
    next(err);
  }
});

router.post('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const student = id ? await userModel.findStudentForSaso(id) : null;
    if (!student) return notFound(res);
    const d = schoolDetailsFrom(req.body);
    const result = await saveSchoolDetails(req, student, d);
    if (result.errors) return renderEdit(res, 422, student, d, result.errors);
    req.session.flash = { type: 'success', message: result.message };
    res.redirect(303, `/saso/students/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.schoolDetailsFrom = schoolDetailsFrom;
module.exports.saveSchoolDetails = saveSchoolDetails;
