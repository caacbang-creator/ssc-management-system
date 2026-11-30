// SASO records warnings, violations and sanctions against an organization (C67).
// Mounted in app.js at /saso/violations with requireRole('saso_moderator', 'saso_admin').
//   GET  /saso/violations          list, with filters (?org= ?kind= ?status=) and the "record" form
//   POST /saso/violations          record one (moderator or admin)
//   GET  /saso/violations/:id      one record
//   POST /saso/violations/:id/lift lift it with remarks (SASO admin only)
// The organization's President is notified of both. Nothing here is ever public.
const express = require('express');
const violationModel = require('../models/violationModel');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const KIND_LABELS = { warning: 'Warning', violation: 'Violation', sanction: 'Sanction' };
const BLANK = { org_id: '', kind: 'warning', title: '', details: '', incident_date: '', sanction_until: '' };

function parseId(value) {
  return /^[1-9]\d*$/.test(String(value)) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);   // UTC on both sides, so the time zone cannot shift the day
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function todayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The filters, allow-listed: only a real organization id, a known kind and status
function readFilters(query, organizations) {
  const orgId = parseId(query.org);
  return {
    orgId: organizations.some((o) => o.id === orgId) ? orgId : null,
    kind: violationModel.KINDS.includes(query.kind) ? query.kind : '',
    status: violationModel.STATUSES.includes(query.status) ? query.status : ''
  };
}

async function renderList(req, res, httpStatus, old, errors) {
  const organizations = await organizationModel.listAllNames();
  const filters = readFilters(req.query, organizations);
  const violations = await violationModel.listForSaso(filters);
  res.status(httpStatus).render('saso/violations/index', {
    title: 'Violations', violations, organizations, filters, kindLabels: KIND_LABELS,
    old: old || { ...BLANK, org_id: filters.orgId ? String(filters.orgId) : '' },
    errors
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderList(req, res, 200, null, []);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const old = {
      org_id: String(req.body.org_id ?? '').trim(),
      kind: String(req.body.kind ?? '').trim(),
      title: String(req.body.title ?? '').trim(),
      details: String(req.body.details ?? '').trim(),
      incident_date: String(req.body.incident_date ?? '').trim(),
      sanction_until: String(req.body.sanction_until ?? '').trim()
    };
    const errors = [];
    const org = parseId(old.org_id) ? await organizationModel.findById(Number(old.org_id)) : null;
    if (!org) errors.push('Choose the organization.');
    if (!violationModel.KINDS.includes(old.kind)) errors.push('Choose warning, violation or sanction.');
    if (old.title === '' || old.title.length > 150) errors.push('The title is required (up to 150 characters).');
    if (old.details === '' || old.details.length > 2000) errors.push('The details are required (up to 2,000 characters).');
    if (!isValidDate(old.incident_date)) errors.push('Enter the date it happened.');
    else if (old.incident_date > todayString()) errors.push('The date it happened cannot be in the future.');
    if (old.sanction_until !== '') {
      if (old.kind !== 'sanction') errors.push('"Until" is only for a sanction. Leave it empty for a warning or a violation.');
      else if (!isValidDate(old.sanction_until)) errors.push('Enter a valid "until" date, or leave it empty.');
      else if (isValidDate(old.incident_date) && old.sanction_until < old.incident_date) errors.push('"Until" cannot be before the date it happened.');
    }
    if (errors.length > 0) return renderList(req, res, 422, old, errors);

    const id = await violationModel.create({
      orgId: org.id, kind: old.kind, title: old.title, details: old.details,
      incidentDate: old.incident_date, sanctionUntil: old.sanction_until || null
    }, req.user.id);
    await auditModel.record(req, 'saso.violation.record', { targetType: 'violation', targetId: id, orgId: org.id, details: old.kind });
    const [president] = await orgMemberModel.listPresidents([org.id], req.app.locals.schoolYearOf());
    if (president) {
      await notify(president.user_id, `SASO recorded a ${old.kind} against ${org.acronym}: ${old.title}`.slice(0, 255),
        '/manage/violations', ['Open the Violations page to read the details.']);
    }
    req.session.flash = { type: 'success', message: `${KIND_LABELS[old.kind]} recorded for ${org.acronym}. The President was notified.` };
    res.redirect(303, `/saso/violations/${id}`);
  } catch (err) {
    next(err);
  }
});

async function renderShow(res, httpStatus, v, oldRemarks, errors) {
  return res.status(httpStatus).render('saso/violations/show', {
    title: `${KIND_LABELS[v.kind]}: ${v.org_acronym}`, v, kindLabels: KIND_LABELS, oldRemarks, errors
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const v = id ? await violationModel.findForSaso(id) : null;
    if (!v) return notFound(res);
    await renderShow(res, 200, v, '', []);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/lift', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const v = id ? await violationModel.findForSaso(id) : null;
    if (!v) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks === '' || remarks.length > 500) {
      return renderShow(res, 422, v, remarks, ['Say why it is lifted (up to 500 characters).']);
    }
    const changed = await violationModel.lift(id, req.user.id, remarks);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'This record was already lifted.' };
      return res.redirect(303, `/saso/violations/${id}`);
    }
    await auditModel.record(req, 'saso.violation.lift', { targetType: 'violation', targetId: id, orgId: v.org_id });
    const [president] = await orgMemberModel.listPresidents([v.org_id], req.app.locals.schoolYearOf());
    if (president) {
      await notify(president.user_id, `SASO lifted the ${v.kind} against ${v.org_acronym}: ${v.title}`.slice(0, 255), '/manage/violations');
    }
    req.session.flash = { type: 'success', message: 'Lifted. The President was notified.' };
    res.redirect(303, `/saso/violations/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.KIND_LABELS = KIND_LABELS;
