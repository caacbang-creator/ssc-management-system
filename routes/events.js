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

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findPublicById(id) : null;
    if (!event) return notFound(res);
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
    res.render('events/show', { title: event.title, event, registered, attended, evaluated, photos, videos, waitPlace, waitCount, recaps });
  } catch (err) {
    next(err);
  }
});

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
