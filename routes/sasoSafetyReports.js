// Safety reports (C89a): SASO staff see every filed report (incidents first) and the off-campus
// activities whose report is still missing. Read-only. Mounted in app.js with sasoStaff.
const express = require('express');
const safetyReportModel = require('../models/safetyReportModel');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const show = req.query.show === 'missing' ? 'missing' : 'filed';
    res.render('saso/safety-reports', {
      title: 'Safety reports',
      show,
      filed: show === 'filed' ? await safetyReportModel.listFiled() : [],
      missing: show === 'missing' ? await safetyReportModel.listMissing() : [],
      outcomes: safetyReportModel.OUTCOMES
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
