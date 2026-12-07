// SASO registry of organizations (C30a, FR-OR-06).
// Mounted in app.js with requireRole('saso_moderator', 'saso_admin'): both can view.
// Creating an organization, changing its status and assigning its President: SASO admin only.
const express = require('express');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const invitationModel = require('../models/invitationModel');   // C105
const accreditationModel = require('../models/accreditationModel');
const userModel = require('../models/userModel');
const eventModel = require('../models/eventModel');
const noteModel = require('../models/noteModel');
const auditModel = require('../models/auditModel');
const nominationModel = require('../models/nominationModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const collegeModel = require('../models/collegeModel');   // C75
const router = express.Router();
const adminOnly = requireRole('saso_admin');
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)+[a-z]{2,}$/;

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const status = organizationModel.STATUSES.includes(req.query.status) ? req.query.status : '';
    const organizations = await organizationModel.listAll(status, req.app.locals.schoolYearOf());
    res.render('saso/organizations/index', { title: 'Organization registry', organizations, status });
  } catch (err) {
    next(err);
  }
});

// ---------- New organization (admin) ----------
function renderForm(res, status, old, errors) {
  return res.status(status).render('saso/organizations/new', {
    title: 'Register an organization', old, errors, categories: organizationModel.CATEGORIES,
    colleges: collegeModel.COLLEGES   // C75
  });
}

router.get('/new', adminOnly, (req, res) => renderForm(res, 200, {}, []));

router.post('/', adminOnly, async (req, res, next) => {
  try {
    const old = {
      name: String(req.body.name ?? '').trim(),
      acronym: String(req.body.acronym ?? '').trim().toUpperCase(),
      category: String(req.body.category ?? '').trim(),
      college: String(req.body.college ?? '').trim(),
      description: String(req.body.description ?? '').trim(),
      adviserName: String(req.body.adviserName ?? '').trim(),
      adviserEmail: String(req.body.adviserEmail ?? '').trim().toLowerCase()
    };
    const errors = [];
    if (old.name.length < 3 || old.name.length > 150) errors.push('Name must be 3 to 150 characters.');
    if (!/^[A-Z0-9&-]{2,20}$/.test(old.acronym)) errors.push('Acronym must be 2 to 20 letters or numbers (A-Z, 0-9, & or -).');
    if (!organizationModel.CATEGORIES.includes(old.category)) errors.push('Choose a category.');
    if (old.college !== '' && !collegeModel.isCollege(old.college)) errors.push('Choose a college from the list, or "Open to every college".');
    if (old.description.length > 1000) errors.push('Description must be 1000 characters or fewer.');
    if (old.adviserName.length > 120) errors.push("Adviser's name must be 120 characters or fewer.");
    if (old.adviserEmail && (old.adviserEmail.length > 120 || !EMAIL_PATTERN.test(old.adviserEmail))) {
      errors.push("Enter a valid adviser's e-mail, or leave it empty.");
    }
    if (errors.length === 0) {
      const taken = await organizationModel.nameOrAcronymTaken(old.name, old.acronym);
      if (taken.some((o) => o.name.toLowerCase() === old.name.toLowerCase())) errors.push('An organization with this name already exists.');
      if (taken.some((o) => o.acronym.toUpperCase() === old.acronym)) errors.push('This acronym is already used.');
    }
    if (errors.length > 0) return renderForm(res, 422, old, errors);

    const id = await organizationModel.create({
      ...old,
      description: old.description || null,
      college: old.college || null,
      adviserName: old.adviserName || null,
      adviserEmail: old.adviserEmail || null
    });
    await auditModel.record(req, 'saso.org.create', { targetType: 'organization', targetId: id, orgId: id, details: old.acronym });
    req.session.flash = { type: 'success', message: `${old.acronym} registered as pending. Assign its President next.` };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    // UNIQUE name / acronym: two admins saving the same organization at once
    if (err.code === 'ER_DUP_ENTRY') {
      req.session.flash = { type: 'error', message: 'That name or acronym was just used. Please check the registry.' };
      return res.redirect(303, '/saso/organizations');
    }
    next(err);
  }
});

// ---------- One organization: profile, roster, accreditation history ----------
router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const org = id ? await organizationModel.findById(id) : null;
    if (!org) return notFound(res);
    const schoolYear = req.app.locals.schoolYearOf();
    // ?year= shows an earlier roster (FR-TRM-01); only a year this organization has members in
    const years = await orgMemberModel.listYears(id);
    if (!years.includes(schoolYear)) years.unshift(schoolYear);
    const rosterYear = years.includes(req.query.year) ? req.query.year : schoolYear;
    const members = (await orgMemberModel.listForOrg(id, rosterYear)).filter((m) => m.status === 'active');
    const accreditations = await accreditationModel.listForOrg(id);
    const completedEvents = (await eventModel.listCompleted(id)).slice(0, 10);
    const notes = await noteModel.listForOrg(id);
    const nomination = await nominationModel.findPendingForOrg(id);   // C51
    res.render('saso/organizations/show', {
      colleges: collegeModel.COLLEGES,   // C75
      nomination,
      title: org.acronym, org, members, accreditations, schoolYear, rosterYear, years, completedEvents, notes, oldNote: '',
      statuses: organizationModel.STATUSES, oldStudentNo: '', errors: [],
      invitations: await invitationModel.listOpenForOrg(id, schoolYear),   // C105
      invitePositions: ['president', ...orgMemberModel.requestablePositions(id, org.category)]
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/status', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const status = String(req.body.status ?? '').trim();
    if (!organizationModel.STATUSES.includes(status)) {
      req.session.flash = { type: 'error', message: 'Choose a status from the list.' };
      return res.redirect(303, `/saso/organizations/${id || ''}`);
    }
    const org = id ? await organizationModel.findById(id) : null;
    if (!org) return notFound(res);
    // C66: a suspension needs a reason (the organization's officers read it)
    const reason = String(req.body.reason ?? '').trim();
    if (status === 'suspended' && (reason === '' || reason.length > 500)) {
      req.session.flash = { type: 'error', message: 'Give the reason for the suspension (up to 500 characters).' };
      return res.redirect(303, `/saso/organizations/${id}`);
    }
    const changed = await organizationModel.setStatus(id, status, reason);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'The SSC runs the campus services and cannot be made inactive.' };
      return res.redirect(303, `/saso/organizations/${id}`);
    }
    await auditModel.record(req, 'saso.org.status', { targetType: 'organization', targetId: id, orgId: id, details: `${org.status} -> ${status}` });
    // C66: the President hears about a suspension and about it being lifted (never fails the action)
    if (status === 'suspended' || (org.status === 'suspended' && status !== 'suspended')) {
      const [president] = await orgMemberModel.listPresidents([id], req.app.locals.schoolYearOf());
      if (president) {
        await notify(president.user_id, status === 'suspended'
          ? `SASO suspended ${org.acronym}. Nothing new can be sent until it is lifted.`
          : `SASO lifted the suspension of ${org.acronym}.`, '/dashboard', status === 'suspended' ? [`Reason: ${reason}`] : []);
      }
    }
    req.session.flash = { type: 'success', message: `${org.acronym} is now: ${req.app.locals.orgStatusLabels[status]}.` };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    next(err);
  }
});

// C75: tie the organization to a college (only its students may join) or open it to everyone.
// Existing members are kept; the rule applies to new requests and bulk adds.
router.post('/:id/college', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const college = String(req.body.college ?? '').trim();
    const org = id ? await organizationModel.findById(id) : null;
    if (!org) return res.status(404).render('errors/404', { title: 'Page not found' });
    if (college !== '' && !collegeModel.isCollege(college)) {
      req.session.flash = { type: 'error', message: 'Choose a college from the list.' };
      return res.redirect(303, `/saso/organizations/${id}`);
    }
    if (id === organizationModel.SSC_ORG_ID && college !== '') {
      req.session.flash = { type: 'error', message: 'The SSC serves every student and stays open to every college.' };
      return res.redirect(303, `/saso/organizations/${id}`);
    }
    await organizationModel.setCollege(id, college || null);
    await auditModel.record(req, 'saso.org.college', { targetType: 'organization', targetId: id, orgId: id, details: college || 'open' });
    req.session.flash = { type: 'success', message: college ? `${org.acronym} now takes only ${college} students.` : `${org.acronym} is open to every college.` };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    next(err);
  }
});

// C105: SASO (head or staff) invites a student, found by student number, to be the head (President / Governor)
// or an officer of this organization for this school year. Nothing changes until the student accepts
// (models/invitationModel.js accept: the current head becomes a member then).
router.post('/:id/invite', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const org = id ? await organizationModel.findById(id) : null;
    if (!org) return notFound(res);
    const studentNo = String(req.body.studentNo ?? '').trim();
    const position = String(req.body.position ?? '').trim() || 'president';
    const positions = ['president', ...orgMemberModel.requestablePositions(id, org.category)];
    const student = /^[A-Za-z0-9-]{4,20}$/.test(studentNo) ? await invitationModel.findStudent(studentNo) : null;
    const schoolYear = req.app.locals.schoolYearOf();
    const title = req.app.locals.positionTitle(position, org);   // 'Governor' for a college council (C71)
    let refusal = null;
    if (!positions.includes(position)) refusal = 'Choose a position from the list.';   // allow-list
    else if (!student) refusal = 'No active student account has that student number. The student must register first.';
    else if (org.college && student.college !== org.college) {   // C75
      refusal = `The ${title} of ${org.acronym} must be a ${org.college} student (this student's department: ${student.college || 'not set'}).`;
    } else {
      const current = (await orgMemberModel.listForOrg(id, schoolYear)).find((m) => m.user_id === student.id && m.status === 'active');
      if (current && current.position === position) refusal = `${student.first_name} ${student.last_name} is already the ${title}.`;
    }
    const inviteId = refusal ? null : await invitationModel.create({ orgId: id, userId: student.id, schoolYear, position, invitedBy: req.user.id, fromSaso: true });
    if (!refusal && !inviteId) refusal = `${student.first_name} ${student.last_name} already has an open invitation from ${org.acronym}. They must answer it first.`;
    if (refusal) {
      return res.status(422).render('saso/organizations/show', {
        nomination: await nominationModel.findPendingForOrg(id),
        title: org.acronym, org, schoolYear, rosterYear: schoolYear, years: [schoolYear], statuses: organizationModel.STATUSES,
        members: (await orgMemberModel.listForOrg(id, schoolYear)).filter((m) => m.status === 'active'),
        accreditations: await accreditationModel.listForOrg(id),
        completedEvents: (await eventModel.listCompleted(id)).slice(0, 10),
        notes: await noteModel.listForOrg(id), oldNote: '',
        colleges: collegeModel.COLLEGES,
        oldStudentNo: studentNo,
        oldPosition: position,
        invitations: await invitationModel.listOpenForOrg(id, schoolYear),
        invitePositions: positions,
        errors: [refusal]
      });
    }
    await notify(student.id, `SASO would like to invite you as ${title} of ${org.acronym} for ${schoolYear}. Would you like to accept or decline?`, '/my-organizations#invitations');
    await auditModel.record(req, 'saso.org.invite', { targetType: 'user', targetId: student.id, orgId: id, details: `${title} of ${org.acronym}` });
    req.session.flash = { type: 'success', message: `Invitation sent. ${student.first_name} ${student.last_name} becomes ${title} of ${org.acronym} when they accept.` };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Handover decisions (C51): SASO head only ----------
// Approving makes the nominee President in the same transaction (nominationModel.approve)
router.post('/:id/nominations/:nid/approve', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const nid = parseId(req.params.nid);
    const org = id ? await organizationModel.findById(id) : null;
    const done = org && nid ? await nominationModel.approve(id, nid, req.user.id) : null;
    if (!done) return notFound(res);
    await auditModel.record(req, 'saso.org.handover.approve', { targetType: 'user', targetId: done.nominee_id, orgId: id, details: `President of ${org.acronym}` });
    await notify(done.nominee_id, `SASO approved you as the new President of ${org.acronym}.`, '/dashboard');
    await notify(done.nominated_by, `SASO approved your handover: you are now a member of ${org.acronym}.`, '/my-organizations');
    req.session.flash = { type: 'success', message: `Handover approved. ${org.acronym} has a new President.` };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/nominations/:nid/reject', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const nid = parseId(req.params.nid);
    const org = id ? await organizationModel.findById(id) : null;
    if (!org || !nid) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks.length < 5 || remarks.length > 500) {
      req.session.flash = { type: 'error', message: 'Write remarks (5 to 500 characters) so the President knows why.' };
      return res.redirect(303, `/saso/organizations/${id}`);
    }
    const changed = await nominationModel.reject(id, nid, req.user.id, remarks);
    if (changed === 0) return notFound(res);
    const n = await nominationModel.findById(id, nid);
    await auditModel.record(req, 'saso.org.handover.reject', { targetType: 'user', targetId: n.nominee_id, orgId: id });
    await notify(n.nominated_by, `SASO did not approve your handover for ${org.acronym}.`, '/manage/members', [`Remarks: ${remarks}`]);
    req.session.flash = { type: 'success', message: 'Handover rejected. The President can see your remarks.' };
    res.redirect(303, `/saso/organizations/${id}`);
  } catch (err) {
    next(err);
  }
});

// SASO's internal note about an organization (FR-NTE-01). Both SASO roles may add one; only SASO
// pages show them. Notes are never edited or deleted, so they stay a reliable record.
router.post('/:id/notes', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const org = id ? await organizationModel.findById(id) : null;
    if (!org) return notFound(res);
    const body = String(req.body.body ?? '').trim();
    if (body === '' || body.length > 2000) {
      req.session.flash = { type: 'error', message: 'Write the note (up to 2,000 characters).' };
      return res.redirect(303, `/saso/organizations/${id}#notes-title`);
    }
    const noteId = await noteModel.create(id, body, req.user.id);
    await auditModel.record(req, 'saso.note.create', { targetType: 'org_note', targetId: noteId, orgId: id });
    req.session.flash = { type: 'success', message: 'Note saved. Only SASO can see it.' };
    res.redirect(303, `/saso/organizations/${id}#notes-title`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
