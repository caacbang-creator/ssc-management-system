// SASO home: what is waiting for the office, and the SASO decisions log.
// Mounted in app.js with requireRole('saso_moderator', 'saso_admin').
const express = require('express');
const sasoReviewModel = require('../models/sasoReviewModel');
const auditModel = require('../models/auditModel');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const PAGE_SIZE = 50;

router.get('/', async (req, res, next) => {
  try {
    const counts = await sasoReviewModel.getCounts();
    res.render('saso/index', { title: 'SASO office', counts });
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

module.exports = router;
