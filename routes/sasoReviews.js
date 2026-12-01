// SASO reviews activity proposals (events, C30b) and financial reports (C30c).
// Mounted in app.js at /saso/reviews with requireRole('saso_moderator', 'saso_admin').
// :kind is 'events' or 'financial-reports' (allow-listed in sasoReviewModel.KINDS).
//   moderator: endorse (checked) or return
//   admin:     approve an endorsed record (= published) or return
const express = require('express');
const sasoReviewModel = require('../models/sasoReviewModel');
const eventModel = require('../models/eventModel');
const financialReportModel = require('../models/financialReportModel');
const financialExpenseModel = require('../models/financialExpenseModel');
const financialSaleModel = require('../models/financialSaleModel');
const auditModel = require('../models/auditModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const eventPartnerModel = require('../models/eventPartnerModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const moderatorOnly = requireRole('saso_moderator');
const adminOnly = requireRole('saso_admin');
const KIND_LABELS = { events: 'Activity proposals', 'financial-reports': 'Financial reports' };
const AUDIT_NAMES = { events: 'event', 'financial-reports': 'financial_report' };

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// Refuses an unknown :kind before any route below runs
router.param('kind', (req, res, next, kind) => {
  if (!sasoReviewModel.KINDS[kind]) return notFound(res);
  next();
});

router.get('/:kind', async (req, res, next) => {
  try {
    const { kind } = req.params;
    const rows = await sasoReviewModel.listQueue(kind);
    res.render('saso/reviews/index', { title: KIND_LABELS[kind], kind, kindLabel: KIND_LABELS[kind], rows });
  } catch (err) {
    next(err);
  }
});

// Loads the record with its OWN organization's model function, so SASO sees exactly what the
// organization sees. Drafts are not shown (findOwner skips them): they are not sent yet.
async function load(kind, id) {
  const owner = await sasoReviewModel.findOwner(kind, id);
  if (!owner) return null;
  if (kind === 'events') {
    const event = await eventModel.findById(owner.org_id, id);
    // Its co-hosts and partners, for SASO to verify (C61)
    return { owner, record: event, partners: await eventPartnerModel.listForEvent(id) };
  }
  const report = await financialReportModel.findById(owner.org_id, id);
  const expenses = await financialExpenseModel.listForReport(id);
  const sales = await financialSaleModel.listForReport(id);
  return { owner, record: report, expenses, sales };
}

// extra: { partnerErrors, partnerId, partnerRemarks, oldConditions } after a refused form (C61)
async function renderShow(req, res, httpStatus, kind, loaded, oldRemarks, errors, extra = {}) {
  return res.status(httpStatus).render('saso/reviews/show', {
    title: loaded.record.title, kind, kindLabel: KIND_LABELS[kind], ...loaded, oldRemarks, errors,
    partnerErrors: extra.partnerErrors || [], partnerId: extra.partnerId || null,
    partnerRemarks: extra.partnerRemarks || '', oldConditions: extra.oldConditions || '',
    approveErrors: extra.approveErrors || [],
    reviewTrail: await reviewHistoryModel.listFor(AUDIT_NAMES[kind], loaded.record.id, loaded.owner.org_id)
  });
}

router.get('/:kind/:id', async (req, res, next) => {
  try {
    const { kind } = req.params;
    const id = parseId(req.params.id);
    const loaded = id ? await load(kind, id) : null;
    if (!loaded || !loaded.record) return notFound(res);
    await renderShow(req, res, 200, kind, loaded, '', []);
  } catch (err) {
    next(err);
  }
});

// Tells the author what SASO decided (FR-NOT-01). Never fails the action.
async function tellAuthor(kind, owner, outcome) {
  const what = kind === 'events' ? 'activity proposal' : 'financial report';
  await notify(owner.created_by, `SASO ${outcome} your ${what} "${owner.title}".`, `/manage/${kind}/${owner.id}`,
    [outcome === 'returned' ? 'It is a draft again; open it to read the remarks.' : 'It is now published.']);
}

// After a status change that changed nothing: unknown id -> 404, otherwise a clear message
async function refuseOrNotFound(req, res, kind, id, message) {
  const owner = await sasoReviewModel.findOwner(kind, id);
  if (!owner) return notFound(res);
  req.session.flash = { type: 'error', message };
  res.redirect(303, `/saso/reviews/${kind}/${id}`);
}

router.post('/:kind/:id/endorse', moderatorOnly, async (req, res, next) => {
  try {
    const { kind } = req.params;
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await sasoReviewModel.endorse(kind, id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, kind, id, 'Only a record waiting for SASO that is not yet endorsed can be endorsed.');
    const owner = await sasoReviewModel.findOwner(kind, id);
    await auditModel.record(req, `saso.${AUDIT_NAMES[kind]}.endorse`, { targetType: AUDIT_NAMES[kind], targetId: id, orgId: owner.org_id });
    await reviewHistoryModel.record({ itemType: AUDIT_NAMES[kind], itemId: id, orgId: owner.org_id, reviewerId: req.user.id, stage: 'saso', action: 'endorsed' });
    req.session.flash = { type: 'success', message: 'Endorsed. The SASO head can now approve it.' };
    res.redirect(303, `/saso/reviews/${kind}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:kind/:id/approve', adminOnly, async (req, res, next) => {
  try {
    const { kind } = req.params;
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    // Conditions printed on the permit (C61): optional, up to 500 characters
    const conditions = kind === 'events' ? String(req.body.conditions ?? '').trim() : '';
    if (conditions.length > 500) {
      const loaded = await load(kind, id);
      if (!loaded || !loaded.record) return notFound(res);
      return renderShow(req, res, 422, kind, loaded, '', [], {
        approveErrors: ['Permit conditions can be up to 500 characters.'], oldConditions: conditions
      });
    }
    // An activity at a campus venue: another event may have booked it while this one waited (FR-ACT-01)
    if (kind === 'events') {
      const unverified = await eventPartnerModel.countUnverified(id);
      if (unverified > 0) {
        req.session.flash = {
          type: 'error',
          message: `Verify or reject the ${unverified} co-host${unverified === 1 ? '' : 's'} / partner${unverified === 1 ? '' : 's'} first.`
        };
        return res.redirect(303, `/saso/reviews/${kind}/${id}`);
      }
      const owner = await sasoReviewModel.findOwner(kind, id);
      const event = owner ? await eventModel.findById(owner.org_id, id) : null;
      if (event && event.venue_id && await eventModel.findVenueConflict(event.venue_id, event.event_date, event.start_time, event.end_time, id)) {
        req.session.flash = { type: 'error', message: `${event.venue} is now booked by another event at that time. Return it with remarks so the organization can change the time or venue.` };
        return res.redirect(303, `/saso/reviews/${kind}/${id}`);
      }
    }
    const changed = await sasoReviewModel.approve(kind, id);
    if (changed === 0) return refuseOrNotFound(req, res, kind, id, 'Only a record endorsed by a SASO moderator can be approved.');
    // An approved activity gets its permit number now (C60), so numbers follow the order of approval
    if (kind === 'events') {
      await eventModel.assignPermitNo(id);
      if (conditions) await eventModel.setPermitConditions(id, conditions);
    }
    const owner = await sasoReviewModel.findOwner(kind, id);
    await auditModel.record(req, `saso.${AUDIT_NAMES[kind]}.approve`, { targetType: AUDIT_NAMES[kind], targetId: id, orgId: owner.org_id });
    await reviewHistoryModel.record({ itemType: AUDIT_NAMES[kind], itemId: id, orgId: owner.org_id, reviewerId: req.user.id, stage: 'saso', action: 'approved' });
    await tellAuthor(kind, owner, 'approved');
    req.session.flash = {
      type: 'success',
      message: kind === 'events' ? 'Activity approved and published.' : 'Report acknowledged and published.'
    };
    res.redirect(303, `/saso/reviews/${kind}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:kind/:id/return', async (req, res, next) => {
  try {
    const { kind } = req.params;
    const id = parseId(req.params.id);
    const loaded = id ? await load(kind, id) : null;
    if (!loaded || !loaded.record) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    // 'SASO: ' is added in front, so 494 characters fit in the 500-character column
    if (remarks === '' || remarks.length > 494) {
      return renderShow(req, res, 422, kind, loaded, remarks, ['Remarks are required (up to 494 characters): say what the organization must change.']);
    }
    const changed = await sasoReviewModel.returnToOrg(kind, id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, kind, id, 'Only a record waiting for SASO can be returned.');
    await auditModel.record(req, `saso.${AUDIT_NAMES[kind]}.return`, { targetType: AUDIT_NAMES[kind], targetId: id, orgId: loaded.owner.org_id });
    await reviewHistoryModel.record({ itemType: AUDIT_NAMES[kind], itemId: id, orgId: loaded.owner.org_id, reviewerId: req.user.id, stage: 'saso', action: 'returned', remarks });
    await tellAuthor(kind, loaded.owner, 'returned');
    req.session.flash = { type: 'success', message: 'Returned to the organization as a draft with your remarks.' };
    res.redirect(303, `/saso/reviews/${kind}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Co-hosts and partners: SASO verifies each one (C61) ----------
// Both SASO roles may verify or reject. The partner must belong to THIS event (both ids in the WHERE,
// so another event's partner id is a 404), have been accepted by its organization, and the event must
// still be waiting for SASO.
const PARTNER_DECISIONS = { verify: 'verified', reject: 'rejected' };

router.post('/:kind/:id/partners/:partnerId/:decision', async (req, res, next) => {
  try {
    const { kind, decision } = req.params;
    const id = parseId(req.params.id);
    const partnerId = parseId(req.params.partnerId);
    const sasoStatus = PARTNER_DECISIONS[decision];   // allow-list: verify / reject only
    if (kind !== 'events' || !id || !partnerId || !sasoStatus) return notFound(res);
    const partner = await eventPartnerModel.findForSaso(id, partnerId);
    if (!partner) return notFound(res);
    const name = partner.org_acronym || partner.partner_name;

    const remarks = String(req.body.remarks ?? '').trim();
    if (sasoStatus === 'rejected' && (remarks === '' || remarks.length > 400)) {
      const loaded = await load(kind, id);
      if (!loaded || !loaded.record) return notFound(res);
      return renderShow(req, res, 422, kind, loaded, '', [], {
        partnerErrors: ['Say why this partner is rejected (up to 400 characters).'], partnerId, partnerRemarks: remarks
      });
    }
    const changed = await eventPartnerModel.sasoDecide(id, partnerId, sasoStatus, req.user.id, sasoStatus === 'rejected' ? remarks : null);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Only a partner that accepted, of an activity waiting for SASO, can be verified or rejected, once.' };
      return res.redirect(303, `/saso/reviews/events/${id}`);
    }
    await auditModel.record(req, `saso.event.partner_${decision}`, {
      targetType: 'event', targetId: id, orgId: partner.lead_org_id, details: `partner ${partnerId}: ${name}`
    });
    await reviewHistoryModel.record({
      itemType: 'event', itemId: id, orgId: partner.lead_org_id, reviewerId: req.user.id, stage: 'saso', action: sasoStatus,
      remarks: sasoStatus === 'verified' ? `Co-host / partner ${name} verified.` : `Co-host / partner ${name} rejected: ${remarks}`
    });
    // Tell the lead organization's author, and the partner organization's President and VP
    const message = `SASO ${sasoStatus} ${name} as ${partner.partner_type} of "${partner.title}".`;
    await notify(partner.created_by, message, `/manage/events/${id}`, sasoStatus === 'rejected' ? [`Remarks: ${remarks}`] : []);
    if (partner.org_id) {
      for (const userId of await eventPartnerModel.listAnswerers(partner.org_id, req.app.locals.schoolYearOf())) {
        await notify(userId, message, '/manage/partner-events', sasoStatus === 'rejected' ? [`Remarks: ${remarks}`] : []);
      }
    }
    req.session.flash = { type: 'success', message: `${name} ${sasoStatus}.` };
    res.redirect(303, `/saso/reviews/events/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
