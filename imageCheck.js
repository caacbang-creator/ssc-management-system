// C120: every uploaded photo is checked for 18+ content right after it is saved, without waiting
// for reports (C112). The detector (nsfwjs) runs on THIS server in a worker thread (imageCheckWorker.js),
// so the photo is never sent to an outside service (C113).
//
// A photo that looks sexual or revealing is HELD at once (the C112 rules: nobody sees it, the page
// shows "Under review") and the superadmin decides on /admin/uploads. Nothing is deleted automatically,
// because no detector is always right.
// W13 rule: the check never breaks an upload. If it fails or is switched off, the photo stays, and
// people can still report it.
//
// Settings (.env): UPLOAD_CHECK=off switches it off; UPLOAD_CHECK_MODEL=MobileNetV2 uses the small,
// faster model (less accurate) on a host with little memory. Default: InceptionV3.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const uploadFlagModel = require('./models/uploadFlagModel');
const userModel = require('./models/userModel');
const auditModel = require('./models/auditModel');
const { notify } = require('./notify');

const MODEL = process.env.UPLOAD_CHECK_MODEL === 'MobileNetV2' ? 'MobileNetV2' : 'InceptionV3';
// The tests never load the real model: they use a fake one (useFakeClassifier)
const ENABLED = process.env.UPLOAD_CHECK !== 'off' && process.env.NODE_ENV !== 'test';
const TIMEOUT_MS = 2 * 60 * 1000;   // the first photo also waits for the model to load

// ---------- The rule (team decision C120): when is a photo held? ----------
// The detector gives five scores that add up to 1: Neutral, Drawing, Sexy, Porn, Hentai.
// Tested on the demo's 97 real event photos (all normal): 94 passed, 3 were held wrongly (about 3%, e.g. one
// clothed student scored Porn 0.95). That is why a held photo is never deleted: the superadmin releases it.
const LIMITS = {
  explicit: 0.5,    // Porn + Hentai: nudity or sexual acts
  sexy: 0.7,        // Sexy alone: swimwear, underwear, revealing poses
  combined: 0.8     // Sexy + Porn + Hentai together
};

function verdict(predictions) {
  const score = { Sexy: 0, Porn: 0, Hentai: 0 };
  for (const p of predictions || []) score[p.className] = p.probability;
  const explicit = score.Porn + score.Hentai;
  const combined = explicit + score.Sexy;
  const percent = (n) => `${Math.round(n * 100)}%`;
  if (explicit >= LIMITS.explicit) return { hold: true, reason: `Auto-check: sexual content (${percent(explicit)})` };
  if (score.Sexy >= LIMITS.sexy) return { hold: true, reason: `Auto-check: revealing or suggestive (${percent(score.Sexy)})` };
  if (combined >= LIMITS.combined) return { hold: true, reason: `Auto-check: possibly 18+ (${percent(combined)})` };
  return { hold: false, reason: null };
}

// ---------- The worker thread ----------
let worker = null;
let nextId = 1;

function getWorker() {
  if (!worker) {
    worker = new Worker(path.join(__dirname, 'imageCheckWorker.js'));
    worker.unref();   // a waiting worker never keeps the server process alive
    worker.on('exit', () => { worker = null; });
  }
  return worker;
}

// Sends one photo to the worker and waits for its scores
function workerClassify(fullPath) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const id = nextId++;
    const timer = setTimeout(() => done(new Error('timed out')), TIMEOUT_MS);
    function onMessage(msg) {
      if (msg.id !== id) return;
      done(msg.error ? new Error(msg.error) : null, msg.predictions);
    }
    function onError(err) {
      worker = null;
      done(err);
    }
    function done(err, predictions) {
      clearTimeout(timer);
      w.off('message', onMessage);
      w.off('error', onError);
      if (err) reject(err); else resolve(predictions);
    }
    w.on('message', onMessage);
    w.on('error', onError);
    w.postMessage({ id, fullPath, model: MODEL });
  });
}

let classify = ENABLED ? workerClassify : null;

// The automated tests replace the detector with a function that returns made-up scores
function useFakeClassifier(fn) {
  classify = fn;
}

// ---------- Checking an upload ----------
// Hold the photo, tell the superadmin (to decide) and the uploader (so they know why it is hidden)
async function holdIfNeeded(fileKey, uploaderId, predictions) {
  const { hold, reason } = verdict(predictions);
  if (!hold) return false;
  const flagId = await uploadFlagModel.autoHold(fileKey, uploaderId, reason);
  if (!flagId) return false;   // the superadmin already released or removed it
  await auditModel.record({}, 'upload.auto_hold', { targetType: 'upload', targetId: flagId, details: reason });
  for (const admin of await userModel.listActiveSuperadmins()) {
    await notify(admin.id, 'The automatic check hid an uploaded photo that may be 18+. Please review it.', '/admin/uploads');
  }
  if (uploaderId) {
    await notify(uploaderId, 'A photo you uploaded is hidden while the system administrator checks it. ' +
      'Photos that look sexual or revealing are not allowed on the school website.', null);
  }
  return true;
}

// Photos are checked one after another, after the upload has finished (it never waits for this)
let chain = Promise.resolve();

function check(fileKey, fullPath, uploaderId) {
  if (!classify) return;
  chain = chain.then(async () => {
    if (!fs.existsSync(fullPath)) return;   // the page refused the upload and already deleted it
    const predictions = await classify(fullPath);
    await holdIfNeeded(fileKey, uploaderId, predictions);
  }).catch((err) => {
    // Never shown to the user and never stops the upload; reports still work (C112)
    console.error(`[C120] photo check failed for ${fileKey}: ${err.message}`);
  });
}

// Every photo multer saved for this request, in public/uploads/<folder>/
function checkUploads(req, folder) {
  const files = req.file ? [req.file] : Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
  for (const file of files) {
    if (!/\.(jpe?g|png|webp)$/i.test(file.filename)) continue;   // PDFs and videos are not checked
    check(`/uploads/${folder}/${file.filename}`, file.path, req.user ? req.user.id : null);
  }
}

// Loads the model when the server starts, so the first upload does not wait for it
function warmUp() {
  if (ENABLED) getWorker().postMessage({ id: 0, fullPath: '', model: MODEL });
}

// The tests wait for the checks that are still running
function idle() {
  return chain;
}

module.exports = { LIMITS, verdict, check, checkUploads, holdIfNeeded, useFakeClassifier, warmUp, idle };
