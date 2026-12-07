// C101: the superadmin's System health page: is everything working (database, e-mail, DAGI, storage,
// sessions), a test e-mail, and the site-wide notice shown on top of every page.
// Mounted in app.js under /admin with requireRole('superadmin') and requireRecentPassword, like the accounts.
// Separation of duties (C32): only counts, sizes and settings; no organization record is read or changed.
const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const systemModel = require('../models/systemModel');
const auditModel = require('../models/auditModel');
const { activeCounts } = require('../models/sessionModel');
const mailer = require('../mailer');
const dagiModel = require('../models/dagiModel');
const { version } = require('../package.json');

const router = express.Router();
const ROOT = path.join(__dirname, '..');
const UPLOAD_FOLDERS = [
  { label: 'Public uploads (photos, published files)', dir: path.join(ROOT, 'public', 'uploads') },
  { label: 'Private uploads (accreditation and other documents)', dir: path.join(ROOT, process.env.UPLOADS_PRIVATE_DIR || 'uploads-private') }
];
const NOTICE_LEVELS = ['info', 'warning'];
const NOTICE_MAX_DAYS = 60;

// Total size and number of files in a folder and everything inside it (0 if the folder does not exist yet)
async function folderSize(dir) {
  let bytes = 0;
  let files = 0;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    return { bytes, files };
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const inner = await folderSize(full);
      bytes += inner.bytes;
      files += inner.files;
    } else if (entry.isFile()) {
      bytes += (await fs.stat(full)).size;
      files += 1;
    }
  }
  return { bytes, files };
}

// 1536 -> "1.5 KB"
function readableSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// 93784 seconds -> "1 day, 2 hours, 3 minutes"
function readableUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const part = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return [days ? part(days, 'day') : null, hours ? part(hours, 'hour') : null, part(minutes, 'minute')].filter(Boolean).join(', ');
}

// "2026-12-06 20:00:00" (from MySQL) -> "2026-12-06T20:00" (what a datetime-local field shows)
function toFieldValue(value) {
  return value ? String(value).slice(0, 16).replace(' ', 'T') : '';
}

async function renderSystem(res, status, noticeOld, noticeErrors) {
  let database;
  try {
    database = { ok: true, ...(await systemModel.databaseInfo()) };
  } catch (err) {
    database = { ok: false };
  }
  const uploads = [];
  for (const folder of UPLOAD_FOLDERS) {
    const size = await folderSize(folder.dir);
    uploads.push({ label: folder.label, files: size.files, size: readableSize(size.bytes) });
  }
  const saved = await systemModel.savedNotice();
  res.status(status).render('admin/system', {
    title: 'System health',
    database: database.ok ? { ...database, size: readableSize(database.bytes) } : database,
    mail: { configured: mailer.configured, from: process.env.MAIL_FROM || process.env.SMTP_USER || '' },
    dagi: await dagiModel.summary(),
    uploads,
    accounts: await systemModel.accountCounts(),
    sessions: await activeCounts(),
    server: {
      version,
      node: process.version,
      environment: process.env.NODE_ENV || 'development',
      uptime: readableUptime(Math.floor(process.uptime()))
    },
    notice: saved ? { ...saved, active: new Date(saved.ends_at.replace(' ', 'T')) > new Date() } : null,
    noticeOld: noticeOld || (saved
      ? { message: saved.message, level: saved.level, endsAt: toFieldValue(saved.ends_at) }
      : { message: '', level: 'info', endsAt: '' }),
    noticeErrors: noticeErrors || [],
    noticeMaxDays: NOTICE_MAX_DAYS
  });
}

router.get('/system', async (req, res, next) => {
  try {
    await renderSystem(res, 200);
  } catch (err) {
    next(err);
  }
});

// Sends one test message to the superadmin's own address and waits for the answer, so the page can say
// whether the mail server took it. mailer.send never throws (W13): a failure only gives false.
router.post('/system/test-email', async (req, res, next) => {
  try {
    if (!mailer.configured) {
      req.session.flash = { type: 'error', message: 'E-mail is not set up on this server (SMTP_HOST is empty), so nothing was sent.' };
      return res.redirect(303, '/admin/system');
    }
    const sent = await mailer.send(req.user.email, 'Test e-mail from CSPC Student Organizations', [
      `Hello ${req.user.first_name},`,
      '',
      'This is a test from the System health page. If you can read it, e-mail notifications and sign-in codes work.'
    ], '/admin/system');
    await auditModel.record(req, 'system.test_email', { details: sent ? 'sent' : 'failed' });
    req.session.flash = sent
      ? { type: 'success', message: `Test e-mail sent to ${req.user.email}. Check that mailbox (and its spam folder).` }
      : { type: 'error', message: 'The mail server did not accept the test e-mail. Check the SMTP settings on the host; the server log has the reason.' };
    res.redirect(303, '/admin/system');
  } catch (err) {
    next(err);
  }
});

// The site-wide notice: a short message, information or warning, shown until a date and time
router.post('/system/notice', async (req, res, next) => {
  try {
    const old = {
      message: String(req.body.message ?? '').trim(),
      level: String(req.body.level ?? '').trim(),
      endsAt: String(req.body.endsAt ?? '').trim()
    };
    const errors = [];
    if (old.message === '' || old.message.length > 200) errors.push('Write the notice (up to 200 characters).');
    if (!NOTICE_LEVELS.includes(old.level)) errors.push('Choose Information or Warning.');
    // datetime-local sends "2026-12-12T22:00": read as this server's local time
    const ends = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(old.endsAt) ? new Date(old.endsAt) : null;
    if (!ends || Number.isNaN(ends.getTime())) {
      errors.push('Choose when the notice ends (date and time).');
    } else if (ends <= new Date()) {
      errors.push('The end must be later than now.');
    } else if (ends > new Date(Date.now() + NOTICE_MAX_DAYS * 24 * 60 * 60 * 1000)) {
      errors.push(`A notice can run for up to ${NOTICE_MAX_DAYS} days.`);
    }
    if (errors.length) return renderSystem(res, 422, old, errors);

    await systemModel.setNotice(old.message, old.level, `${old.endsAt.replace('T', ' ')}:00`, req.user.id);
    await auditModel.record(req, 'system.notice_set', { details: `${old.level} until ${old.endsAt.replace('T', ' ')}` });
    req.session.flash = { type: 'success', message: 'The notice is now shown on top of every page.' };
    res.redirect(303, '/admin/system');
  } catch (err) {
    next(err);
  }
});

router.post('/system/notice/clear', async (req, res, next) => {
  try {
    const removed = await systemModel.clearNotice();
    if (removed) await auditModel.record(req, 'system.notice_clear');
    req.session.flash = { type: 'success', message: removed ? 'The notice was removed.' : 'There was no notice to remove.' };
    res.redirect(303, '/admin/system');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
