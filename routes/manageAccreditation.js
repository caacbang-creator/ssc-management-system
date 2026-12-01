// An organization President applies for accreditation for the school year (C30a, FR-SA-01).
// Mounted in app.js with requireOrgRole(every officer position) (C76): every officer uploads the
// documents; only the President starts and submits the application (presidentOnly below).
// Every query uses req.org.id, so a President
// only ever sees and sends their own organization's application.
// C65: the President uploads each required document (PDF, JPG or PNG) with an optional expiry date.
// The role check at the mount runs BEFORE multer (C13), so nobody else can even send a file.
const fs = require('fs');
const path = require('path');
const express = require('express');
const accreditationModel = require('../models/accreditationModel');
const auditModel = require('../models/auditModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const { documentUpload, realDocumentType, removeFiles, privateDir } = require('../middleware/upload');

const router = express.Router();
const FOLDER = 'accreditation';
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };

// C76: starting and sending the application stay with the President (the Governor of a college council)
function presidentOnly(req, res, next) {
  if (req.org.position !== 'president') return res.status(403).render('errors/403', { title: 'Access denied' });
  next();
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// 'YYYY-MM-DD' that is a real calendar date
function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);   // UTC on both sides, so the time zone cannot shift the day
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function todayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function renderPage(req, res, httpStatus, oldRemarks, errors, uploadErrorKey = null) {
  const schoolYear = req.app.locals.schoolYearOf();
  const current = await accreditationModel.findForOrg(req.org.id, schoolYear);
  if (current) await accreditationModel.ensureItems(current.id);
  const items = current ? await accreditationModel.listItems(current.id) : [];
  const history = (await accreditationModel.listForOrg(req.org.id)).filter((a) => a.school_year !== schoolYear);
  res.status(httpStatus).render('manage/accreditation/index', {
    title: `${req.org.acronym} accreditation`,
    schoolYear, current, items, history,
    itemList: accreditationModel.ITEMS,
    deadline: await accreditationModel.findDeadline(schoolYear),
    oldRemarks: oldRemarks === null ? (current && current.org_remarks) || '' : oldRemarks,
    errors,
    uploadErrorKey,
    reviewTrail: current ? await reviewHistoryModel.listFor('accreditation', current.id, req.org.id) : []
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res, 200, null, []);
  } catch (err) {
    next(err);
  }
});

// Starts this school year's application as a draft (with the checklist)
router.post('/start', presidentOnly, async (req, res, next) => {
  try {
    try {
      await accreditationModel.create(req.org.id, req.app.locals.schoolYearOf());
      req.session.flash = { type: 'success', message: 'Application started. Upload each document, then send it to SASO.' };
    } catch (err) {
      // UNIQUE (org_id, school_year): one application per year
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      req.session.flash = { type: 'error', message: 'This school year already has an application.' };
    }
    res.redirect(303, '/manage/accreditation');
  } catch (err) {
    next(err);
  }
});

// ---------- Upload or replace one document (C65) ----------
router.post('/items/:key', documentUpload(FOLDER), async (req, res, next) => {
  const file = req.file;
  try {
    const key = req.params.key;
    if (!accreditationModel.ITEM_KEYS.includes(key)) {   // allow-list: an unknown key is not a page
      removeFiles([file]);
      return notFound(res);
    }
    const current = await accreditationModel.findForOrg(req.org.id, req.app.locals.schoolYearOf());
    if (!current) {
      removeFiles([file]);
      return notFound(res);
    }

    const validUntil = String(req.body.valid_until ?? '').trim();
    const errors = [];
    if (req.uploadError) errors.push(req.uploadError);
    else if (!file) errors.push('Choose a PDF, JPG or PNG file.');
    // The browser's type can be faked: the first bytes must say the same thing
    const realType = file ? realDocumentType(file.path) : null;
    if (file && realType !== path.extname(file.filename).slice(1)) {
      errors.push('That file is not a real PDF, JPG or PNG.');
    }
    if (validUntil !== '' && !isValidDate(validUntil)) errors.push('Enter a valid "valid until" date, or leave it empty.');
    else if (validUntil !== '' && validUntil < todayString()) errors.push('That document has already expired. Upload a current one.');
    if (errors.length > 0) {
      removeFiles([file]);
      return renderPage(req, res, 422, null, errors, key);
    }

    const { changed, oldFile } = await accreditationModel.attachFile(req.org.id, current.id, key, {
      fileName: file.filename, fileType: realType, validUntil: validUntil || null
    }, req.user.id);
    if (changed === 0) {
      removeFiles([file]);
      req.session.flash = { type: 'error', message: 'Documents can only be changed while the application is a draft or was returned.' };
      return res.redirect(303, '/manage/accreditation');
    }
    // The replaced file is no longer needed
    if (oldFile) fs.rm(path.join(privateDir(FOLDER), oldFile), { force: true }, () => {});
    await auditModel.record(req, 'org.accreditation.upload', { targetType: 'accreditation', targetId: current.id, orgId: req.org.id, details: key });
    const label = accreditationModel.ITEMS.find(([k]) => k === key)[1];
    req.session.flash = { type: 'success', message: `${label}: file uploaded.` };
    res.redirect(303, `/manage/accreditation#item-${key}`);
  } catch (err) {
    removeFiles([file]);
    next(err);
  }
});

// ---------- See one uploaded document (own organization only) ----------
router.get('/files/:key', async (req, res, next) => {
  try {
    const key = req.params.key;
    if (!accreditationModel.ITEM_KEYS.includes(key)) return notFound(res);
    const current = await accreditationModel.findForOrg(req.org.id, req.app.locals.schoolYearOf());
    const file = current ? await accreditationModel.findFile(current.id, key, req.org.id) : null;
    if (!file) return notFound(res);
    sendDocument(res, file, key);
  } catch (err) {
    next(err);
  }
});

// Shown inline (PDF viewer or image) with a safe, server-made file name. Shared with the SASO route.
function sendDocument(res, file, key) {
  const name = `${file.org_acronym}-${file.school_year}-${key}.${file.file_type}`.replace(/[^A-Za-z0-9._-]/g, '');
  res.set('Content-Type', MIME[file.file_type]);
  res.set('Content-Disposition', `inline; filename="${name}"`);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(privateDir(FOLDER), path.basename(file.file_name)), (err) => {
    if (err && !res.headersSent) notFound(res);
  });
}

// draft / returned -> submitted (every document uploaded, none expired)
router.post('/submit', presidentOnly, async (req, res, next) => {
  try {
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks.length > 1000) {
      return renderPage(req, res, 422, remarks, ['Your note to SASO must be 1000 characters or fewer.']);
    }
    const current = await accreditationModel.findForOrg(req.org.id, req.app.locals.schoolYearOf());
    if (!current) return notFound(res);
    await accreditationModel.ensureItems(current.id);
    const changed = await accreditationModel.submit(req.org.id, current.id, req.user.id, remarks || null);
    if (changed === 0) {
      const items = await accreditationModel.listItems(current.id);
      const notReady = items.filter((i) => i.state === 'missing' || i.state === 'expired').length;
      req.session.flash = {
        type: 'error',
        message: ['draft', 'returned'].includes(current.status) && notReady > 0
          ? `Upload every document first: ${notReady} still missing or expired.`
          : 'Only a draft or a returned application can be sent.'
      };
      return res.redirect(303, '/manage/accreditation');
    }
    await auditModel.record(req, 'org.accreditation.submit', { targetType: 'accreditation', targetId: current.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Sent to SASO. You will be told when they review it.' };
    res.redirect(303, '/manage/accreditation');
  } catch (err) {
    next(err);
  }
});

// C77: take a sent application back (submitted -> draft) to add or change documents, only while
// SASO has not started reviewing it. The President sends it again afterwards.
router.post('/withdraw', presidentOnly, async (req, res, next) => {
  try {
    const current = await accreditationModel.findForOrg(req.org.id, req.app.locals.schoolYearOf());
    if (!current) return notFound(res);
    const changed = await accreditationModel.withdraw(req.org.id, current.id);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Only an application SASO has not started reviewing can be taken back.' };
      return res.redirect(303, '/manage/accreditation');
    }
    await auditModel.record(req, 'org.accreditation.withdraw', { targetType: 'accreditation', targetId: current.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Taken back as a draft. Upload the documents, then send it to SASO again.' };
    res.redirect(303, '/manage/accreditation');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.sendDocument = sendDocument;
