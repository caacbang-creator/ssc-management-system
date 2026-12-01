// Public: an organization's About page (no login needed). ?org= picks the organization;
// without it the SSC is shown (middleware/publicOrg.js).
const express = require('express');
const aboutModel = require('../models/aboutModel');
const officerModel = require('../models/officerModel');
const eventPhotoModel = require('../models/eventPhotoModel');
const { publicOrg } = require('../middleware/publicOrg');

const router = express.Router();

router.get('/', publicOrg, async (req, res, next) => {
  try {
    const org = req.publicOrg;
    const about = await aboutModel.get(org.id);
    const officers = await officerModel.listAll(org.id);
    // Recent event photos: one for the header background, the rest for the photo strip
    const photos = await eventPhotoModel.listRecent(org.id, 6);
    res.render('about/index', { title: `About ${org.acronym}`, about, officers, photos });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
