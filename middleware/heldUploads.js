// C112, C113: a held (reported by several people) or deleted upload is never sent, whoever asks. This runs BEFORE express.static (app.js), so it
// covers every page that shows the file. A held picture is replaced by a small "Under review" picture, so the
// page still looks tidy; any other held file (PDF, video) answers 404. The superadmin sees the real file only
// on the review page (/admin/uploads/:id/file).
const path = require('path');
const uploadFlagModel = require('../models/uploadFlagModel');

const PICTURE = /\.(jpe?g|png|webp)$/i;
const PLACEHOLDER = path.join(__dirname, '..', 'public', 'img', 'under-review.svg');

async function heldUploads(req, res, next) {
  if (!req.path.startsWith('/uploads/')) return next();
  try {
    if (!(await uploadFlagModel.isHidden(req.path))) return next();
    res.set('Cache-Control', 'no-store');
    if (PICTURE.test(req.path)) return res.type('image/svg+xml').sendFile(PLACEHOLDER);
    res.status(404).type('text/plain').send('This file is not available. It is waiting for a check.');
  } catch (err) {
    next(err);
  }
}


module.exports = { heldUploads };
