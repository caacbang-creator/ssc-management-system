// C112: a logged-in user reports a photo, video or file (POST /reports). Mounted in app.js with requireLogin.
// One report per person per file. The first report tells the superadmin; the file is hidden only when
// REPORTS_TO_HOLD different people have reported it (one person alone cannot hide another person's photo).
// Only a file that really exists under public/uploads/ can be reported; the address comes from the page.
const express = require('express');
const fs = require('fs');
const path = require('path');
const uploadFlagModel = require('../models/uploadFlagModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { rateLimit } = require('../middleware/security');

const router = express.Router();
const reportLimit = rateLimit('upload-report', 10, 60);   // 10 reports an hour per person (W12)
const REASONS = { sexual: 'Sexual or nude', violent: 'Violent or gory', hateful: 'Hateful', other: 'Something else not fit for school' };
const FILE_PATTERN = /^\/uploads\/[a-z-]+\/[A-Za-z0-9._-]+$/;

// Back to the page the report came from: only an address of this site (no open redirect)
function backTo(value) {
  const v = String(value ?? '');
  return /^\/(?!\/)[\w\-./?=&%#]*$/.test(v) && v.length <= 200 ? v : '/';
}

router.post('/', reportLimit, async (req, res, next) => {
  try {
    const file = String(req.body.file ?? '');
    const reason = String(req.body.reason ?? '');
    const back = backTo(req.body.back);
    const onDisk = FILE_PATTERN.test(file) && fs.existsSync(path.join(__dirname, '..', 'public', file));
    if (!onDisk || !REASONS[reason]) {
      req.session.flash = { type: 'error', message: 'That report could not be sent. Choose a reason and try again.' };
      return res.redirect(303, back);
    }
    const result = await uploadFlagModel.report(file, req.user.id, reason);
    if (result.counted) {
      await auditModel.record(req, 'upload.report', { targetType: 'upload', targetId: result.id, details: reason });
      const message = result.held
        ? `A file was reported by ${uploadFlagModel.REPORTS_TO_HOLD} people and is now hidden. Please review it.`
        : `A file was reported (${REASONS[reason].toLowerCase()}). Please review it.`;
      for (const admin of await userModel.listActiveSuperadmins()) {
        await notify(admin.id, message, '/admin/uploads');
      }
    }
    req.session.flash = { type: 'success', message: 'Thank you. The system administrator will look at it.' };
    res.redirect(303, back);
  } catch (err) {
    next(err);
  }
});

module.exports = { router, REASONS };
