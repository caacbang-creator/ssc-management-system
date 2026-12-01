// SASO reviews accreditation applications (C30a).
// Mounted in app.js with requireRole('saso_moderator', 'saso_admin').
//   moderator: start the review, tick documents received, return with remarks
//   admin:     approve (all documents received) or reject; may also return
const express = require('express');
const accreditationModel = require('../models/accreditationModel');
const auditModel = require('../models/auditModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');
const { sendDocument } = require('./manageAccreditation');

const router = express.Router();
const moderatorOnly = requireRole('saso_moderator');
const adminOnly = requireRole('saso_admin');
const STATUSES = ['submitted', 'under_review', 'returned', 'approved', 'rejected'];

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : '';
    const accreditations = await accreditationModel.listForSaso(status);
    // C79: the organizations that have not sent this school year's application
    const schoolYear = req.app.locals.schoolYearOf();
    const notSent = status ? [] : await accreditationModel.listNotSent(schoolYear);
    res.render('saso/accreditations/index', {
      title: 'Accreditation', accreditations, status, notSent, schoolYear, isAdmin: req.user.role === 'saso_admin'
    });
  } catch (err) {
    next(err);
  }
});

async function renderShow(res, httpStatus, application, oldRemarks, errors) {
  await accreditationModel.ensureItems(application.id);
  const items = await accreditationModel.listItems(application.id);
  return res.status(httpStatus).render('saso/accreditations/show', {
    title: `${application.org_acronym} accreditation ${application.school_year}`,
    a: application, items, oldRemarks, errors,
    reviewTrail: await reviewHistoryModel.listFor('accreditation', application.id, application.org_id)
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    await renderShow(res, 200, application, '', []);
  } catch (err) {
    next(err);
  }
});

// One uploaded document of an application SASO can see (C65). A draft is never shown to SASO (404).
router.get('/:id/files/:key', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const key = req.params.key;
    if (!id || !accreditationModel.ITEM_KEYS.includes(key)) return notFound(res);
    const application = await accreditationModel.findForSaso(id);
    const file = application ? await accreditationModel.findFile(id, key) : null;
    if (!file) return notFound(res);
    sendDocument(res, file, key);
  } catch (err) {
    next(err);
  }
});

// After a status change: an unknown id is a 404; a known one in the wrong status gets a clear message
async function refuseOrNotFound(req, res, id, message) {
  const application = await accreditationModel.findForSaso(id);
  if (!application) return notFound(res);
  req.session.flash = { type: 'error', message };
  res.redirect(303, `/saso/accreditations/${id}`);
}

router.post('/:id/start', moderatorOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await accreditationModel.startReview(id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only a submitted application can be taken for review.');
    const a = await accreditationModel.findForSaso(id);
    await auditModel.record(req, 'saso.accreditation.start', { targetType: 'accreditation', targetId: id, orgId: a.org_id });
    req.session.flash = { type: 'success', message: 'Review started. Open each document and tick the ones you accept.' };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

// The checklist form sends one checkbox per document; an unticked box is simply missing from the body.
// C65: a line without an uploaded file is never ticked (the model refuses it).
router.post('/:id/items', moderatorOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    if (application.status !== 'under_review') {
      req.session.flash = { type: 'error', message: 'The checklist can only be changed while the application is under review.' };
      return res.redirect(303, `/saso/accreditations/${id}`);
    }
    const ticked = [].concat(req.body.received || []).map(String);
    for (const key of accreditationModel.ITEM_KEYS) {   // only known keys; anything else in the form is ignored
      await accreditationModel.setReceived(id, key, ticked.includes(key), req.user.id);
    }
    await auditModel.record(req, 'saso.accreditation.checklist', {
      targetType: 'accreditation', targetId: id, orgId: application.org_id,
      details: `${ticked.filter((k) => accreditationModel.ITEM_KEYS.includes(k)).length} of ${accreditationModel.ITEM_KEYS.length} received`
    });
    req.session.flash = { type: 'success', message: 'Checklist saved.' };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

// Tells the President who sent the application what SASO decided (FR-NOT-01). Never fails the action.
async function tellOrganization(application, outcome) {
  await notify(application.submitted_by,
    `SASO ${outcome} the ${application.org_acronym} accreditation for ${application.school_year}.`,
    '/manage/accreditation',
    outcome === 'approved' ? [] : ['Open the accreditation page to read the remarks.']);
}

// Return (moderator or admin) and reject (admin) both need remarks
function readRemarks(body) {
  const remarks = String(body.remarks ?? '').trim();
  return { remarks, valid: remarks !== '' && remarks.length <= 500 };
}

router.post('/:id/return', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    const { remarks, valid } = readRemarks(req.body);
    if (!valid) return renderShow(res, 422, application, remarks, ['Remarks are required (up to 500 characters): say what the organization must fix.']);
    const changed = await accreditationModel.returnToOrg(id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only an application under review can be returned.');
    await auditModel.record(req, 'saso.accreditation.return', { targetType: 'accreditation', targetId: id, orgId: application.org_id });
    await reviewHistoryModel.record({ itemType: 'accreditation', itemId: id, orgId: application.org_id, reviewerId: req.user.id, stage: 'saso', action: 'returned', remarks });
    await tellOrganization(application, 'returned');
    req.session.flash = { type: 'success', message: 'Returned to the organization with your remarks.' };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    const changed = await accreditationModel.approve(id, req.user.id);
    if (changed === 0) {
      return refuseOrNotFound(req, res, id, 'Only an application under review with every document received can be approved.');
    }
    await auditModel.record(req, 'saso.accreditation.approve', { targetType: 'accreditation', targetId: id, orgId: application.org_id, details: application.school_year });
    await reviewHistoryModel.record({ itemType: 'accreditation', itemId: id, orgId: application.org_id, reviewerId: req.user.id, stage: 'saso', action: 'approved' });
    await tellOrganization(application, 'approved');
    req.session.flash = { type: 'success', message: `${application.org_acronym} is accredited for ${application.school_year} and is now active.` };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

// C78: the SASO head cancels an accreditation that was approved (a reason is required)
router.post('/:id/cancel', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    const { remarks, valid } = readRemarks(req.body);
    if (!valid) {
      return renderShow(res, 422, application, remarks, ['A reason is required (up to 500 characters): say why the accreditation is cancelled.']);
    }
    const changed = await accreditationModel.cancelApproval(id, req.user.id, `Accreditation cancelled: ${remarks}`);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only an approved accreditation of an open school year can be cancelled.');
    await auditModel.record(req, 'saso.accreditation.cancel', { targetType: 'accreditation', targetId: id, orgId: application.org_id, details: application.school_year });
    await reviewHistoryModel.record({ itemType: 'accreditation', itemId: id, orgId: application.org_id, reviewerId: req.user.id, stage: 'saso', action: 'returned', remarks: `Accreditation cancelled: ${remarks}` });
    await tellOrganization(application, 'cancelled');
    req.session.flash = { type: 'success', message: `The ${application.org_acronym} accreditation is cancelled. It is back with the organization, and the organization is pending until SASO approves again.` };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reject', adminOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const application = id ? await accreditationModel.findForSaso(id) : null;
    if (!application) return notFound(res);
    const { remarks, valid } = readRemarks(req.body);
    if (!valid) return renderShow(res, 422, application, remarks, ['Remarks are required (up to 500 characters): say why it is rejected.']);
    const changed = await accreditationModel.reject(id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only an application under review can be rejected.');
    await auditModel.record(req, 'saso.accreditation.reject', { targetType: 'accreditation', targetId: id, orgId: application.org_id });
    await reviewHistoryModel.record({ itemType: 'accreditation', itemId: id, orgId: application.org_id, reviewerId: req.user.id, stage: 'saso', action: 'rejected', remarks });
    await tellOrganization(application, 'rejected');
    req.session.flash = { type: 'success', message: 'Application rejected.' };
    res.redirect(303, `/saso/accreditations/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
