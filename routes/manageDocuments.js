// Other SSC documents: the Secretary submits, ONLY the President publishes (decision C2-B).
// Mounted in app.js with requireOrgRole('secretary', 'president').
//   writers (Secretary, President): create, edit, delete drafts, submit
//   publisher (President): publish, return with remarks, unpublish
const express = require('express');
const { notifyAuthor } = require('../notify');
const documentModel = require('../models/documentModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const { requireOrgRole } = require('../middleware/auth');

const { attachmentUpload, readAttachment, sendAttachment, deleteAttachment } = require('../middleware/attachment');   // C76
const router = express.Router();

const BASE = '/manage/documents';
const STATUSES = ['draft', 'pending', 'published'];
const DOC_TYPES = ['minutes', 'memorandum', 'letter', 'other'];
const writersOnly = requireOrgRole('secretary', 'president');
const publisherOnly = requireOrgRole('president');

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

function validate(body) {
  const old = {
    title: String(body.title ?? '').trim(),
    doc_type: String(body.doc_type ?? '').trim(),
    body: String(body.body ?? '').trim()
  };
  const errors = [];
  if (old.title === '' || old.title.length > 150) {
    errors.push('Title is required (up to 150 characters).');
  }
  if (!DOC_TYPES.includes(old.doc_type)) {
    errors.push('Choose a document type from the list.');
  }
  if (old.body === '' || old.body.length > 10000) {
    errors.push('Document text is required (up to 10,000 characters).');
  }
  return { old, errors };
}

function toRecord(old) {
  return { title: old.title, docType: old.doc_type, body: old.body };
}

async function refuseOrNotFound(req, res, id, message) {
  const existing = await documentModel.findById(req.org.id, id);
  if (!existing) return notFound(res);
  req.session.flash = { type: 'error', message };
  res.redirect(303, `${BASE}/${id}`);
}

function renderForm(res, status, title, action, errors, old, remarks) {
  res.status(status).render('manage/documents/form', { title, action, errors, old, remarks, docTypes: DOC_TYPES });
}

router.get('/', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : '';
    const documents = await documentModel.listForManage(req.org.id, status);
    res.render('manage/documents/index', { title: 'Manage documents', documents, status });
  } catch (err) {
    next(err);
  }
});

router.get('/new', writersOnly, (req, res) => {
  renderForm(res, 200, 'New document', BASE, [], { doc_type: 'minutes' }, null);
});

// C76: writersOnly runs BEFORE multer, so nobody else can even send a file
router.post('/', writersOnly, attachmentUpload, async (req, res, next) => {
  try {
    const attachment = readAttachment(req);
    const { old, errors } = validate(req.body);
    if (attachment.error) errors.push(attachment.error);
    if (errors.length > 0) {
      if (attachment.file) deleteAttachment(attachment.file.name);
      return renderForm(res, 422, 'New document', BASE, errors, old, null);
    }
    const id = await documentModel.create(req.org.id, { ...toRecord(old), file: attachment.file }, req.user.id);
    req.session.flash = { type: 'success', message: 'Draft saved. Submit it to the President when it is ready.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const doc = id ? await documentModel.findById(req.org.id, id) : null;
    if (!doc) return notFound(res);
    res.render('manage/documents/show', {
      title: doc.title, doc, errors: [], oldRemarks: '',
      reviewTrail: await reviewHistoryModel.listFor('document', id, req.org.id)
    });
  } catch (err) {
    next(err);
  }
});

// C76: the attached file, for this organization's officers on this page (org_id = ? in the SQL)
router.get('/:id/file', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    sendAttachment(res, id ? await documentModel.findById(req.org.id, id) : null, notFound);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/edit', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const doc = id ? await documentModel.findById(req.org.id, id) : null;
    if (!doc) return notFound(res);
    if (doc.status !== 'draft') {
      req.session.flash = { type: 'error', message: 'Only drafts can be edited.' };
      return res.redirect(303, `${BASE}/${id}`);
    }
    renderForm(res, 200, 'Edit document', `${BASE}/${id}`, [], doc, doc.review_remarks);
  } catch (err) {
    next(err);
  }
});

router.post('/:id', writersOnly, attachmentUpload, async (req, res, next) => {
  try {
    const attachment = readAttachment(req);
    const id = parseId(req.params.id);
    if (!id) {
      if (attachment.file) deleteAttachment(attachment.file.name);
      return notFound(res);
    }
    const { old, errors } = validate(req.body);
    if (attachment.error) errors.push(attachment.error);
    const existing = await documentModel.findById(req.org.id, id);
    if (!existing || errors.length > 0) {
      if (attachment.file) deleteAttachment(attachment.file.name);
      if (!existing) return notFound(res);
      return renderForm(res, 422, 'Edit document', `${BASE}/${id}`, errors, { ...old, attachment_file: existing.attachment_file, attachment_label: existing.attachment_label }, existing.review_remarks);
    }
    const changed = await documentModel.updateDraft(req.org.id, id, toRecord(old));
    if (changed === 0) {
      if (attachment.file) deleteAttachment(attachment.file.name);
      return refuseOrNotFound(req, res, id, 'Only drafts can be edited.');
    }
    // C76: a new file replaces the old one; "Remove" clears it. The old file is deleted afterwards.
    if (attachment.file || req.body.removeFile === 'yes') {
      await documentModel.setAttachment(req.org.id, id, attachment.file || null);
      deleteAttachment(existing.attachment_file);
    }
    req.session.flash = { type: 'success', message: 'Draft updated.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/delete', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const existing = await documentModel.findById(req.org.id, id);
    const changed = await documentModel.deleteDraft(req.org.id, id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only drafts can be deleted. Published documents are unpublished instead.');
    deleteAttachment(existing && existing.attachment_file);   // C76
    req.session.flash = { type: 'success', message: 'Draft deleted.' };
    res.redirect(303, BASE);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/submit', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await documentModel.submit(req.org.id, id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only drafts can be submitted.');
    req.session.flash = { type: 'success', message: 'Submitted to the President for publishing.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/publish', publisherOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await documentModel.publish(req.org.id, id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only pending documents can be published.');
    await reviewHistoryModel.record({ itemType: 'document', itemId: id, orgId: req.org.id, reviewerId: req.user.id, stage: 'organization', action: 'approved' });
    const decided = await documentModel.findById(req.org.id, id);
    if (decided) await notifyAuthor(req, decided.created_by, `Your document "${decided.title}" was published.`, `/manage/documents/${decided.id}`);
    req.session.flash = { type: 'success', message: 'Document published on the SSC Documents page.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/return', publisherOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks === '' || remarks.length > 500) {
      const doc = await documentModel.findById(req.org.id, id);
      if (!doc) return notFound(res);
      return res.status(422).render('manage/documents/show', {
        title: doc.title, doc, oldRemarks: remarks,
        errors: ['Remarks are required when returning a draft (up to 500 characters).']
      });
    }
    const changed = await documentModel.returnToDraft(req.org.id, id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only pending documents can be returned.');
    await reviewHistoryModel.record({ itemType: 'document', itemId: id, orgId: req.org.id, reviewerId: req.user.id, stage: 'organization', action: 'returned', remarks });
    const decided = await documentModel.findById(req.org.id, id);
    if (decided) await notifyAuthor(req, decided.created_by, `Your document "${decided.title}" was returned to you with remarks.`, `/manage/documents/${decided.id}`);
    req.session.flash = { type: 'success', message: 'Returned to draft with your remarks.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/unpublish', publisherOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await documentModel.unpublish(req.org.id, id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only published documents can be unpublished.');
    req.session.flash = { type: 'success', message: 'Document unpublished. It is a draft again.' };
    res.redirect(303, `${BASE}/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
