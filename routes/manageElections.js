// Officer elections, the council's side (C93, C93a, C93d). Mounted in app.js with
// requireOrgRole('president', 'secretary'): it always works on req.org, the officer's active organization.
//
// C93d: the SASO head creates the election and sets the voting dates; nobody else sees it. When the head
// hands it over, the President or the Secretary sees it HERE and enters the candidates SASO approved (with
// photos, C93c). Then the SASO head names the 3 COMELEC members and publishes it; members see it when
// voting starts. The winners take office when SASO starts the next school year (after graduation, C81).
const express = require('express');
const electionModel = require('../models/electionModel');
const orgMemberModel = require('../models/orgMemberModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { singlePhotoUpload, isRealImage, removeFiles, removeUploadedPhoto } = require('../middleware/upload');

const router = express.Router();
// C93c: candidate photos, same rules as logos (C13): the role was checked at the mount BEFORE multer,
// JPG/PNG/WebP only, 5 MB, first bytes checked, the server picks the name. Saved in public/uploads/candidates/.
const candidatePhoto = singlePhotoUpload('candidates');

// The photo's problem, or null. A photo is optional when adding a candidate, required when changing it.
function photoError(req, required) {
  if (req.uploadError) return req.uploadError;
  if (!req.file) return req.skippedFiles ? 'The photo must be a JPG, PNG or WebP image.' : (required ? 'Choose a photo.' : null);
  return isRealImage(req.file.path) ? null : 'That file is not a real JPG, PNG or WebP image.';
}
const STUDENT_NO = /^[A-Za-z0-9-]{4,20}$/;

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// Positions on the ballot: President (Governor) and every officer position this organization has
function positionsFor(org) {
  return ['president', ...orgMemberModel.requestablePositions(org.id, org.category)];
}

// C93d: a draft the SASO head has not handed over yet does not exist for the council
function visible(election) {
  return election && !(election.status === 'draft' && !election.handed_over_at) ? election : null;
}

// The whole page. status 422 + errors + old after a bad form.
async function renderPage(req, res, status = 200, errors = [], old = {}) {
  const schoolYear = req.app.locals.schoolYearOf();
  const termYear = orgMemberModel.nextSchoolYear(schoolYear);
  const election = visible(await electionModel.findForTerm(req.org.id, termYear));
  const candidates = election ? await electionModel.listCandidates(election.id) : [];
  res.status(status).render('manage/elections/index', {
    title: `${req.org.acronym} election ${termYear}`,
    schoolYear,
    termYear,
    election,
    candidates,
    comelec: election ? await electionModel.listComelec(election.id) : [],
    positions: positionsFor(req.org),
    quorum: election ? electionModel.quorumOf(election.eligible) : 0,
    // Counts only after voting has ended (no early results that could sway the voters)
    results: election && ['closed', 'proclaimed'].includes(election.phase)
      ? electionModel.resultsByPosition(candidates, election.voted) : [],
    errors,
    old
  });
}

// The election in the URL, only if it belongs to the officer's active organization; else null (404)
async function findOwn(req) {
  const id = parseId(req.params.id);
  const election = id ? await electionModel.findById(id) : null;
  return election && election.org_id === req.org.id ? visible(election) : null;
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res);
  } catch (err) {
    next(err);
  }
});

// ---------- Candidates: students file with SASO; once approved, the President or Secretary enters them ----------
router.post('/:id/candidates', candidatePhoto, async (req, res, next) => {
  try {
    const election = await findOwn(req);
    if (!election) {
      removeFiles([req.file]);
      return notFound(res);
    }
    const old = {
      position: String(req.body.position ?? '').trim(),
      studentNo: String(req.body.studentNo ?? '').trim().toUpperCase(),
      platform: String(req.body.platform ?? '').trim()
    };
    const errors = [];
    if (election.status !== 'draft') errors.push('Candidates can be changed only before SASO publishes the election.');
    if (!positionsFor(req.org).includes(old.position)) errors.push('Choose a position from the list.');
    if (old.platform.length > 300) errors.push('Keep the platform to 300 characters or fewer.');
    // The candidate must be an ACTIVE member of this organization this school year, and not on the COMELEC
    const student = STUDENT_NO.test(old.studentNo) ? await userModel.findByStudentNo(old.studentNo) : null;
    if (!student) {
      errors.push(`No active student account has the student number "${old.studentNo}".`);
    } else if (!(await electionModel.isActiveMember(req.org.id, student.id, election.school_year))) {
      errors.push(`${student.first_name} ${student.last_name} is not an active member of ${req.org.acronym} this school year.`);
    } else if (await electionModel.isComelec(election.id, student.id)) {
      errors.push(`${student.first_name} ${student.last_name} is on the COMELEC, so cannot run.`);
    }
    const badPhoto = photoError(req, false);
    if (badPhoto) errors.push(badPhoto);
    if (errors.length > 0) {
      removeFiles([req.file]);   // a refused form keeps no file (the photo must be chosen again)
      return renderPage(req, res, 422, errors, old);
    }
    try {
      await electionModel.addCandidate(election.id, student.id, old.position, old.platform,
        req.file ? `/uploads/candidates/${req.file.filename}` : null);
    } catch (err) {
      removeFiles([req.file]);
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return renderPage(req, res, 422, [`${student.first_name} ${student.last_name} is already a candidate. One position each.`], old);
    }
    const title = req.app.locals.positionTitle(old.position, req.org);
    await auditModel.record(req, 'election.candidate', { orgId: req.org.id, targetType: 'election', targetId: election.id, details: `${old.position}=${old.studentNo}` });
    await notify(student.id, `Your candidacy for ${title} of ${req.org.acronym} (${election.term_year}) is on the ballot.`, '/elections');
    req.session.flash = { type: 'success', message: `${student.first_name} ${student.last_name} added as a candidate for ${title}.` };
    res.redirect(303, '/manage/elections#candidates');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

// C93c: add or change a candidate's photo while the election is a draft
router.post('/:id/candidates/:candidateId/photo', candidatePhoto, async (req, res, next) => {
  try {
    const election = await findOwn(req);
    const candidateId = parseId(req.params.candidateId);
    const candidate = election && candidateId ? await electionModel.findDraftCandidate(election.id, req.org.id, candidateId) : null;
    if (!candidate) {
      removeFiles([req.file]);
      return notFound(res);
    }
    const badPhoto = photoError(req, true);
    if (badPhoto) {
      removeFiles([req.file]);
      return renderPage(req, res, 422, [badPhoto]);
    }
    await electionModel.setCandidatePhoto(candidate.id, `/uploads/candidates/${req.file.filename}`);
    if (candidate.photo_path) removeUploadedPhoto(candidate.photo_path);
    req.session.flash = { type: 'success', message: 'Photo saved.' };
    res.redirect(303, '/manage/elections#candidates');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

router.post('/:id/candidates/:candidateId/remove', async (req, res, next) => {
  try {
    const election = await findOwn(req);
    const candidateId = parseId(req.params.candidateId);
    if (!election || !candidateId) return notFound(res);
    const candidate = await electionModel.findDraftCandidate(election.id, req.org.id, candidateId);
    if (!(await electionModel.removeCandidate(election.id, req.org.id, candidateId))) return notFound(res);
    if (candidate && candidate.photo_path) removeUploadedPhoto(candidate.photo_path);
    req.session.flash = { type: 'success', message: 'Candidate removed.' };
    res.redirect(303, '/manage/elections#candidates');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
