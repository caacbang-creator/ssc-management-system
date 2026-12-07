// An organization President manages this school year's members (C28, FR-OR-04/05, C105):
// confirm or reject students who signed up for this council, INVITE members and officers (they accept or
// decline; nothing changes before that), take a position back, remove members.
// Protected at the mount in app.js with requireOrgRole('president'). Every query below has
// org_id = req.org.id, so a member id of another organization is not found (404).
const express = require('express');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const nominationModel = require('../models/nominationModel');
const invitationModel = require('../models/invitationModel');   // C105
const organizationModel = require('../models/organizationModel');

const router = express.Router();

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

// Positions this President may give: member, or an officer position other than 'president'
// (the SASO admin assigns it, FR-OR-06); 'property_custodian' only where items are lent (C19, C111).
function assignablePositions(org) {
  return ['member', ...orgMemberModel.requestablePositions(org.id, org.category)];
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// ?year= shows an earlier school year's roster, read-only (FR-TRM-01). Only a year this
// organization has members in is accepted; anything else shows the current year.
router.get('/', (req, res, next) => renderMembers(req, res, next));

// The members page; status 422 with errors and the typed text after a bad bulk invite
async function renderMembers(req, res, next, status = 200, bulk = { errors: [], studentNos: '', position: 'member' },
  handover = { errors: [], memberId: '', reason: '' }) {
  try {
    const currentYear = req.app.locals.schoolYearOf();
    const years = await orgMemberModel.listYears(req.org.id);
    if (!years.includes(currentYear)) years.unshift(currentYear);
    const schoolYear = years.includes(req.query.year) ? req.query.year : currentYear;
    const members = await orgMemberModel.listForOrg(req.org.id, schoolYear);
    const lastYear = orgMemberModel.previousSchoolYear(currentYear);
    // Handover (C51): the waiting nomination, the last decision, and who can be nominated
    const nomination = await nominationModel.findPendingForOrg(req.org.id);
    const lastNomination = await nominationModel.findLastDecided(req.org.id);
    const nominees = schoolYear === currentYear
      ? members.filter((m) => m.status === 'active' && m.user_id !== req.user.id) : [];
    res.status(status).render('manage/members/index', {
      bulk,
      handover,
      nomination,
      lastNomination,
      nominees,
      title: `${req.org.acronym} members`,
      members,
      invitations: schoolYear === currentYear ? await invitationModel.listOpenForOrg(req.org.id, currentYear) : [],
      schoolYear,
      years,
      isCurrent: schoolYear === currentYear,
      canCarryOver: schoolYear === currentYear && years.includes(lastYear),
      lastYear,
      positions: assignablePositions(req.org)
    });
  } catch (err) {
    next(err);
  }
}

// ---------- Handing the presidency over (C51) ----------
// The President nominates an active member of THIS organization this year; the SASO head decides.
router.post('/nominate', async (req, res, next) => {
  try {
    const memberId = parseId(String(req.body.memberId ?? ''));
    const reason = String(req.body.reason ?? '').trim();
    const schoolYear = req.app.locals.schoolYearOf();
    const errors = [];
    // The member is looked up with org_id = req.org.id: another organization's member is not found
    const member = memberId ? await orgMemberModel.findInOrg(req.org.id, memberId) : null;
    if (!member || member.status !== 'active' || member.school_year !== schoolYear || member.user_id === req.user.id) {
      errors.push('Choose an active member of this school year (not yourself).');
    }
    if (reason.length > 500) errors.push('Keep the reason to 500 characters or fewer.');
    if (errors.length > 0) {
      return await renderMembers(req, res, next, 422, undefined, { errors, memberId: String(req.body.memberId ?? ''), reason: reason.slice(0, 500) });
    }
    const id = await nominationModel.create(req.org.id, schoolYear, member.user_id, req.user.id, reason || null);
    if (!id) {
      req.session.flash = { type: 'error', message: 'A nomination is already waiting for SASO. Withdraw it first to name someone else.' };
      return res.redirect(303, '/manage/members');
    }
    await auditModel.record(req, 'org.president.nominate', { targetType: 'user', targetId: member.user_id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: `${member.first_name} ${member.last_name} is nominated. The SASO head will decide.` };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

router.post('/nomination/withdraw', async (req, res, next) => {
  try {
    const changed = await nominationModel.withdraw(req.org.id);
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'org.president.withdraw', { orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'The nomination is withdrawn.' };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

// ---------- Invite (C50, C105) ----------
// Student numbers separated by new lines, spaces, commas or semicolons; up to 100 at once, all invited to the
// same position. Each student gets a notification and decides; nobody is added before they accept.
const BULK_MAX = 100;
const STUDENT_NO_PATTERN = /^[A-Za-z0-9-]{4,20}$/;   // the same rule as registration (routes/auth.js)

// Invites one student; returns 'sent', 'already' (already holds it / already invited) or 'otherCollege'
async function inviteOne(req, org, student, position, members, schoolYear) {
  if (org.college && student.college !== org.college) return 'otherCollege';   // C75
  const row = members.find((m) => m.user_id === student.id);
  if (row && row.status === 'active' && (position === 'member' || row.position === position)) return 'already';
  if (row && row.status === 'pending' && position === 'member') return 'already';   // confirm them instead
  const id = await invitationModel.create({ orgId: org.id, userId: student.id, schoolYear, position, invitedBy: req.user.id, fromSaso: false });
  if (!id) return 'already';
  const title = position === 'member' ? 'a member' : req.app.locals.positionTitle(position, org);
  await notify(student.id, `${req.user.first_name} ${req.user.last_name}, ${req.app.locals.positionTitle('president', org)} of ${org.acronym}, invites you to be ${title} of ${org.acronym}. Would you like to accept or decline?`, '/my-organizations#invitations');
  await auditModel.record(req, 'org.invitation.send', { targetType: 'user', targetId: student.id, orgId: org.id, details: position });
  return 'sent';
}

router.post('/invite', async (req, res, next) => {
  try {
    const text = String(req.body.studentNos ?? '').trim();
    const position = String(req.body.position ?? '').trim() || 'member';
    const errors = [];
    const parts = text.split(/[\s,;]+/).filter(Boolean);
    const unique = [...new Map(parts.map((p) => [p.toUpperCase(), p])).values()];
    const invalid = unique.filter((p) => !STUDENT_NO_PATTERN.test(p));
    // Allow-list: a typed 'president' or an unknown value is refused (the President is invited by SASO)
    if (!assignablePositions(req.org).includes(position)) errors.push('Choose a position from the list.');
    if (text.length > 4000) errors.push('The list is too long: paste up to 100 student numbers at a time.');
    else if (unique.length === 0) errors.push('Paste at least one student number.');
    else if (unique.length > BULK_MAX) errors.push(`Paste up to ${BULK_MAX} student numbers at a time (you pasted ${unique.length}).`);
    else if (invalid.length > 0) errors.push(`These are not student numbers: ${invalid.slice(0, 10).join(', ')}${invalid.length > 10 ? ' …' : ''}`);
    if (position !== 'member' && unique.length > 1) errors.push('Invite one student at a time to an officer position.');
    if (errors.length > 0) return await renderMembers(req, res, next, 422, { errors, studentNos: text.slice(0, 4000), position });

    const schoolYear = req.app.locals.schoolYearOf();
    const org = await organizationModel.findById(req.org.id);
    const members = await orgMemberModel.listForOrg(org.id, schoolYear);
    const result = { sent: [], already: [], notFound: [], otherCollege: [] };
    for (const no of unique) {
      const student = await invitationModel.findStudent(no);
      if (!student) result.notFound.push(no);
      else result[await inviteOne(req, org, student, position, members, schoolYear)].push(student.student_no);
    }
    const msg = [`${result.sent.length} invitation${result.sent.length === 1 ? '' : 's'} sent. They become ${position === 'member' ? 'members' : req.app.locals.positionTitle(position, req.org)} when they accept.`];
    if (result.already.length) msg.push(`Already ${position === 'member' ? 'listed or invited' : 'holding it or invited'}: ${result.already.join(', ')}.`);
    if (result.notFound.length) msg.push(`No student account found: ${result.notFound.join(', ')}.`);
    if (result.otherCollege.length) msg.push(`Not invited, from another college (C75): ${result.otherCollege.join(', ')}.`);
    const problem = result.notFound.length || result.otherCollege.length;
    req.session.flash = { type: problem ? 'error' : 'success', message: msg.join(' ') };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

// Takes back an invitation of THIS organization (org_id in the SQL)
router.post('/invitations/:id/cancel', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const changed = id ? await invitationModel.cancel(req.org.id, id) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'org.invitation.cancel', { targetType: 'org_invitation', targetId: id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Invitation cancelled.' };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

// A new school year: bring last year's active members in as members (FR-TRM-01)
router.post('/carry-over', async (req, res, next) => {
  try {
    const currentYear = req.app.locals.schoolYearOf();
    const lastYear = orgMemberModel.previousSchoolYear(currentYear);
    const added = await orgMemberModel.carryOver(req.org.id, lastYear, currentYear, req.user.id);
    await auditModel.record(req, 'org.member.carry_over', { orgId: req.org.id, details: `${added} from ${lastYear}` });
    req.session.flash = {
      type: 'success',
      message: added > 0
        ? `${added} member${added === 1 ? '' : 's'} from ${lastYear} added to ${currentYear}. Give officers their positions again.`
        : `Everyone active in ${lastYear} is already in ${currentYear}.`
    };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

// pending -> active / rejected. The model only changes a PENDING row of THIS organization.
// C105: a pending row is a student who signed up for this council; confirming makes them a MEMBER (and an SSC
// member). Positions are never given here: officers are invited and accept themselves.
async function decide(req, res, next, status, message) {
  try {
    const id = parseId(req.params.id);
    const position = 'member';
    const changed = id ? await orgMemberModel.decide(req.org.id, id, status, req.user.id, position) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, `org.member.${status === 'active' ? 'approve' : 'reject'}`, { targetType: 'org_member', targetId: id, orgId: req.org.id, details: status === 'active' ? position : null });
    const member = await orgMemberModel.findInOrg(req.org.id, id);
    if (member) {
      await notify(member.user_id, status === 'active'
        ? `The ${req.app.locals.positionTitle('president', req.org)} of ${req.org.acronym} confirmed you: you are now a member of ${req.org.acronym}${req.org.category === 'student_government' ? ' and of the SSC' : ''}. Welcome!`
        : `The ${req.app.locals.positionTitle('president', req.org)} of ${req.org.acronym} could not confirm you as a member this school year. If your department is wrong, fix it in Settings.`, '/my-organizations');
    }
    req.session.flash = { type: 'success', message };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
}

router.post('/:id/approve', (req, res, next) => decide(req, res, next, 'active', 'Member confirmed.'));
router.post('/:id/reject', (req, res, next) => decide(req, res, next, 'rejected', 'Not confirmed: the student is told.'));

router.post('/:id/position', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const position = String(req.body.position ?? '').trim();
    // Allow-list: a typed 'president' or an unknown value is refused before any SQL runs
    if (!assignablePositions(req.org).includes(position)) {
      req.session.flash = { type: 'error', message: 'Choose a position from the list.' };
      return res.redirect(303, '/manage/members');
    }
    // C105: taking a position back (Member) is direct; giving an officer position is an INVITATION
    if (position !== 'member') {
      // Only an active member of THIS organization this year (listForOrg has org_id in its WHERE)
      const schoolYear = req.app.locals.schoolYearOf();
      const members = await orgMemberModel.listForOrg(req.org.id, schoolYear);
      const member = members.find((m) => m.id === id);
      if (!member || member.status !== 'active' || member.position === 'president') return notFound(res);
      const org = await organizationModel.findById(req.org.id);
      const outcome = await inviteOne(req, org, { id: member.user_id, college: member.college }, position, members, schoolYear);
      if (outcome === 'already' && member.position === position) {
        req.session.flash = { type: 'success', message: 'No change.' };
        return res.redirect(303, '/manage/members');
      }
      req.session.flash = outcome === 'sent'
        ? { type: 'success', message: `Invitation sent. ${member.first_name} becomes ${req.app.locals.positionTitle(position, req.org)} when they accept.` }
        : { type: 'error', message: outcome === 'otherCollege'
          ? `${member.first_name} is not a ${org.college} student any more (their department changed in Settings).`
          : `${member.first_name} already has an open invitation from ${req.org.acronym}.` };
      return res.redirect(303, '/manage/members');
    }
    const changed = id ? await orgMemberModel.setPosition(req.org.id, id, position) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'org.member.position', { targetType: 'org_member', targetId: id, orgId: req.org.id, details: position });
    req.session.flash = { type: 'success', message: 'Position updated.' };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

router.post('/:id/remove', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const changed = id ? await orgMemberModel.remove(req.org.id, id) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'org.member.remove', { targetType: 'org_member', targetId: id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Member removed from this school year.' };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
