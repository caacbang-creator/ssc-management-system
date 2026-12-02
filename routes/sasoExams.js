// Exam periods (C86, Student Handbook ch. 6, 3b): SASO staff enter the major examinations; no activity
// may be scheduled during them or in the week before (checked on every event form, manageEvents.js).
// Mounted in app.js with sasoStaff (moderator and head).
const express = require('express');
const examPeriodModel = require('../models/examPeriodModel');
const auditModel = require('../models/auditModel');

const router = express.Router();
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value) {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

async function renderPage(res, status, old, errors) {
  res.status(status).render('saso/exams', {
    title: 'Exam periods', periods: await examPeriodModel.listUpcoming(), old, errors, weekBefore: examPeriodModel.WEEK_BEFORE
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(res, 200, {}, []);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const old = {
      label: String(req.body.label ?? '').trim(),
      start_date: String(req.body.start_date ?? '').trim(),
      end_date: String(req.body.end_date ?? '').trim()
    };
    const errors = [];
    if (old.label === '' || old.label.length > 60) errors.push('Name the exams (up to 60 characters), e.g. "First semester midterms".');
    if (!isValidDate(old.start_date)) errors.push('Enter the first day of the exams.');
    if (!isValidDate(old.end_date)) errors.push('Enter the last day of the exams.');
    else if (isValidDate(old.start_date) && old.end_date < old.start_date) errors.push('The last day cannot be before the first day.');
    if (errors.length > 0) return renderPage(res, 422, old, errors);
    const id = await examPeriodModel.create(old.label, old.start_date, old.end_date, req.user.id);
    await auditModel.record(req, 'saso.exams.create', { targetType: 'exam_period', targetId: id, details: `${old.label} ${old.start_date}..${old.end_date}` });
    req.session.flash = { type: 'success', message: `${old.label} saved. Activities cannot be scheduled from a week before it.` };
    res.redirect(303, '/saso/exams');
  } catch (err) {
    next(err);
  }
});

router.post('/:id/delete', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const changed = id ? await examPeriodModel.remove(id) : 0;
    if (changed === 0) return res.status(404).render('errors/404', { title: 'Page not found' });
    await auditModel.record(req, 'saso.exams.delete', { targetType: 'exam_period', targetId: id });
    req.session.flash = { type: 'success', message: 'Exam period removed.' };
    res.redirect(303, '/saso/exams');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
