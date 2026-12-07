// SASO's blank forms (FR-FRM-01).
//   publicForms: GET /forms, the list anyone can download from (blank templates hold no personal data)
//   saso:        /saso/forms, mounted with requireRole('saso_admin') BEFORE multer runs (C13)
const fs = require('fs');
const path = require('path');
const express = require('express');
const formModel = require('../models/formModel');
const auditModel = require('../models/auditModel');
const { pdfUpload, isRealPdf, removeFiles } = require('../middleware/upload');

// File size for the download button ("PDF · 120 KB"); a missing file shows no size instead of failing the page
async function fileSize(filePath) {
  if (!/^\/uploads\/forms\/[\w.-]+\.pdf$/.test(String(filePath))) return null;
  try {
    const { size } = await fs.promises.stat(path.join(__dirname, '..', 'public', filePath));
    return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
  } catch (err) {
    return null;
  }
}

const publicForms = express.Router();
publicForms.get('/', async (req, res, next) => {
  try {
    const forms = await formModel.listActive();
    for (const f of forms) f.size = await fileSize(f.file_path);
    res.render('forms/index', { title: 'Forms', forms });
  } catch (err) {
    next(err);
  }
});

const saso = express.Router();
const uploadForm = pdfUpload('forms');

async function renderManage(res, status, old, errors) {
  const forms = await formModel.listAll();
  return res.status(status).render('saso/forms', { title: 'Manage forms', forms, old, errors });
}

saso.get('/', async (req, res, next) => {
  try {
    await renderManage(res, 200, {}, []);
  } catch (err) {
    next(err);
  }
});

saso.post('/', uploadForm, async (req, res, next) => {
  try {
    const old = {
      title: String(req.body.title ?? '').trim(),
      description: String(req.body.description ?? '').trim()
    };
    const errors = [];
    if (old.title === '' || old.title.length > 150) errors.push('Title is required (up to 150 characters).');
    if (old.description.length > 500) errors.push('Description must be 500 characters or fewer.');
    if (req.uploadError) errors.push(req.uploadError);
    else if (!req.file) errors.push('Choose a PDF file.');
    // The browser's file type can be faked: check the file's first bytes too (C13)
    else if (!isRealPdf(req.file.path)) errors.push('That file is not a real PDF.');
    if (errors.length > 0) {
      removeFiles([req.file]);
      return await renderManage(res, 422, old, errors);
    }
    const id = await formModel.create({ ...old, description: old.description || null }, `/uploads/forms/${req.file.filename}`, req.user.id);
    await auditModel.record(req, 'saso.form.create', { targetType: 'saso_form', targetId: id, details: old.title });
    req.session.flash = { type: 'success', message: 'Form published on the Forms page.' };
    res.redirect(303, '/saso/forms');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

async function setActive(req, res, next, active) {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const changed = id ? await formModel.setActive(id, active) : 0;
    if (changed === 0) return res.status(404).render('errors/404', { title: 'Page not found' });
    await auditModel.record(req, active ? 'saso.form.restore' : 'saso.form.retire', { targetType: 'saso_form', targetId: id });
    req.session.flash = { type: 'success', message: active ? 'Form listed again.' : 'Form retired from the Forms page.' };
    res.redirect(303, '/saso/forms');
  } catch (err) {
    next(err);
  }
}

saso.post('/:id/retire', (req, res, next) => setActive(req, res, next, false));
saso.post('/:id/restore', (req, res, next) => setActive(req, res, next, true));

module.exports = { publicForms, saso };
