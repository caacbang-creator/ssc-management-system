// Compliance pages (FR-CMP-01/02, FR-ACT-04).
//   saso:         every organization (mounted at /saso/compliance with requireRole for SASO staff)
//   organization: the President's own organization only (mounted at /manage/compliance with
//                 requireOrgRole('president'); every query uses req.org.id)
const express = require('express');
const complianceModel = require('../models/complianceModel');
const { REPORT_DUE_DAYS } = require('../models/eventModel');

const saso = express.Router();
saso.get('/', async (req, res, next) => {
  try {
    const schoolYear = req.app.locals.schoolYearOf();
    const rows = await complianceModel.listAll(schoolYear);
    const overdue = await complianceModel.listOverdueEvents();
    res.render('compliance/saso', { title: 'Compliance', rows, overdue, schoolYear, dueDays: REPORT_DUE_DAYS });
  } catch (err) {
    next(err);
  }
});

const organization = express.Router();
organization.get('/', async (req, res, next) => {
  try {
    const schoolYear = req.app.locals.schoolYearOf();
    const row = await complianceModel.findForOrg(req.org.id, schoolYear);
    const overdue = await complianceModel.listOverdueEvents(req.org.id);
    res.render('compliance/organization', { title: `${req.org.acronym} compliance`, row, overdue, schoolYear, dueDays: REPORT_DUE_DAYS });
  } catch (err) {
    next(err);
  }
});

module.exports = { saso, organization };
