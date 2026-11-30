// An organization President edits their organization's public profile (CLAUDE.md §4a) and logo
// (FR-DIR-01). Mounted in app.js with requireOrgRole('president'), so the role is checked BEFORE
// multer reads any file (C13). Every query uses req.org.id: never an id from the form.
const express = require('express');
const organizationModel = require('../models/organizationModel');
const auditModel = require('../models/auditModel');
const { singlePhotoUpload, isRealImage, removeFiles, removeUploadedPhoto } = require('../middleware/upload');

const router = express.Router();
const logoUpload = singlePhotoUpload('logos');
const coverUpload = singlePhotoUpload('covers');   // C66: the wide photo on the organization page
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)+[a-z]{2,}$/;

async function renderPage(req, res, status, old, errors) {
  const org = await organizationModel.findById(req.org.id);
  return res.status(status).render('manage/org-profile', {
    title: `${org.acronym} profile`,
    org,
    old: old || { description: org.description || '', adviserName: org.adviser_name || '', adviserEmail: org.adviser_email || '' },
    errors
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res, 200, null, []);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const old = {
      description: String(req.body.description ?? '').trim(),
      adviserName: String(req.body.adviserName ?? '').trim(),
      adviserEmail: String(req.body.adviserEmail ?? '').trim().toLowerCase()
    };
    const errors = [];
    if (old.description.length > 1000) errors.push('The description must be 1,000 characters or fewer.');
    if (old.adviserName.length > 120) errors.push("The adviser's name must be 120 characters or fewer.");
    if (old.adviserEmail && (old.adviserEmail.length > 120 || !EMAIL_PATTERN.test(old.adviserEmail))) {
      errors.push("Enter a valid adviser's e-mail, or leave it empty.");
    }
    if (errors.length > 0) return await renderPage(req, res, 422, old, errors);
    await organizationModel.updateProfile(req.org.id, {
      description: old.description || null, adviserName: old.adviserName || null, adviserEmail: old.adviserEmail || null
    });
    await auditModel.record(req, 'org.profile.update', { targetType: 'organization', targetId: req.org.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Profile saved. It shows on your organization page.' };
    res.redirect(303, '/manage/org-profile');
  } catch (err) {
    next(err);
  }
});

router.post('/logo', logoUpload, async (req, res, next) => {
  try {
    const errors = [];
    if (req.uploadError) errors.push(req.uploadError);
    else if (!req.file) errors.push(req.skippedFiles ? 'The logo must be a JPG, PNG or WebP image.' : 'Choose an image.');
    // The browser's file type can be faked: check the file's first bytes too (C13)
    else if (!isRealImage(req.file.path)) errors.push('That file is not a real JPG, PNG or WebP image.');
    if (errors.length > 0) {
      removeFiles([req.file]);
      return await renderPage(req, res, 422, null, errors);
    }
    const previous = await organizationModel.setLogo(req.org.id, `/uploads/logos/${req.file.filename}`);
    if (previous) removeUploadedPhoto(previous);   // only files under /uploads/ are ever deleted
    await auditModel.record(req, 'org.logo.update', { targetType: 'organization', targetId: req.org.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Logo updated.' };
    res.redirect(303, '/manage/org-profile');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

router.post('/logo/remove', async (req, res, next) => {
  try {
    const previous = await organizationModel.setLogo(req.org.id, null);
    if (previous) removeUploadedPhoto(previous);
    req.session.flash = { type: 'success', message: 'Logo removed. Your acronym is shown instead.' };
    res.redirect(303, '/manage/org-profile');
  } catch (err) {
    next(err);
  }
});

// ---------- Cover photo (C66): same rules as the logo ----------
router.post('/cover', coverUpload, async (req, res, next) => {
  try {
    const errors = [];
    if (req.uploadError) errors.push(req.uploadError);
    else if (!req.file) errors.push(req.skippedFiles ? 'The cover photo must be a JPG, PNG or WebP image.' : 'Choose an image.');
    else if (!isRealImage(req.file.path)) errors.push('That file is not a real JPG, PNG or WebP image.');
    if (errors.length > 0) {
      removeFiles([req.file]);
      return await renderPage(req, res, 422, null, errors);
    }
    const previous = await organizationModel.setCover(req.org.id, `/uploads/covers/${req.file.filename}`);
    if (previous) removeUploadedPhoto(previous);
    await auditModel.record(req, 'org.cover.update', { targetType: 'organization', targetId: req.org.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Cover photo updated.' };
    res.redirect(303, '/manage/org-profile');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

router.post('/cover/remove', async (req, res, next) => {
  try {
    const previous = await organizationModel.setCover(req.org.id, null);
    if (previous) removeUploadedPhoto(previous);
    req.session.flash = { type: 'success', message: 'Cover photo removed.' };
    res.redirect(303, '/manage/org-profile');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
