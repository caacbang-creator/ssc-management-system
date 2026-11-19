// An organization President manages this school year's members (C28, FR-OR-04/05):
// approve or reject join requests, give positions, remove members.
// Protected at the mount in app.js with requireOrgRole('president'). Every query below has
// org_id = req.org.id, so a member id of another organization is not found (404).
const express = require('express');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const userModel = require('../models/userModel');
const mailer = require('../mailer');
const { SSC_ORG_ID } = require('../models/organizationModel');

const router = express.Router();

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

// Positions this President may give. Never 'president' (the SASO admin assigns it, FR-OR-06);
// 'property_custodian' only in the SSC (C19).
function assignablePositions(orgId) {
  return orgMemberModel.POSITIONS.filter((p) => p !== 'president' && (p !== 'property_custodian' || orgId === SSC_ORG_ID));
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const schoolYear = req.app.locals.schoolYearOf();
    const members = await orgMemberModel.listForOrg(req.org.id, schoolYear);
    res.render('manage/members/index', {
      title: `${req.org.acronym} members`,
      members,
      schoolYear,
      positions: assignablePositions(req.org.id)
    });
  } catch (err) {
    next(err);
  }
});

// pending -> active / rejected. The model only changes a PENDING row of THIS organization.
async function decide(req, res, next, status, message) {
  try {
    const id = parseId(req.params.id);
    const changed = id ? await orgMemberModel.decide(req.org.id, id, status, req.user.id) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, `org.member.${status === 'active' ? 'approve' : 'reject'}`, { targetType: 'org_member', targetId: id, orgId: req.org.id });
    const member = await orgMemberModel.findInOrg(req.org.id, id);
    const contact = member ? await userModel.findContact(member.user_id) : null;
    if (contact) {
      mailer.notify(contact.email, `${req.org.acronym} membership ${status === 'active' ? 'approved' : 'not approved'}`, [
        `Hi ${contact.first_name},`,
        status === 'active'
          ? `Your request to join ${req.org.name} (${req.org.acronym}) was approved. Welcome!`
          : `Your request to join ${req.org.name} (${req.org.acronym}) was not approved this school year.`
      ], '/profile');
    }
    req.session.flash = { type: 'success', message };
    res.redirect(303, '/manage/members');
  } catch (err) {
    next(err);
  }
}

router.post('/:id/approve', (req, res, next) => decide(req, res, next, 'active', 'Membership approved.'));
router.post('/:id/reject', (req, res, next) => decide(req, res, next, 'rejected', 'Membership request rejected.'));

router.post('/:id/position', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const position = String(req.body.position ?? '').trim();
    // Allow-list: a typed 'president' or an unknown value is refused before any SQL runs
    if (!assignablePositions(req.org.id).includes(position)) {
      req.session.flash = { type: 'error', message: 'Choose a position from the list.' };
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
