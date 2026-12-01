// An organization President reads and acknowledges SASO's memos (FR-MEM-02).
// Mounted in app.js with requireOrgRole('president'). Every query uses req.org.id, so a memo
// addressed only to another organization is a 404.
const express = require('express');
const memoModel = require('../models/memoModel');
const auditModel = require('../models/auditModel');
const { sendAttachment } = require('../middleware/attachment');   // C76

const router = express.Router();

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const memos = await memoModel.listForOrg(req.org.id);
    res.render('manage/memos/index', { title: 'Memos from SASO', memos });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const memo = id ? await memoModel.findForOrg(req.org.id, id) : null;
    if (!memo) return notFound(res);
    res.render('manage/memos/show', { title: memo.title, memo });
  } catch (err) {
    next(err);
  }
});

// C76: the attached file, only for an organization the memo was sent to (org_id = ? in the SQL)
router.get('/:id/file', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    sendAttachment(res, id ? await memoModel.findForOrg(req.org.id, id) : null, notFound);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/acknowledge', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const memo = id ? await memoModel.findForOrg(req.org.id, id) : null;
    if (!memo) return notFound(res);
    const changed = await memoModel.acknowledge(req.org.id, id, req.user.id);
    if (changed === 1) {
      await auditModel.record(req, 'org.memo.acknowledge', { targetType: 'memo', targetId: id, orgId: req.org.id });
    }
    req.session.flash = changed === 1
      ? { type: 'success', message: 'Memo acknowledged. SASO can see it.' }
      : { type: 'error', message: 'This memo was already acknowledged.' };
    res.redirect(303, `/manage/memos/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
