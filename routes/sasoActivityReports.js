// SASO checks post-activity (accomplishment) reports (C68), step 6 of the event workflow.
// Mounted in app.js at /saso/activity-reports with requireRole('saso_moderator', 'saso_admin').
//   GET  /                     the queue (?status=pending|returned|verified)
//   GET  /:id                  one report: write-up, attendance, check-ins, photos
//   POST /:id/return           back to the organization with remarks (moderator or admin)
//   POST /:id/verify           final: verified, the report is locked (SASO admin only)
const express = require('express');
const eventModel = require('../models/eventModel');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const STATUSES = ['pending', 'returned', 'verified'];

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'pending';
    const reports = await eventModel.listReportQueue(status);
    res.render('saso/activity-reports/index', { title: 'Post-activity reports', reports, status });
  } catch (err) {
    next(err);
  }
});

function renderShow(res, httpStatus, report, oldRemarks, errors) {
  return res.status(httpStatus).render('saso/activity-reports/show', {
    title: `Report: ${report.title}`, report, oldRemarks, errors
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const report = id ? await eventModel.findReportForSaso(id) : null;
    if (!report) return notFound(res);
    renderShow(res, 200, report, '', []);
  } catch (err) {
    next(err);
  }
});

// The event's author and the organization's President hear the decision (never fails the action)
async function tellOrganization(req, report, message, lines) {
  const [president] = await orgMemberModel.listPresidents([report.org_id], req.app.locals.schoolYearOf());
  const people = new Set([report.created_by, president ? president.user_id : null].filter(Boolean));
  for (const userId of people) await notify(userId, message.slice(0, 255), `/manage/events/${report.id}`, lines);
}

// A status change matched no row: unknown id -> 404, otherwise a clear message
async function refuseOrNotFound(req, res, id, message) {
  const report = await eventModel.findReportForSaso(id);
  if (!report) return notFound(res);
  req.session.flash = { type: 'error', message };
  res.redirect(303, `/saso/activity-reports/${id}`);
}

router.post('/:id/return', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const report = id ? await eventModel.findReportForSaso(id) : null;
    if (!report) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks === '' || remarks.length > 500) {
      return renderShow(res, 422, report, remarks, ['Remarks are required (up to 500 characters): say what the organization must fix.']);
    }
    const changed = await eventModel.returnReport(id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only a report waiting for SASO can be returned.');
    await auditModel.record(req, 'saso.activity_report.return', { targetType: 'event', targetId: id, orgId: report.org_id });
    await reviewHistoryModel.record({ itemType: 'event', itemId: id, orgId: report.org_id, reviewerId: req.user.id, stage: 'saso', action: 'returned', remarks: `Post-activity report: ${remarks}`.slice(0, 500) });
    await tellOrganization(req, report, `SASO returned the post-activity report of "${report.title}".`, [`Remarks: ${remarks}`]);
    req.session.flash = { type: 'success', message: 'Returned to the organization with your remarks.' };
    res.redirect(303, `/saso/activity-reports/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/verify', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const report = id ? await eventModel.findReportForSaso(id) : null;
    if (!report) return notFound(res);
    const changed = await eventModel.verifyReport(id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only a report waiting for SASO can be verified.');
    await auditModel.record(req, 'saso.activity_report.verify', { targetType: 'event', targetId: id, orgId: report.org_id });
    await reviewHistoryModel.record({ itemType: 'event', itemId: id, orgId: report.org_id, reviewerId: req.user.id, stage: 'saso', action: 'verified' });
    await tellOrganization(req, report, `SASO verified the post-activity report of "${report.title}".`, []);
    req.session.flash = { type: 'success', message: 'Report verified. It is now final.' };
    res.redirect(303, `/saso/activity-reports/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
