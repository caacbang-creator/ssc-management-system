// One attached file (PDF, JPG or PNG, up to 10 MB) on a memo, a document or a news post (C76).
// Built on documentUpload (C13 rules): the role check runs at the mount BEFORE multer, the browser's type
// AND the first bytes are checked, and the server chooses the file name. Files live in
// uploads-private/attachments and are only sent by a route that first checks who may see the record.
//
//   attachmentUpload        multer middleware for a form with <input type="file" name="file">
//   readAttachment(req)     { error } | { file: { name, type, label } } | {} (no file chosen)
//   sendAttachment(res, record, notFound)   sends record.attachment_file inline
//   deleteAttachment(name)  removes a replaced or discarded file (quietly)
const fs = require('fs');
const path = require('path');
const { documentUpload, realDocumentType, privateDir } = require('./upload');

const FOLDER = 'attachments';
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };

const attachmentUpload = documentUpload(FOLDER);

function deleteAttachment(fileName) {
  if (!fileName) return;
  fs.unlink(path.join(privateDir(FOLDER), path.basename(fileName)), () => {});
}

// The original name is shown as a label only (never used as a path): letters, numbers and . _ - ( ) and spaces
function cleanLabel(name) {
  const label = String(name || '').replace(/[^A-Za-z0-9 ._()-]/g, '').trim().slice(0, 150);
  return label || 'attachment';
}

function readAttachment(req) {
  if (req.uploadError) return { error: req.uploadError };
  if (req.skippedFiles) return { error: 'Attach a PDF, JPG or PNG file.' };
  if (!req.file) return {};
  const type = realDocumentType(req.file.path);
  // The extension the server chose must match what the file really is
  if (!type || !req.file.filename.endsWith(`.${type}`)) {
    deleteAttachment(req.file.filename);
    return { error: 'That file is not a real PDF, JPG or PNG.' };
  }
  return { file: { name: req.file.filename, type, label: cleanLabel(req.file.originalname) } };
}

function sendAttachment(res, record, notFound) {
  if (!record || !record.attachment_file) return notFound(res);
  const name = cleanLabel(record.attachment_label).replace(/ /g, '_');
  res.set('Content-Type', MIME[record.attachment_type]);
  res.set('Content-Disposition', `inline; filename="${name}"`);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(privateDir(FOLDER), path.basename(record.attachment_file)), (err) => {
    if (err && !res.headersSent) notFound(res);
  });
}

module.exports = { attachmentUpload, readAttachment, sendAttachment, deleteAttachment };
