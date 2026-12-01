// SASO memos to organizations (FR-MEM-01/02). Mounted in app.js with requireRole for SASO staff:
// the moderator and the head may both post memos and follow who acknowledged them.
const express = require('express');
const memoModel = require('../models/memoModel');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');

const { attachmentUpload, readAttachment, sendAttachment, deleteAttachment } = require('../middleware/attachment');   // C76
const router = express.Router();

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const memos = await memoModel.listForSaso();
    res.render('saso/memos/index', { title: 'Memos', memos });
  } catch (err) {
    next(err);
  }
});

async function renderForm(res, status, old, errors) {
  const organizations = await organizationModel.listPublicNames();
  return res.status(status).render('saso/memos/new', { title: 'New memo', old, errors, organizations });
}

router.get('/new', async (req, res, next) => {
  try {
    await renderForm(res, 200, { audience: 'all', orgIds: [] }, []);
  } catch (err) {
    next(err);
  }
});

// C76: the form may carry one attached file. The mount (SASO staff only) runs before multer.
router.post('/', attachmentUpload, async (req, res, next) => {
  try {
    const attachment = readAttachment(req);
    const old = {
      title: String(req.body.title ?? '').trim(),
      body: String(req.body.body ?? '').trim(),
      audience: req.body.audience === 'selected' ? 'selected' : 'all',
      orgIds: [].concat(req.body.orgIds || []).map(String)
    };
    const errors = [];
    if (old.title === '' || old.title.length > 150) errors.push('Title is required (up to 150 characters).');
    if (old.body === '' || old.body.length > 10000) errors.push('The memo text is required (up to 10,000 characters).');
    // Only organizations the public may see can receive memos; any other id in the form is ignored
    const organizations = await organizationModel.listPublicNames();
    const allowed = organizations.map((o) => o.id);
    const targets = old.audience === 'all'
      ? allowed
      : allowed.filter((id) => old.orgIds.includes(String(id)));
    if (targets.length === 0) errors.push('Choose at least one organization.');
    if (attachment.error) errors.push(attachment.error);
    if (errors.length > 0) {
      // A saved file is not kept when the form is refused (the browser asks for it again)
      if (attachment.file) deleteAttachment(attachment.file.name);
      return await renderForm(res, 422, old, errors);
    }

    const id = await memoModel.create({ ...old, file: attachment.file }, req.user.id, targets);
    await auditModel.record(req, 'saso.memo.create', { targetType: 'memo', targetId: id, details: `${targets.length} organizations` });
    // Each addressed organization's President is told (FR-NOT-01)
    for (const p of await orgMemberModel.listPresidents(targets, req.app.locals.schoolYearOf())) {
      await notify(p.user_id, `New memo from SASO: "${old.title}". Please read and acknowledge it.`, `/manage/memos/${id}`);
    }
    req.session.flash = { type: 'success', message: `Memo sent to ${targets.length} organization${targets.length === 1 ? '' : 's'}.` };
    res.redirect(303, `/saso/memos/${id}`);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const memo = id ? await memoModel.findForSaso(id) : null;
    if (!memo) return notFound(res);
    res.render('saso/memos/show', { title: memo.title, memo });
  } catch (err) {
    next(err);
  }
});

// C76: the attached file, for SASO staff (the mount checks the role)
router.get('/:id/file', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    sendAttachment(res, id ? await memoModel.findForSaso(id) : null, notFound);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
