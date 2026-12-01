// Public: an organization's officer directory (no login needed). ?org= picks the organization;
// without it the SSC is shown (middleware/publicOrg.js).
const express = require('express');
const officerModel = require('../models/officerModel');
const { publicOrg } = require('../middleware/publicOrg');

const router = express.Router();

router.get('/', publicOrg, async (req, res, next) => {
  try {
    const officers = await officerModel.listAll(req.publicOrg.id);
    res.render('officers/index', { title: `${req.publicOrg.acronym} officers`, officers });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
