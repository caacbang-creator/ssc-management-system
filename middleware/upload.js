// Photo uploads with multer (decision C13), and resolution photo + PDF (C17).
// Used only by officer routes, AFTER requireRole,
// so nobody without the right role can send a file.
// Safety rules:
//   - only JPG, PNG and WebP, checked twice: the browser's type AND the file's first bytes
//   - at most 10 files per upload, 5 MB each
//   - the server picks the file name; the user's file name is never used
//   - the CSRF token is checked right after multer reads the form (W12); a forged form's files are deleted
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { csrfMatches, csrfRefused } = require('./security');
const imageCheck = require('../imageCheck');   // C120: the automatic 18+ photo check

// Every file multer saved for this request: req.file, a req.files list, or req.files by field name
function savedFiles(req) {
  if (req.file) return [req.file];
  if (Array.isArray(req.files)) return req.files;
  return Object.values(req.files || {}).flat();
}

// A file form is multipart, so app.js cannot check its token before multer has read the body.
// Returns true (and answers 403) when the token is missing or wrong.
function refuseForgedUpload(req, res) {
  if (csrfMatches(req)) return false;
  removeFiles(savedFiles(req));
  csrfRefused(res);
  return true;
}

const MAX_FILES = 10;
const MAX_SIZE = 5 * 1024 * 1024;
const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// folder: 'events' or 'news' -> files are saved in public/uploads/<folder>/
function photoUpload(folder) {
  const dir = path.join(__dirname, '..', 'public', 'uploads', folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      // e.g. 1761000000000-3f9a1c2b7d4e.jpg (time + random, so names never clash)
      filename: (req, file, cb) => {
        cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXTENSIONS[file.mimetype]}`);
      }
    }),
    limits: { fileSize: MAX_SIZE, files: MAX_FILES },
    // Wrong type: skip the file (not saved) and count it, so the route can say so
    fileFilter: (req, file, cb) => {
      if (EXTENSIONS[file.mimetype]) return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  // multer's own errors (too big, too many) become a message in req.uploadError,
  // so the route can show it on the form with status 422 instead of a 500 page
  return (req, res, next) => {
    upload.array('photos', MAX_FILES)(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (!err) imageCheck.checkUploads(req, folder);
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE'
          ? 'Each photo must be 5 MB or smaller.'
          : `Upload at most ${MAX_FILES} photos at a time.`;
        return next();
      }
      next(err);
    });
  };
}

// ---------- One photo in the field "photo" (item photos, decision C27) ----------
// Same rules as above (JPG/PNG/WebP, 5 MB), saved in public/uploads/<folder>/. The file is in req.file.
function singlePhotoUpload(folder) {
  const dir = path.join(__dirname, '..', 'public', 'uploads', folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => {
        cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXTENSIONS[file.mimetype]}`);
      }
    }),
    limits: { fileSize: MAX_SIZE, files: 1 },
    fileFilter: (req, file, cb) => {
      if (EXTENSIONS[file.mimetype]) return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  return (req, res, next) => {
    upload.single('photo')(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (!err) imageCheck.checkUploads(req, folder);
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE'
          ? 'The photo must be 5 MB or smaller.'
          : 'Upload one photo only.';
        return next();
      }
      next(err);
    });
  };
}

// ---------- Videos: one per upload (decision C21) ----------
const VIDEO_MAX_SIZE = 250 * 1024 * 1024;
const VIDEO_EXTENSIONS = { 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };

// One file in the field "video", saved in public/uploads/<folder>/ (folder: 'events' or 'news').
// The other form fields (the title) arrive in req.body as usual.
function videoUpload(folder) {
  const dir = path.join(__dirname, '..', 'public', 'uploads', folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => {
        cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${VIDEO_EXTENSIONS[file.mimetype]}`);
      }
    }),
    limits: { fileSize: VIDEO_MAX_SIZE, files: 1 },
    fileFilter: (req, file, cb) => {
      if (VIDEO_EXTENSIONS[file.mimetype]) return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  return (req, res, next) => {
    upload.single('video')(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE'
          ? 'The video must be 250 MB or smaller.'
          : 'Upload one video at a time.';
        return next();
      }
      next(err);
    });
  };
}

// MP4 and MOV files have "ftyp" in bytes 4-8; WebM files start with 1A 45 DF A3
function isRealVideo(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const bytes = Buffer.alloc(12);
  fs.readSync(fd, bytes, 0, 12, 0);
  fs.closeSync(fd);
  const mp4OrMov = bytes.toString('ascii', 4, 8) === 'ftyp';
  const webm = bytes.toString('hex', 0, 4) === '1a45dfa3';
  return mp4OrMov || webm;
}

// ---------- Resolutions: one photo + one PDF (decision C17) ----------
const PDF_MAX_SIZE = 10 * 1024 * 1024;

// Two file fields on one form: "photo" (JPG/PNG/WebP) and "pdf" (PDF only).
// Saved in public/uploads/resolutions/. Each file must be 10 MB or smaller.
function resolutionFilesUpload() {
  const dir = path.join(__dirname, '..', 'public', 'uploads', 'resolutions');
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => {
        const ext = file.fieldname === 'pdf' ? '.pdf' : EXTENSIONS[file.mimetype];
        cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
      }
    }),
    limits: { fileSize: PDF_MAX_SIZE, files: 2 },
    // The photo field takes only images, the pdf field only PDFs; anything else is skipped
    fileFilter: (req, file, cb) => {
      const ok = (file.fieldname === 'photo' && EXTENSIONS[file.mimetype])
        || (file.fieldname === 'pdf' && file.mimetype === 'application/pdf');
      if (ok) return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  return (req, res, next) => {
    upload.fields([{ name: 'photo', maxCount: 1 }, { name: 'pdf', maxCount: 1 }])(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (!err) imageCheck.checkUploads(req, 'resolutions');
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE'
          ? 'Each file must be 10 MB or smaller.'
          : 'Upload one photo and one PDF at most.';
        return next();
      }
      next(err);
    });
  };
}

// ---------- One PDF in the field "file" (SASO forms, FR-FRM-01) ----------
// Same rules: PDF type AND first bytes (isRealPdf in the route), 10 MB, the server picks the name.
function pdfUpload(folder) {
  const dir = path.join(__dirname, '..', 'public', 'uploads', folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.pdf`)
    }),
    limits: { fileSize: PDF_MAX_SIZE, files: 1 },
    fileFilter: (req, file, cb) => {
      if (file.mimetype === 'application/pdf') return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  return (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'The PDF must be 10 MB or smaller.' : 'Upload one PDF only.';
        return next();
      }
      next(err);
    });
  };
}

// A real PDF always starts with "%PDF-"
function isRealPdf(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const bytes = Buffer.alloc(5);
  fs.readSync(fd, bytes, 0, 5, 0);
  fs.closeSync(fd);
  return bytes.toString('ascii') === '%PDF-';
}

// The browser's type can be faked, so look at the first bytes of each saved file.
// Real JPG, PNG and WebP files always start with these "magic numbers".
function isRealImage(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const bytes = Buffer.alloc(12);
  fs.readSync(fd, bytes, 0, 12, 0);
  fs.closeSync(fd);
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.toString('hex', 0, 8) === '89504e470d0a1a0a';
  const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  return jpg || png || webp;
}

// Deletes uploaded files we are not keeping (fake images, or the request was refused)
function removeFiles(files) {
  (files || []).filter(Boolean).forEach((file) => fs.rm(file.path, { force: true }, () => {}));
}

// Deletes a photo or PDF from disk, but ONLY if it was uploaded (lives in /uploads/).
// Files the team added to public/img, public/newsimg or public/files are part of the repository and stay.
function removeUploadedPhoto(filePath) {
  if (!filePath.startsWith('/uploads/')) return;
  const fullPath = path.join(__dirname, '..', 'public', filePath);
  fs.rm(fullPath, { force: true }, () => {});
}

// ---------- Private documents (C65): accreditation requirements ----------
// PDF, JPG or PNG in the field "file", saved OUTSIDE public/ (uploads-private/<folder>/), so a file
// can only be read through a route that checks who is asking. Same rules as above: browser type
// AND first bytes (isRealDocument in the route), 10 MB, the server picks the name.
const DOCUMENT_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
// UPLOADS_PRIVATE_DIR lets the tests use their own folder (vitest.config.mjs); the app uses uploads-private/
const PRIVATE_ROOT = path.join(__dirname, '..', process.env.UPLOADS_PRIVATE_DIR || 'uploads-private');

function privateDir(folder) {
  return path.join(PRIVATE_ROOT, folder);
}

function documentUpload(folder) {
  const dir = privateDir(folder);
  fs.mkdirSync(dir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${DOCUMENT_TYPES[file.mimetype]}`)
    }),
    limits: { fileSize: PDF_MAX_SIZE, files: 1 },
    fileFilter: (req, file, cb) => {
      if (DOCUMENT_TYPES[file.mimetype]) return cb(null, true);
      req.skippedFiles = (req.skippedFiles || 0) + 1;
      cb(null, false);
    }
  });

  return (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (refuseForgedUpload(req, res)) return;
      if (err instanceof multer.MulterError) {
        req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'The file must be 10 MB or smaller.' : 'Upload one file only.';
        return next();
      }
      next(err);
    });
  };
}

// The saved file's real type from its first bytes: 'pdf', 'jpg', 'png' or null (anything else)
function realDocumentType(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const bytes = Buffer.alloc(8);
  fs.readSync(fd, bytes, 0, 8, 0);
  fs.closeSync(fd);
  if (bytes.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'png';
  return null;
}

module.exports = {
  photoUpload, singlePhotoUpload, videoUpload, resolutionFilesUpload, pdfUpload, isRealImage, isRealVideo, isRealPdf,
  removeFiles, removeUploadedPhoto, MAX_FILES, documentUpload, realDocumentType, privateDir
};
