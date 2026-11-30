// SASO reviews budget proposals (C69). Mounted in app.js at /saso/budgets with
// requireRole('saso_moderator', 'saso_admin').
//   GET  /                          proposals sent to SASO (?status=submitted|returned|approved)
//   GET  /:orgId/:year              one proposal with its lines
//   POST /:orgId/:year/return       back to the organization with remarks (moderator or admin)
//   POST /:orgId/:year/approve      final (SASO admin only)
// A draft is never shown to SASO (404). The organization's President is notified of each decision.
const express = require('express');
const annualBudgetModel = require('../models/annualBudgetModel');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const STATUSES = ['submitted', 'returned', 'approved'];

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// The two URL parts, checked: a positive id and a school year like 2026-2027
function readKey(params) {
  const orgId = /^[1-9]\d*$/.test(params.orgId) ? Number(params.orgId) : null;
  const year = /^\d{4}-\d{4}$/.test(params.year) ? params.year : null;
  return orgId && year ? { orgId, year } : null;
}

router.get('/', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'submitted';
    const budgets = await annualBudgetModel.listForSaso(status);
    res.render('saso/budgets/index', { title: 'Budget proposals', budgets, status });
  } catch (err) {
    next(err);
  }
});

async function renderShow(res, httpStatus, budget, oldRemarks, errors) {
  const items = await annualBudgetModel.listItems(budget.org_id, budget.school_year);
  return res.status(httpStatus).render('saso/budgets/show', {
    title: `${budget.org_acronym} budget ${budget.school_year}`, budget, items, oldRemarks, errors
  });
}

router.get('/:orgId/:year', async (req, res, next) => {
  try {
    const key = readKey(req.params);
    const budget = key ? await annualBudgetModel.findForSaso(key.orgId, key.year) : null;
    if (!budget) return notFound(res);
    await renderShow(res, 200, budget, '', []);
  } catch (err) {
    next(err);
  }
});

async function tellPresident(req, budget, message, lines = []) {
  const [president] = await orgMemberModel.listPresidents([budget.org_id], req.app.locals.schoolYearOf());
  if (president) await notify(president.user_id, message.slice(0, 255), '/manage/financial-reports/budget', lines);
}

router.post('/:orgId/:year/return', async (req, res, next) => {
  try {
    const key = readKey(req.params);
    const budget = key ? await annualBudgetModel.findForSaso(key.orgId, key.year) : null;
    if (!budget) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks === '' || remarks.length > 500) {
      return renderShow(res, 422, budget, remarks, ['Remarks are required (up to 500 characters): say what must change.']);
    }
    const changed = await annualBudgetModel.returnToOrg(key.orgId, key.year, req.user.id, remarks);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Only a budget waiting for SASO can be returned.' };
      return res.redirect(303, `/saso/budgets/${key.orgId}/${key.year}`);
    }
    await auditModel.record(req, 'saso.budget.return', { targetType: 'budget', orgId: key.orgId, details: key.year });
    await tellPresident(req, budget, `SASO returned the ${budget.org_acronym} budget proposal for ${key.year}.`, [`Remarks: ${remarks}`]);
    req.session.flash = { type: 'success', message: 'Returned to the organization with your remarks.' };
    res.redirect(303, `/saso/budgets/${key.orgId}/${key.year}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:orgId/:year/approve', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const key = readKey(req.params);
    const budget = key ? await annualBudgetModel.findForSaso(key.orgId, key.year) : null;
    if (!budget) return notFound(res);
    const changed = await annualBudgetModel.approve(key.orgId, key.year, req.user.id);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Only a budget waiting for SASO can be approved.' };
      return res.redirect(303, `/saso/budgets/${key.orgId}/${key.year}`);
    }
    await auditModel.record(req, 'saso.budget.approve', { targetType: 'budget', orgId: key.orgId, details: key.year });
    await tellPresident(req, budget, `SASO approved the ${budget.org_acronym} budget for ${key.year}.`);
    req.session.flash = { type: 'success', message: 'Budget approved. It is now the official budget for the year.' };
    res.redirect(303, `/saso/budgets/${key.orgId}/${key.year}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
