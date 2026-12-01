// An organization President reads the warnings, violations and sanctions SASO recorded against
// their own organization (C67). Read-only. Mounted in app.js with requireOrgRole('president');
// the query uses req.org.id, so another organization's records can never appear here.
const express = require('express');
const violationModel = require('../models/violationModel');
const { KIND_LABELS } = require('./sasoViolations');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const violations = await violationModel.listForOrg(req.org.id);
    res.render('manage/violations', {
      title: `${req.org.acronym} violations`, violations, kindLabels: KIND_LABELS
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
