// The organization's Treasurer or President records membership dues (FR-DUE-01).
// Mounted in app.js with requireOrgRole('treasurer', 'president'). Every query uses req.org.id.
const express = require('express');
const duesModel = require('../models/duesModel');
const organizationModel = require('../models/organizationModel');
const auditModel = require('../models/auditModel');

const router = express.Router();

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

async function renderPage(req, res, status, errors, old = {}) {
  const schoolYear = req.app.locals.schoolYearOf();
  const members = await duesModel.listForOrg(req.org.id, schoolYear);
  const paid = members.filter((m) => m.amount !== null);
  const total = paid.reduce((sum, m) => sum + Number(m.amount), 0);
  // C71: the fee set in the council's Constitution and By-Laws, if known (pre-fills each amount)
  const org = await organizationModel.findById(req.org.id);
  const fee = org && org.semester_dues !== null ? Number(org.semester_dues) : null;
  res.status(status).render('manage/dues/index', {
    title: `${req.org.acronym} membership dues`, members, schoolYear, paidCount: paid.length, total, errors, old, today: today(), fee
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res, 200, []);
  } catch (err) {
    next(err);
  }
});

router.post('/:userId', async (req, res, next) => {
  try {
    const userId = parseId(req.params.userId);
    const old = { userId, amount: String(req.body.amount ?? '').trim(), paid_on: String(req.body.paid_on ?? '').trim() };
    const errors = [];
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(old.amount) || Number(old.amount) <= 0) {
      errors.push('Enter the amount in pesos, more than 0 (e.g. 50 or 50.00).');
    }
    if (!isValidDate(old.paid_on) || old.paid_on > today()) errors.push('Enter the date it was paid (not in the future).');
    if (errors.length > 0) return await renderPage(req, res, 422, errors, old);

    const changed = userId
      ? await duesModel.record(req.org.id, userId, req.app.locals.schoolYearOf(), Number(old.amount), old.paid_on, req.user.id)
      : 0;
    if (changed === 0) return res.status(404).render('errors/404', { title: 'Page not found' });
    await auditModel.record(req, 'org.dues.record', { targetType: 'user', targetId: userId, orgId: req.org.id, details: old.amount });
    req.session.flash = { type: 'success', message: 'Payment recorded.' };
    res.redirect(303, '/manage/dues');
  } catch (err) {
    next(err);
  }
});

router.post('/:userId/clear', async (req, res, next) => {
  try {
    const userId = parseId(req.params.userId);
    const changed = userId ? await duesModel.clear(req.org.id, userId, req.app.locals.schoolYearOf()) : 0;
    if (changed === 0) return res.status(404).render('errors/404', { title: 'Page not found' });
    await auditModel.record(req, 'org.dues.clear', { targetType: 'user', targetId: userId, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Payment removed.' };
    res.redirect(303, '/manage/dues');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
