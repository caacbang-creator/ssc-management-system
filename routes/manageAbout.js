// An organization President edits their organization's About page.
// Protected at the mount in app.js with requireOrgRole('president'); req.org is the active organization.
const express = require('express');
const aboutModel = require('../models/aboutModel');

const router = express.Router();

const LIMITS = { overview: 5000, mission: 2000, vision: 2000, goals: 5000, history: 5000 };

router.get('/', async (req, res, next) => {
  try {
    const about = await aboutModel.get(req.org.id);
    res.render('manage/about/edit', {
      title: `Edit About ${req.org.acronym}`,
      errors: [],
      old: about ? { ...about, history: about.history || '' } : { overview: '', mission: '', vision: '', goals: '', history: '' }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const old = {
      overview: String(req.body.overview ?? '').trim(),
      mission: String(req.body.mission ?? '').trim(),
      vision: String(req.body.vision ?? '').trim(),
      goals: String(req.body.goals ?? '').trim(),
      history: String(req.body.history ?? '').trim()   // C66: optional
    };

    const errors = [];
    if (old.overview === '' || old.overview.length > LIMITS.overview) {
      errors.push(`Overview is required (up to ${LIMITS.overview} characters).`);
    }
    if (old.mission === '' || old.mission.length > LIMITS.mission) {
      errors.push(`Mission is required (up to ${LIMITS.mission} characters).`);
    }
    if (old.vision === '' || old.vision.length > LIMITS.vision) {
      errors.push(`Vision is required (up to ${LIMITS.vision} characters).`);
    }
    if (old.goals === '' || old.goals.length > LIMITS.goals) {
      errors.push(`Goals are required (up to ${LIMITS.goals} characters).`);
    }
    if (old.history.length > LIMITS.history) {
      errors.push(`History must be ${LIMITS.history} characters or fewer.`);
    }
    if (errors.length > 0) {
      return res.status(422).render('manage/about/edit', { title: `Edit About ${req.org.acronym}`, errors, old });
    }

    await aboutModel.save(req.org.id, old, req.user.id);
    req.session.flash = { type: 'success', message: `About ${req.org.acronym} page updated.` };
    res.redirect(303, `/about?org=${req.org.id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
