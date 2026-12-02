// Public event pages, plus student registration (login required)
const express = require('express');
const eventModel = require('../models/eventModel');
const eventPhotoModel = require('../models/eventPhotoModel');
const eventVideoModel = require('../models/eventVideoModel');
const attendanceModel = require('../models/attendanceModel');
const evaluationModel = require('../models/evaluationModel');
const { certificatePdf, permitPdf } = require('../pdf');
const { requireLogin, SASO_ROLES, viewerOf } = require('../middleware/auth');
const eventPartnerModel = require('../models/eventPartnerModel');
const { publicOrg, useOrg } = require('../middleware/publicOrg');
const waitlistModel = require('../models/waitlistModel');
const { notify } = require('../notify');

const announcementModel = require('../models/announcementModel');   // C76: recaps
const path = require('path');
const fs = require('fs');
const eventDocumentModel = require('../models/eventDocumentModel');   // C87: which kinds need student documents
const participantDocumentModel = require('../models/participantDocumentModel');   // C87, C87b
const { documentUpload, realDocumentType, privateDir } = require('../middleware/upload');
const router = express.Router();

// Search and pages (FR-SRC-01): ?q= (up to 80 characters) and ?page= (a whole number)
const PAGE_SIZE = 20;
function readListQuery(query) {
  const q = String(query.q ?? '').trim().slice(0, 80);
  const page = /^[1-9]\d{0,3}$/.test(String(query.page ?? '')) ? Number(query.page) : 1;
  return { q, page, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE };
}


// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

// One organization's events (?org=, C46); every organization together is the calendar
router.get('/', publicOrg, async (req, res, next) => {
  try {
    const { q, page, limit, offset } = readListQuery(req.query);
    const rows = await eventModel.listUpcoming(req.publicOrg.id, { q, limit, offset });
    // Past events are shown on the first page of the plain list only
    const completed = page === 1 && !q ? await eventModel.listCompleted(req.publicOrg.id) : [];
    res.render('events/index', {
      title: `${req.publicOrg.acronym} events`, upcoming: rows.slice(0, PAGE_SIZE), completed, q, page, hasNext: rows.length > PAGE_SIZE
    });
  } catch (err) {
    next(err);
  }
});

// Must come before '/:id' so 'my-registrations' is not read as an id
router.get('/my-registrations', requireLogin, async (req, res, next) => {
  try {
    const registrations = await eventModel.listRegistrationsForUser(req.user.id);
    const waiting = await waitlistModel.listForUser(req.user.id);
    res.render('events/my', { title: 'My event registrations', registrations, waiting });
  } catch (err) {
    next(err);
  }
});

// C87 / C87b: what this student still has to hand in for this activity (null = the kind needs nothing)
async function participantState(event, user) {
  if (!eventDocumentModel.needsParticipantDocs(event.activity_type)) return null;
  const docs = user ? await participantDocumentModel.findCovering(user.id, event.id, event.event_date) : {};
  const items = participantDocumentModel.KIND_KEYS.map((kind) => ({ kind, ...participantDocumentModel.KINDS[kind], doc: docs[kind] || null }));
  return {
    items,
    missing: items.filter((i) => !i.doc),
    termLabel: participantDocumentModel.termLabel(participantDocumentModel.termOf(event.event_date))
  };
}

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findPublicById(id) : null;
    if (!event) return notFound(res);
    await renderShow(req, res, 200, event);
  } catch (err) {
    next(err);
  }
});

// docErrors = { kind, errors } after a refused upload (422), shown beside that upload form
async function renderShow(req, res, status, event, docErrors = null) {
  const id = event.id;
  await useOrg(res, event.org_id);
  const registered = req.user ? await eventModel.isRegistered(id, req.user.id) : false;
  const attended = req.user ? await attendanceModel.hasAttended(id, req.user.id) : false;
  const evaluated = attended ? await evaluationModel.hasEvaluated(id, req.user.id) : false;
  // Waitlist (C47): this student's place in line, and how many are waiting
  const waitPlace = req.user && !registered ? await waitlistModel.position(id, req.user.id) : null;
  const waitCount = await waitlistModel.countForEvent(id);
  // The gallery is part of the documentation, so only completed events show photos
  const photos = event.status === 'completed' ? await eventPhotoModel.listForEvent(id) : [];
  const videos = event.status === 'completed' ? await eventVideoModel.listForEvent(id) : [];
  // C76: news posts written about this event (recaps), with the same reading rules as the News page
  const recaps = await announcementModel.listPublished(null, { eventId: event.id, viewer: viewerOf(req), limit: 6 });
  const participant = await participantState(event, req.user);
  res.status(status).render('events/show', {
    title: event.title, event, registered, attended, evaluated, photos, videos, waitPlace, waitCount, recaps, participant, docErrors
  });
}

// ---------- Parent's permit and medical certificate (C87, C87b) ----------
// The student uploads each one: for this activity only, or for every activity of the term.
// :kind is allow-listed (parent-permit, medical-certificate). requireLogin runs BEFORE multer, so no
// file is stored without a login (C13).
const UPLOAD_FOLDER = 'participant-docs';
router.post('/:id/documents/:kind', requireLogin, documentUpload(UPLOAD_FOLDER), async (req, res, next) => {
  const discard = () => { if (req.file) fs.unlink(req.file.path, () => {}); };
  try {
    const id = parseId(req.params.id);
    const kind = participantDocumentModel.KIND_BY_SLUG[req.params.kind];
    const event = id && kind ? await eventModel.findPublicById(id) : null;
    if (!event || !eventDocumentModel.needsParticipantDocs(event.activity_type)) {
      discard();
      return notFound(res);
    }
    const label = participantDocumentModel.KINDS[kind].label;
    const scope = String(req.body.scope ?? '').trim();
    const errors = [];
    if (event.status !== 'published') errors.push('Documents can be uploaded only while the activity is open.');
    else if (!['activity', 'semester'].includes(scope)) errors.push(`Choose whether the ${label.toLowerCase()} is for this activity or for the whole term.`);
    if (errors.length === 0) {
      if (req.uploadError) errors.push(req.uploadError);
      else if (!req.file) errors.push(`Choose your ${label.toLowerCase()} (PDF, JPG or PNG).`);
      else {
        const type = realDocumentType(req.file.path);
        if (!type || !req.file.filename.endsWith(`.${type}`)) errors.push('That file is not a real PDF, JPG or PNG.');
      }
    }
    if (errors.length > 0) {
      discard();
      return renderShow(req, res, 422, event, { kind, errors });
    }
    const previous = await participantDocumentModel.save(req.user.id, kind, event.id, event.event_date, scope === 'activity',
      req.file.filename, realDocumentType(req.file.path));
    if (previous) fs.unlink(path.join(privateDir(UPLOAD_FOLDER), path.basename(previous)), () => {});
    const state = await participantState(event, req.user);
    req.session.flash = {
      type: 'success',
      message: state.missing.length === 0 ? `${label} uploaded. You can now register.` : `${label} uploaded. Still needed: ${state.missing.map((m) => m.label.toLowerCase()).join(', ')}.`
    };
    res.redirect(303, `/events/${id}#before-you-register`);
  } catch (err) {
    discard();
    next(err);
  }
});

// The student's own document for this activity (ownership inside the SQL: user_id = the logged-in user)
router.get('/:id/documents/:kind', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const kind = participantDocumentModel.KIND_BY_SLUG[req.params.kind];
    const event = id && kind ? await eventModel.findPublicById(id) : null;
    const docs = event ? await participantDocumentModel.findCovering(req.user.id, event.id, event.event_date) : {};
    if (!docs[kind]) return notFound(res);
    sendParticipantDocument(res, docs[kind], notFound);
  } catch (err) {
    next(err);
  }
});

// Shown inline with a safe name; shared with the officers' and SASO's pages
const DOC_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
function sendParticipantDocument(res, doc, notFoundFn) {
  res.set('Content-Type', DOC_MIME[doc.file_type]);
  res.set('Content-Disposition', `inline; filename="${participantDocumentModel.KINDS[doc.doc_kind].slug}.${doc.file_type}"`);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(privateDir(UPLOAD_FOLDER), path.basename(doc.file_name)), (err) => {
    if (err && !res.headersSent) notFoundFn(res);
  });
}

// C87 / C87b: registration and the waitlist are refused until every document is on file
async function refuseWithoutDocuments(req, res, event) {
  const state = await participantState(event, req.user);
  if (!state || state.missing.length === 0) return false;
  req.session.flash = {
    type: 'error',
    message: `This activity needs your ${state.missing.map((m) => m.label.toLowerCase()).join(' and ')}. Upload ${state.missing.length === 1 ? 'it' : 'them'} first, then register.`
  };
  res.redirect(303, `/events/${event.id}#before-you-register`);
  return true;
}

router.post('/:id/register', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findPublicById(id) : null;
    if (!event) return notFound(res);

    // First check: a clear message before we even try
    if (await eventModel.isRegistered(id, req.user.id)) {
      req.session.flash = { type: 'error', message: 'You are already registered for this event.' };
      return res.redirect(303, `/events/${id}`);
    }

    // C87: off-campus, overnight, outreach and field trips need the parents' permit first
    if (await refuseWithoutDocuments(req, res, event)) return;

    const result = await eventModel.register(id, req.user.id);
    const messages = {
      ok: { type: 'success', message: 'You are registered. See you there!' },
      closed: { type: 'error', message: 'Registration is closed for this event.' },
      full: { type: 'error', message: 'Sorry, this event is already full.' },
      duplicate: { type: 'error', message: 'You are already registered for this event.' }
    };
    req.session.flash = messages[result];
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Cancelling and the waitlist (C47) ----------
// Cancel my own registration (until the day before). The freed spot goes to the first student
// waiting, who is told by notification and e-mail.
router.post('/:id/cancel', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const result = await waitlistModel.cancelRegistration(id, req.user.id);
    if (!result.cancelled) {
      req.session.flash = { type: 'error', message: 'There is no registration of yours to cancel, or the event is today or over.' };
      return res.redirect(303, `/events/${id}`);
    }
    if (result.promotedUserId) {
      await notify(result.promotedUserId, `A spot opened up: you are now registered for ${result.title}.`, `/events/${id}`,
        ['You were first on the waitlist. If you can no longer come, please cancel so the next student gets the spot.']);
    }
    req.session.flash = { type: 'success', message: 'Your registration is cancelled.' };
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/waitlist', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findPublicById(id) : null;
    if (!event) return notFound(res);
    if (await refuseWithoutDocuments(req, res, event)) return;   // C87
    const result = await waitlistModel.join(id, req.user.id);
    const messages = {
      ok: { type: 'success', message: "You're on the waitlist. We'll tell you if a spot opens up." },
      closed: { type: 'error', message: 'Registration is closed for this event.' },
      not_full: { type: 'error', message: 'There are still spots left: register instead.' },
      registered: { type: 'error', message: 'You are already registered for this event.' },
      duplicate: { type: 'error', message: 'You are already on the waitlist.' }
    };
    req.session.flash = messages[result];
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/waitlist/leave', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const left = await waitlistModel.leave(id, req.user.id);
    req.session.flash = left
      ? { type: 'success', message: 'You left the waitlist.' }
      : { type: 'error', message: 'You were not on the waitlist.' };
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Attendance (FR-ATT-01) ----------
// The code the officers show at the venue. Every rule is checked in the model's single INSERT.
router.post('/:id/attend', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findPublicById(id) : null;
    if (!event) return notFound(res);
    const code = String(req.body.code ?? '').trim().toUpperCase();
    const result = /^[A-Z0-9]{6}$/.test(code) ? await attendanceModel.record(id, req.user.id, code) : 'wrong';
    req.session.flash = {
      ok: { type: 'success', message: 'Attendance recorded. Thank you for coming!' },
      wrong: { type: 'error', message: 'That code is not right, attendance is closed, or you did not register for this event.' },
      duplicate: { type: 'error', message: 'Your attendance is already recorded.' }
    }[result];
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Certificate of participation (FR-ATT-02) ----------
// Only for someone who attended a completed event; anyone else gets 404 (not "forbidden": the
// page simply does not exist for them). Printed with the browser's Print / Save as PDF.
router.get('/:id/certificate', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const certificate = id ? await attendanceModel.findCertificate(id, req.user.id) : null;
    if (!certificate) return notFound(res);
    res.render('events/certificate', { title: `Certificate: ${certificate.title}`, c: certificate });
  } catch (err) {
    next(err);
  }
});

// The same certificate as a PDF file to keep (FR-PDF-01): the same rule, so a non-attendee gets 404
router.get('/:id/certificate.pdf', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const certificate = id ? await attendanceModel.findCertificate(id, req.user.id) : null;
    if (!certificate) return notFound(res);
    res.set('Content-Disposition', `attachment; filename="certificate-${certificate.org_acronym}-${id}.pdf"`);
    res.type('application/pdf').send(certificatePdf(certificate, req.app.locals.formatDate));
  } catch (err) {
    next(err);
  }
});

// ---------- Activity permit (C60) ----------
// Who may see it: SASO staff, and the officers of the lead organization or of an organization that
// accepted to co-host it. Anyone else, and any event SASO has not approved, gets 404: for them the
// permit does not exist. officerOrgs is read fresh from the database by loadUser on every request.
async function loadPermit(req, res) {
  const id = parseId(req.params.id);
  let permit = id ? await eventModel.findForPermit(id) : null;
  if (!permit) {
    notFound(res);
    return null;
  }
  const isSaso = SASO_ROLES.includes(req.user.role);
  const myOfficerOrgIds = (res.locals.officerOrgs || []).map((m) => m.org_id);
  const allowed = isSaso || myOfficerOrgIds.includes(permit.org_id)
    || await eventPartnerModel.isAcceptedPartnerOfAny(id, myOfficerOrgIds);
  if (!allowed) {
    notFound(res);
    return null;
  }
  // An activity approved before permits existed gets its number the first time it is opened
  if (!permit.permit_no) {
    await eventModel.assignPermitNo(id);
    permit = await eventModel.findForPermit(id);
  }
  return permit;
}

router.get('/:id/permit', requireLogin, async (req, res, next) => {
  try {
    const permit = await loadPermit(req, res);
    if (!permit) return;
    res.render('events/permit', { title: `Activity permit ${permit.permit_no}`, p: permit });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/permit.pdf', requireLogin, async (req, res, next) => {
  try {
    const permit = await loadPermit(req, res);
    if (!permit) return;
    res.set('Content-Disposition', `attachment; filename="activity-permit-${permit.permit_no}.pdf"`);
    res.type('application/pdf').send(permitPdf(permit, req.app.locals.formatDate, req.app.locals.formatTime, req.app.locals.roleLabels));
  } catch (err) {
    next(err);
  }
});

// ---------- Evaluation (FR-EVL-01) ----------
function renderEvaluation(res, status, event, old, errors) {
  return res.status(status).render('events/evaluate', {
    title: `Evaluate: ${event.title}`, event, old, errors, questions: evaluationModel.QUESTIONS
  });
}

// Loads the event and checks this user may evaluate it; null = a response was already sent
async function evaluableEvent(req, res, id) {
  const event = id ? await eventModel.findPublicById(id) : null;
  if (!event || event.status !== 'completed' || !(await attendanceModel.hasAttended(id, req.user.id))) {
    notFound(res);
    return null;
  }
  if (await evaluationModel.hasEvaluated(id, req.user.id)) {
    req.session.flash = { type: 'error', message: 'You already evaluated this event. Thank you!' };
    res.redirect(303, `/events/${id}`);
    return null;
  }
  return event;
}

router.get('/:id/evaluate', requireLogin, async (req, res, next) => {
  try {
    const event = await evaluableEvent(req, res, parseId(req.params.id));
    if (event) await renderEvaluation(res, 200, event, {}, []);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/evaluate', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = await evaluableEvent(req, res, id);
    if (!event) return;
    const old = { comment: String(req.body.comment ?? '').trim() };
    const errors = [];
    const ratings = {};
    for (const [column] of evaluationModel.QUESTIONS) {
      old[column] = String(req.body[column] ?? '');
      if (!/^[1-5]$/.test(old[column])) errors.push('Choose a rating from 1 to 5 for every question.');
      ratings[column] = Number(old[column]);
    }
    if (old.comment.length > 500) errors.push('The comment must be 500 characters or fewer.');
    if (errors.length > 0) return renderEvaluation(res, 422, event, old, [...new Set(errors)]);
    const result = await evaluationModel.create(id, req.user.id, ratings, old.comment || null);
    if (result === 'not_allowed') return notFound(res);
    req.session.flash = result === 'ok'
      ? { type: 'success', message: 'Thank you! Your evaluation was sent without your name.' }
      : { type: 'error', message: 'You already evaluated this event. Thank you!' };
    res.redirect(303, `/events/${id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.sendParticipantDocument = sendParticipantDocument;
