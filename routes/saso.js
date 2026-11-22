// SASO home: what is waiting for the office, and the SASO decisions log.
// Mounted in app.js with requireRole('saso_moderator', 'saso_admin').
const express = require('express');
const nominationModel = require('../models/nominationModel');
const sasoReviewModel = require('../models/sasoReviewModel');
const auditModel = require('../models/auditModel');
const eventModel = require('../models/eventModel');
const evaluationModel = require('../models/evaluationModel');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const PAGE_SIZE = 50;

router.get('/', async (req, res, next) => {
  try {
    const counts = await sasoReviewModel.getCounts();
    const nominations = await nominationModel.listPending();   // handovers (C51)
    res.render('saso/index', { title: 'SASO office', counts, nominations });
  } catch (err) {
    next(err);
  }
});

// The SASO head sees the office's own decisions (actions starting with 'saso.')
router.get('/audit', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const page = /^[1-9]\d{0,4}$/.test(req.query.page) ? Number(req.query.page) : 1;
    const { rows, hasNext } = await auditModel.list('saso.', page, PAGE_SIZE);
    res.render('audit/index', { title: 'SASO decisions log', rows, page, hasNext, base: '/saso/audit' });
  } catch (err) {
    next(err);
  }
});

// Evaluation results of any organization's completed event (FR-EVL-02): averages and comments, no names
router.get('/events/:id/evaluations', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const owner = id ? await sasoReviewModel.findOwner('events', id) : null;
    const event = owner && owner.status === 'completed' ? await eventModel.findById(owner.org_id, id) : null;
    if (!event) return res.status(404).render('errors/404', { title: 'Page not found' });
    const summary = await evaluationModel.summary(id);
    res.render('evaluations/summary', {
      title: `Evaluations: ${event.title}`, event, summary, questions: evaluationModel.QUESTIONS,
      backHref: `/saso/organizations/${event.org_id}`, backLabel: 'Back to the organization'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
