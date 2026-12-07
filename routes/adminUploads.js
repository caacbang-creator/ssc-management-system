// C112, C113: the superadmin's review of reported uploads (held = reported by several people). Mounted in app.js under /admin with
// requireRole('superadmin') and requireRecentPassword, like the other system pages.
//   GET  /admin/uploads               held first, then reported; the last decisions below
//   GET  /admin/uploads/:id/file      the real file, for the superadmin only (everyone else gets "Under review")
//   POST /admin/uploads/:id/release   it is fine: shown again
//   POST /admin/uploads/:id/delete    it breaks the rules: the file is deleted and stays hidden for good
// This is a system safety task (like locking an account), not a review of an organization's records (C32).
const express = require('express');
const fs = require('fs');
const path = require('path');
const uploadFlagModel = require('../models/uploadFlagModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');

const router = express.Router();
const PUBLIC_KEY = /^\/uploads\/([a-z-]+)\/([A-Za-z0-9._-]+)$/;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// The file on disk for a key, or null. Only public/uploads/; the name is reduced to its base name.
function diskPathOf(fileKey) {
  const m = PUBLIC_KEY.exec(fileKey);
  return m ? path.join(__dirname, '..', 'public', 'uploads', m[1], path.basename(m[2])) : null;
}

// What kind of file, for the review page (a picture is shown, anything else is a link)
function kindOf(fileKey) {
  const ext = path.extname(fileKey).toLowerCase();
  if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) return 'picture';
  if (ext === '.pdf') return 'PDF';
  if (['.mp4', '.webm', '.mov'].includes(ext)) return 'video';
  return 'file';
}

function withDetails(flag) {
  const disk = diskPathOf(flag.file_key);
  return { ...flag, kind: kindOf(flag.file_key), onDisk: Boolean(disk && fs.existsSync(disk)) };
}

router.get('/uploads', async (req, res, next) => {
  try {
    const open = (await uploadFlagModel.listOpen()).map(withDetails);
    const reviewed = (await uploadFlagModel.listReviewed()).map(withDetails);
    res.render('admin/uploads', {
      title: 'Flagged uploads', open, reviewed, reportsToHold: uploadFlagModel.REPORTS_TO_HOLD
    });
  } catch (err) {
    next(err);
  }
});

router.get('/uploads/:id/file', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const flag = id ? await uploadFlagModel.findById(id) : null;
    const disk = flag ? diskPathOf(flag.file_key) : null;
    if (!disk || !fs.existsSync(disk)) return notFound(res);
    res.set('Content-Type', MIME[path.extname(disk).toLowerCase()] || 'application/octet-stream');
    res.set('Content-Disposition', 'inline');
    res.set('Cache-Control', 'private, no-store');
    res.sendFile(disk, (err) => {
      if (err && !res.headersSent) notFound(res);
    });
  } catch (err) {
    next(err);
  }
});

router.post('/uploads/:id/release', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const flag = id ? await uploadFlagModel.findById(id) : null;
    if (!flag) return notFound(res);
    if ((await uploadFlagModel.release(id, req.user.id)) === 0) {
      req.session.flash = { type: 'error', message: 'That file was already decided.' };
      return res.redirect(303, '/admin/uploads');
    }
    await auditModel.record(req, 'upload.release', { targetType: 'upload', targetId: id });
    if (flag.status === 'held' && flag.uploaded_by) {
      await notify(flag.uploaded_by, 'Your uploaded file was checked by the system administrator and is visible again.', null);
    }
    req.session.flash = { type: 'success', message: 'Released: the file is shown again.' };
    res.redirect(303, '/admin/uploads');
  } catch (err) {
    next(err);
  }
});

router.post('/uploads/:id/delete', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const flag = id ? await uploadFlagModel.findById(id) : null;
    if (!flag) return notFound(res);
    if ((await uploadFlagModel.markRemoved(id, req.user.id)) === 0) {
      req.session.flash = { type: 'error', message: 'That file was already decided.' };
      return res.redirect(303, '/admin/uploads');
    }
    const disk = diskPathOf(flag.file_key);
    if (disk) fs.rm(disk, { force: true }, () => {});
    // A profile picture: the account goes back to initials
    if (flag.file_key.startsWith('/uploads/avatars/')) await userModel.clearPhotoByPath(flag.file_key);
    await auditModel.record(req, 'upload.remove', { targetType: 'upload', targetId: id, details: flag.reason });
    if (flag.uploaded_by) {
      await notify(flag.uploaded_by, 'A file you uploaded was removed by the system administrator because it is not fit for the school website.', null,
        ['If you think this is a mistake, contact the SASO office.']);
    }
    req.session.flash = { type: 'success', message: 'Deleted: the file is gone and stays hidden.' };
    res.redirect(303, '/admin/uploads');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
