// Officers: event drafts, approval, completion, documentation and registrants.
// Mounted in app.js with requireOrgRole('pro', 'vp_internal', 'president').
// Each action adds its own, narrower role check:
//   writers (PRO, President): create, edit, delete drafts, submit, complete, documentation
//   reviewers (VP Internal, President): approve, return with remarks, cancel
const express = require('express');
const { notify, notifyAuthor } = require('../notify');
const eventModel = require('../models/eventModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');
const eventPartnerModel = require('../models/eventPartnerModel');
const organizationModel = require('../models/organizationModel');
const venueModel = require('../models/venueModel');
const attendanceModel = require('../models/attendanceModel');
const evaluationModel = require('../models/evaluationModel');
const crypto = require('crypto');
const eventPhotoModel = require('../models/eventPhotoModel');
const eventVideoModel = require('../models/eventVideoModel');
const { requireOrgRole } = require('../middleware/auth');
const {
  photoUpload, videoUpload, isRealImage, isRealVideo, removeFiles, removeUploadedPhoto, MAX_FILES
} = require('../middleware/upload');

const eventDocumentModel = require('../models/eventDocumentModel');   // C86
const examPeriodModel = require('../models/examPeriodModel');           // C86
const { documentUpload, realDocumentType, privateDir } = require('../middleware/upload');   // C86
const path = require('path');
const participantDocumentModel = require('../models/participantDocumentModel');   // C87, C87b
const accreditationModel = require('../models/accreditationModel');  // C88a
const safetyReportModel = require('../models/safetyReportModel');      // C89a
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { sendParticipantDocument } = require('./events');                 // C87, C87b
const router = express.Router();

const STATUSES = ['draft', 'pending', 'saso_review', 'published', 'completed', 'cancelled'];
const writersOnly = requireOrgRole('pro', 'president');
const reviewersOnly = requireOrgRole('vp_internal', 'president');
const presidentOnly = requireOrgRole('president');

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

// Today's date as 'YYYY-MM-DD' in local time
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// True only for a real calendar date in 'YYYY-MM-DD' form (rejects 2026-02-30)
function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// True for 'HH:MM' from 00:00 to 23:59
function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validate(body) {
  const old = {
    title: String(body.title ?? '').trim(),
    description: String(body.description ?? '').trim(),
    venue: String(body.venue ?? '').trim(),
    venue_id: String(body.venue_id ?? '').trim(),   // '' = off-campus or not decided (free text below)
    event_date: String(body.event_date ?? '').trim(),
    start_time: String(body.start_time ?? '').trim(),
    end_time: String(body.end_time ?? '').trim(),
    capacity: String(body.capacity ?? '').trim(),
    activity_type: String(body.activity_type ?? '').trim() || 'on_campus'   // C86
  };
  const errors = [];
  // C86: allow-list of the Student Handbook's kinds of activity
  if (!eventDocumentModel.TYPE_KEYS.includes(old.activity_type)) {
    errors.push('Choose the kind of activity from the list.');
  }
  if (old.title === '' || old.title.length > 150) {
    errors.push('Title is required (up to 150 characters).');
  }
  if (old.description === '' || old.description.length > 5000) {
    errors.push('Description is required (up to 5,000 characters).');
  }
  // Venue and capacity are optional (C22): no venue = "to be announced", no capacity = no limit
  if (old.venue.length > 150) {
    errors.push('Venue must be 150 characters or fewer.');
  }
  if (old.venue_id !== '' && !/^[1-9]\d*$/.test(old.venue_id)) {
    errors.push('Choose a venue from the list.');
  }
  // Past dates are allowed (C20): the PRO can post an event that already happened, to document it.
  // It still needs approval, and students cannot register (registration needs a date of today or later).
  if (!isValidDate(old.event_date)) {
    errors.push('Enter a valid event date.');
  }
  if (!isValidTime(old.start_time)) {
    errors.push('Enter a valid start time.');
  }
  if (old.end_time !== '') {
    if (!isValidTime(old.end_time)) {
      errors.push('Enter a valid end time, or leave it empty.');
    } else if (isValidTime(old.start_time) && old.end_time <= old.start_time) {
      errors.push('End time must be later than the start time.');
    }
  }
  if (old.capacity !== '' && (!/^\d{1,4}$/.test(old.capacity) || Number(old.capacity) < 1)) {
    errors.push('Capacity must be a whole number from 1 to 9999, or leave it empty for no limit.');
  }
  return { old, errors };
}

function toRecord(old) {
  return {
    title: old.title,
    description: old.description,
    venue: old.venue || null,
    venueId: old.venue_id === '' ? null : Number(old.venue_id),
    eventDate: old.event_date,
    startTime: old.start_time,
    endTime: old.end_time || null,
    capacity: old.capacity === '' ? null : Number(old.capacity),
    activityType: old.activity_type
  };
}

// C86 (Student Handbook ch. 6, 3b): no activity during major examinations or in the week before them.
// Returns an error message, or null.
async function checkExams(old) {
  if (!isValidDate(old.event_date)) return null;
  const exam = await examPeriodModel.findBlocking(old.event_date);
  return exam
    ? `That date is during ${exam.label} or the week before it. The Student Handbook does not allow activities then; choose another date.`
    : null;
}

// The database returns '08:00:00'; the form uses '08:00'
function toFormValues(event) {
  return {
    ...event,
    start_time: event.start_time ? event.start_time.slice(0, 5) : '',
    end_time: event.end_time ? event.end_time.slice(0, 5) : '',
    venue: event.venue_id ? '' : (event.venue || ''),
    venue_id: event.venue_id ? String(event.venue_id) : '',
    capacity: event.capacity === null ? '' : String(event.capacity)
  };
}

// Campus venue from the list (FR-ACT-02) and the double-booking check (FR-ACT-01).
// Returns an error message, or null when the venue is free. A campus venue's name is copied
// into old.venue, so every page that prints the venue keeps working.
async function checkVenue(req, old, excludeId) {
  if (old.venue_id === '') return null;
  const venue = await venueModel.findActive(Number(old.venue_id));
  if (!venue) return 'Choose a venue from the list.';
  old.venue = venue.name;
  if (!isValidDate(old.event_date) || !isValidTime(old.start_time)) return null;
  // C64: the venue's own open days and hours
  const closed = venueModel.checkHours(venue, old.event_date, old.start_time,
    isValidTime(old.end_time) ? old.end_time : null, req.app.locals.formatTime);
  if (closed) return closed;
  const clash = await eventModel.findVenueConflict(venue.id, old.event_date, old.start_time,
    isValidTime(old.end_time) ? old.end_time : null, excludeId);
  return clash ? conflictMessage(req, venue.name, old.event_date, clash) : null;
}

// Names the other event only when it is already public; otherwise just says the time is taken
function conflictMessage(req, venueName, date, clash) {
  const { formatDate, formatTime } = req.app.locals;
  const when = `${formatDate(date)}, ${formatTime(clash.start_time)} to ${formatTime(clash.end_time)}`;
  return clash.status === 'published'
    ? `${venueName} is already booked on ${when} for "${clash.title}" (${clash.org_acronym}). Choose another time or venue.`
    : `${venueName} is already reserved on ${when} by an event waiting for approval. Choose another time or venue.`;
}

// Before submit or approval: someone may have booked the venue since this event was saved
async function venueTakenNow(req, event) {
  if (!event || !event.venue_id) return null;
  const clash = await eventModel.findVenueConflict(event.venue_id, event.event_date,
    event.start_time, event.end_time, event.id);
  return clash ? conflictMessage(req, event.venue, event.event_date, clash) : null;
}

// A status change matched 0 rows: 404 if the event does not exist,
// otherwise refuse with a message.
async function refuseOrNotFound(req, res, id, message) {
  const existing = await eventModel.findById(req.org.id, id);
  if (!existing) return notFound(res);
  req.session.flash = { type: 'error', message };
  res.redirect(303, `/manage/events/${id}`);
}

// live = editing a published event (the form warns that saving sends it back for approval)
async function renderForm(res, status, title, action, errors, old, remarks, live = false) {
  // Each venue with its open days and hours in words, shown under the venue field (C64)
  const { formatTime } = res.app.locals;
  const venues = (await venueModel.listActive()).map((v) => ({
    ...v, rules: `${venueModel.daysLabel(v.open_days)}, ${formatTime(v.open_time)} to ${formatTime(v.close_time)}`
  }));
  res.status(status).render('manage/events/form', { title, action, errors, old, remarks, live, venues });
}

// ---------- List ----------
router.get('/', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : '';
    const events = await eventModel.listForManage(req.org.id, status);
    res.render('manage/events/index', { title: 'Manage events', events, status });
  } catch (err) {
    next(err);
  }
});

// ---------- Create ----------
router.get('/new', writersOnly, async (req, res, next) => {
  try {
    await renderForm(res, 200, 'New event', '/manage/events', [], {}, null);
  } catch (err) {
    next(err);
  }
});

router.post('/', writersOnly, async (req, res, next) => {
  try {
    const { old, errors } = validate(req.body);
    if (errors.length === 0) {
      const examError = await checkExams(old);   // C86
      if (examError) errors.push(examError);
    }
    if (errors.length === 0) {
      const venueError = await checkVenue(req, old, null);
      if (venueError) errors.push(venueError);
    }
    if (errors.length > 0) {
      return await renderForm(res, 422, 'New event', '/manage/events', errors, old, null);
    }
    const id = await eventModel.create(req.org.id, toRecord(old), req.user.id);
    req.session.flash = { type: 'success', message: 'Draft saved. Submit it for approval when it is ready.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// The lead's event page. extra: { partnerErrors, oldPartner } after a refused partner form (C59).
const NOT_ACCREDITED = 'Your organization is not yet accredited for this school year. SASO accepts activity proposals only from accredited organizations: finish the accreditation first (Manage > Accreditation).';

async function renderEventPage(req, res, status, event, extra = {}) {
  // The attendance code is shown only here, to the organization's own officers
  const attendanceCode = await attendanceModel.findCode(req.org.id, event.id);
  // Organizations that can be invited: every public one except this organization itself
  const partnerOrgs = (await organizationModel.listPublic()).filter((o) => o.id !== req.org.id);
  res.status(status).render('manage/events/show', {
    // errors / oldRemarks / oldReport: a refused Return or Complete form, shown again with what was typed
    title: event.title, event, errors: extra.errors || [], oldRemarks: extra.oldRemarks || '', oldReport: extra.oldReport,
    today: today(), attendanceCode,
    reviewTrail: await reviewHistoryModel.listFor('event', event.id, req.org.id),
    partners: await eventPartnerModel.listForEvent(event.id),
    partnerOrgs,
    partnerTypes: eventPartnerModel.TYPES,
    partnersOpen: eventPartnerModel.OPEN_STATUSES.includes(event.status),
    partnerErrors: extra.partnerErrors || [],
    oldPartner: extra.oldPartner || { partner_type: 'co-host' },
    // C86: the documents this kind of activity needs, and the handbook's filing rule
    docChecklist: await eventDocumentModel.checklist(event.id, event.activity_type),
    docErrors: extra.docErrors || [],
    // C89a: the safety report of an off-campus activity, once its date is reached
    safetyReport: await safetyReportModel.findForEvent(event.id),
    safetyDue: safetyReportModel.isDue(event, today()),
    safetyErrors: extra.safetyErrors || [],
    oldSafety: extra.oldSafety || {},
    safetyOutcomes: safetyReportModel.OUTCOMES,
    // C88a: shown beside "Approve and send to SASO"
    notAccredited: ['draft', 'pending'].includes(event.status)
      && !(await accreditationModel.isAccredited(req.org.id, req.app.locals.schoolYearOf())) ? NOT_ACCREDITED : null,
    lateWarning: eventDocumentModel.lateFilingWarning(event.activity_type, toDateText(event.event_date),
      event.sent_to_saso_at ? toDateText(event.sent_to_saso_at) : today())
  });
}

// 'YYYY-MM-DD' of a DATE / DATETIME value from the database (local time)
function toDateText(value) {
  const d = new Date(value);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

// ---------- Required documents (C86, Student Handbook Appendix IV) ----------
// Every officer on this page (PRO, VP, President) may upload; the mount checked the role BEFORE multer.
const DOCS_OPEN = ['draft', 'pending', 'saso_review'];
const DOC_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };

router.post('/:id/documents/:key', documentUpload('event-docs'), async (req, res, next) => {
  const discard = () => { if (req.file) require('fs').unlink(req.file.path, () => {}); };
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    const docs = event ? (eventDocumentModel.TYPES[event.activity_type] || eventDocumentModel.TYPES.on_campus).docs : [];
    // Only a document this kind of activity needs (allow-list); anything else is not found
    if (!event || !docs.includes(req.params.key)) {
      discard();
      return notFound(res);
    }
    const errors = [];
    if (!DOCS_OPEN.includes(event.status)) errors.push('Documents can be changed only until SASO approves the activity.');
    else if (req.uploadError) errors.push(req.uploadError);
    else if (!req.file) errors.push('Choose a PDF, JPG or PNG file.');
    else {
      const type = realDocumentType(req.file.path);
      if (!type || !req.file.filename.endsWith(`.${type}`)) errors.push('That file is not a real PDF, JPG or PNG.');
    }
    if (errors.length > 0) {
      discard();
      return renderEventPage(req, res, 422, event, { docErrors: errors });
    }
    const type = realDocumentType(req.file.path);
    const previous = await eventDocumentModel.save(event.id, req.params.key, req.file.filename, type, req.user.id);
    if (previous) require('fs').unlink(path.join(privateDir('event-docs'), path.basename(previous)), () => {});
    req.session.flash = { type: 'success', message: `${eventDocumentModel.DOCUMENTS[req.params.key][0]} uploaded.` };
    res.redirect(303, `/manage/events/${id}#documents`);
  } catch (err) {
    discard();
    next(err);
  }
});

router.get('/:id/documents/:key', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    const file = event ? await eventDocumentModel.findFile(event.id, req.params.key) : null;
    if (!file) return notFound(res);
    sendEventDocument(res, file, notFound);
  } catch (err) {
    next(err);
  }
});

// Shown inline with a safe name; shared with the SASO review page
function sendEventDocument(res, file, notFoundFn) {
  res.set('Content-Type', DOC_MIME[file.file_type]);
  res.set('Content-Disposition', `inline; filename="${file.doc_key}.${file.file_type}"`);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(privateDir('event-docs'), path.basename(file.file_name)), (err) => {
    if (err && !res.headersSent) notFoundFn(res);
  });
}

// ---------- View one ----------
router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    await renderEventPage(req, res, 200, event);
  } catch (err) {
    next(err);
  }
});

// ---------- Edit (drafts, and published events -> back to pending, C14) ----------
const EDITABLE = ['draft', 'published'];
const NOT_EDITABLE = 'Only drafts and published events can be edited. Pending events wait for the reviewer.';

router.get('/:id/edit', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    if (!EDITABLE.includes(event.status)) {
      req.session.flash = { type: 'error', message: NOT_EDITABLE };
      return res.redirect(303, `/manage/events/${id}`);
    }
    await renderForm(res, 200, 'Edit event', `/manage/events/${id}`, [], toFormValues(event), event.review_remarks,
      event.status === 'published');
  } catch (err) {
    next(err);
  }
});

router.post('/:id', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const existing = id ? await eventModel.findById(req.org.id, id) : null;
    if (!existing) return notFound(res);
    if (!EDITABLE.includes(existing.status)) return refuseOrNotFound(req, res, id, NOT_EDITABLE);
    const live = existing.status === 'published';

    const { old, errors } = validate(req.body);
    // Students may already be registered: the new capacity must still fit them
    if (errors.length === 0 && old.capacity !== '' && Number(old.capacity) < existing.registered_count) {
      errors.push(`Capacity cannot be lower than the ${existing.registered_count} students already registered.`);
    }
    if (errors.length === 0) {
      const examError = await checkExams(old);   // C86
      if (examError) errors.push(examError);
    }
    if (errors.length === 0) {
      const venueError = await checkVenue(req, old, id);
      if (venueError) errors.push(venueError);
    }
    if (errors.length > 0) {
      return await renderForm(res, 422, 'Edit event', `/manage/events/${id}`, errors, old, existing.review_remarks, live);
    }

    // The status is checked again inside the SQL, in case it changed since we read it
    const changed = live
      ? await eventModel.updatePublished(req.org.id, id, toRecord(old))
      : await eventModel.updateDraft(req.org.id, id, toRecord(old));
    if (changed === 0) return refuseOrNotFound(req, res, id, NOT_EDITABLE);
    req.session.flash = {
      type: 'success',
      message: live
        ? 'Changes saved and sent for approval. The event is hidden until it is approved again.'
        : 'Draft updated.'
    };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Delete (drafts only) ----------
router.post('/:id/delete', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    // A draft may already have photos and videos: note their files before the rows are deleted
    const media = [...await eventPhotoModel.listForEvent(id), ...await eventVideoModel.listForEvent(id)];
    const changed = await eventModel.deleteDraft(req.org.id, id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only drafts can be deleted. Published events are cancelled instead.');
    // The rows went with the event (ON DELETE CASCADE); delete the uploaded files too
    media.forEach((m) => removeUploadedPhoto(m.file_path));
    req.session.flash = { type: 'success', message: 'Draft deleted.' };
    res.redirect(303, '/manage/events');
  } catch (err) {
    next(err);
  }
});

// ---------- Submit: draft -> pending ----------
router.post('/:id/submit', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const taken = await venueTakenNow(req, await eventModel.findById(req.org.id, id));
    if (taken) {
      req.session.flash = { type: 'error', message: taken };
      return res.redirect(303, `/manage/events/${id}`);
    }
    const changed = await eventModel.submit(req.org.id, id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only drafts can be submitted for approval.');
    req.session.flash = { type: 'success', message: 'Submitted for approval.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Approve: pending -> saso_review (SASO publishes it, C30b) ----------
router.post('/:id/approve', reviewersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    // C88a: only an organization accredited for this school year sends proposals to SASO
    if (!(await accreditationModel.isAccredited(req.org.id, req.app.locals.schoolYearOf()))) {
      req.session.flash = { type: 'error', message: NOT_ACCREDITED };
      return res.redirect(303, `/manage/events/${id}`);
    }
    const taken = await venueTakenNow(req, await eventModel.findById(req.org.id, id));
    if (taken) {
      req.session.flash = { type: 'error', message: taken };
      return res.redirect(303, `/manage/events/${id}`);
    }
    // Co-hosts (C59): SASO gets the proposal only after every invited organization answered
    const unanswered = await eventPartnerModel.countUnanswered(id);
    if (unanswered > 0) {
      req.session.flash = {
        type: 'error',
        message: `${unanswered} invited organization${unanswered === 1 ? ' has' : 's have'} not answered yet. Wait for the answer, or remove the invitation, before sending it to SASO.`
      };
      return res.redirect(303, `/manage/events/${id}`);
    }
    const changed = await eventModel.approve(req.org.id, id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only pending events can be approved.');
    await reviewHistoryModel.record({ itemType: 'event', itemId: id, orgId: req.org.id, reviewerId: req.user.id, stage: 'organization', action: 'approved' });
    const decided = await eventModel.findById(req.org.id, id);
    if (decided) await notifyAuthor(req, decided.created_by, `Your event "${decided.title}" was approved and sent to SASO.`, `/manage/events/${decided.id}`);
    // C86: the handbook's filing rule is a warning only (team decision); SASO sees it too
    const late = decided ? eventDocumentModel.lateFilingWarning(decided.activity_type, toDateText(decided.event_date), today()) : null;
    req.session.flash = {
      type: 'success',
      message: `Approved and sent to SASO. It is published when the SASO head approves the activity.${late ? ` Note: ${late}` : ''}`
    };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Return: pending -> draft, remarks required ----------
router.post('/:id/return', reviewersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks === '' || remarks.length > 500) {
      const event = await eventModel.findById(req.org.id, id);
      if (!event) return notFound(res);
      return renderEventPage(req, res, 422, event, {
        oldRemarks: remarks, errors: ['Remarks are required when returning a draft (up to 500 characters).']
      });
    }
    const changed = await eventModel.returnToDraft(req.org.id, id, req.user.id, remarks);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only pending events can be returned.');
    await reviewHistoryModel.record({ itemType: 'event', itemId: id, orgId: req.org.id, reviewerId: req.user.id, stage: 'organization', action: 'returned', remarks });
    const decided = await eventModel.findById(req.org.id, id);
    if (decided) await notifyAuthor(req, decided.created_by, `Your event "${decided.title}" was returned to you with remarks.`, `/manage/events/${decided.id}`);
    req.session.flash = { type: 'success', message: 'Returned to draft with your remarks.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Cancel: published -> cancelled ----------
router.post('/:id/cancel', reviewersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await eventModel.cancel(req.org.id, id, req.user.id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Only published events can be cancelled.');
    req.session.flash = { type: 'success', message: 'Event cancelled. It stays visible to students as cancelled.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Complete: published -> completed, with the post-activity report ----------
// C96: the same form takes photos of the event (optional), with the rules of the Photos page (C13):
// writersOnly runs BEFORE multer, JPG/PNG/WebP only, 5 MB each, at most 10, first bytes checked,
// server-chosen names. A refused form keeps no file; the photos must be chosen again.
const uploadCompletionPhotos = photoUpload('events');

router.post('/:id/complete', writersOnly, uploadCompletionPhotos, async (req, res, next) => {
  const files = req.files || [];
  try {
    const id = parseId(req.params.id);
    if (!id) {
      removeFiles(files);
      return notFound(res);
    }
    // The post-activity report (FR-ACT-03): what happened and how many attended
    const oldReport = {
      documentation: String(req.body.documentation ?? '').trim(),
      attendance: String(req.body.attendance ?? '').trim()
    };
    const errors = [];
    if (oldReport.documentation === '' || oldReport.documentation.length > 5000) {
      errors.push('Write what happened at the event (up to 5,000 characters).');
    }
    if (!/^\d{1,5}$/.test(oldReport.attendance)) {
      errors.push('Enter how many people attended, as a whole number (0 to 99999).');
    }
    // Photos are optional; any chosen must be real images
    const real = files.filter((file) => isRealImage(file.path));
    const skipped = (req.skippedFiles || 0) + (files.length - real.length);
    if (req.uploadError) errors.push(req.uploadError);
    if (skipped > 0) errors.push(`Photos must be JPG, PNG or WebP images (${skipped} file(s) refused). Choose them again.`);
    if (errors.length > 0) {
      removeFiles(files);
      const event = await eventModel.findById(req.org.id, id);
      if (!event) return notFound(res);
      return renderEventPage(req, res, 422, event, { errors, oldReport });
    }
    const changed = await eventModel.complete(req.org.id, id, oldReport.documentation, Number(oldReport.attendance));
    if (changed === 0) {
      removeFiles(files);
      return refuseOrNotFound(req, res, id, 'Only published events can be completed, on or after the event date.');
    }
    if (real.length > 0) await eventPhotoModel.addMany(id, real.map((file) => `/uploads/events/${file.filename}`));
    req.session.flash = {
      type: 'success',
      message: real.length > 0
        ? `Post-activity report filed and ${real.length} photo(s) added. The event is completed.`
        : 'Post-activity report filed. The event is completed; you can add photos any time from "Photos and videos".'
    };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    removeFiles(files);
    next(err);
  }
});

// ---------- Safety report (C89a): President only, once, after an off-campus activity ----------
router.post('/:id/safety-report', presidentOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    if (!safetyReportModel.isDue(event, today())) {
      req.session.flash = { type: 'error', message: 'A safety report is filed after an off-campus activity, from its date on.' };
      return res.redirect(303, `/manage/events/${id}`);
    }
    const old = {
      outcome: String(req.body.outcome ?? '').trim(),
      details: String(req.body.details ?? '').trim(),
      actions_taken: String(req.body.actions_taken ?? '').trim()
    };
    const errors = [];
    if (!Object.keys(safetyReportModel.OUTCOMES).includes(old.outcome)) errors.push('Choose whether anything happened.');
    if (old.outcome === 'incident') {
      if (old.details === '' || old.details.length > 3000) errors.push('Describe what happened (up to 3,000 characters).');
      if (old.actions_taken === '' || old.actions_taken.length > 3000) errors.push('Say what was done about it (up to 3,000 characters).');
    }
    if (errors.length > 0) return renderEventPage(req, res, 422, event, { safetyErrors: errors, oldSafety: old });
    const incident = old.outcome === 'incident';
    const filed = await safetyReportModel.create(event.id, old.outcome, incident ? old.details : null, incident ? old.actions_taken : null, req.user.id);
    if (!filed) {
      req.session.flash = { type: 'error', message: 'The safety report was already filed.' };
      return res.redirect(303, `/manage/events/${id}`);
    }
    await auditModel.record(req, 'event.safety_report', { targetType: 'event', targetId: event.id, orgId: req.org.id, details: old.outcome });
    // An incident goes to every SASO staff member at once (in-app + e-mail; never breaks the action)
    if (incident) {
      for (const staffId of await userModel.listSasoStaffIds()) {
        await notify(staffId, `Incident reported: ${req.org.acronym}, "${event.title}".`, '/saso/safety-reports',
          ['The organization filed a safety report with an incident. Open it to read what happened and what was done.']);
      }
    }
    req.session.flash = { type: 'success', message: incident ? 'Safety report filed. SASO has been told about the incident.' : 'Safety report filed: no incident.' };
    res.redirect(303, `/manage/events/${id}#safety`);
  } catch (err) {
    next(err);
  }
});

// ---------- Attendance (FR-ATT-01): open on the event day, show the code at the venue ----------
// Letters and digits that cannot be mixed up when read from a screen (no 0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newAttendanceCode() {
  return Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
}

router.post('/:id/attendance/open', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await attendanceModel.open(req.org.id, id, newAttendanceCode());
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Attendance can be opened only on the day of a published event.');
    req.session.flash = { type: 'success', message: 'Attendance is open. Show the code at the venue; registered students type it on the event page.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/attendance/close', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const changed = await attendanceModel.close(req.org.id, id);
    if (changed === 0) return refuseOrNotFound(req, res, id, 'Attendance is not open.');
    req.session.flash = { type: 'success', message: 'Attendance closed.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Evaluation results (FR-EVL-02): averages and comments, never names ----------
router.get('/:id/evaluations', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    const summary = await evaluationModel.summary(id);
    res.render('evaluations/summary', {
      title: `Evaluations: ${event.title}`, event, summary, questions: evaluationModel.QUESTIONS,
      backHref: `/manage/events/${id}`, backLabel: 'Back to the event'
    });
  } catch (err) {
    next(err);
  }
});

// ---------- Documentation (completed events only) ----------
router.get('/:id/documentation', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    if (event.status !== 'completed') {
      req.session.flash = { type: 'error', message: 'Documentation can only be added to completed events.' };
      return res.redirect(303, `/manage/events/${id}`);
    }
    res.render('manage/events/documentation', {
      title: 'Event documentation', event, errors: [],
      old: { documentation: event.documentation || '', attendance: event.actual_attendance === null ? '' : String(event.actual_attendance) }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/documentation', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const old = {
      documentation: String(req.body.documentation ?? '').trim(),
      attendance: String(req.body.attendance ?? '').trim()   // C68: may be corrected when SASO returns the report
    };
    const errors = [];
    if (old.documentation === '' || old.documentation.length > 5000) errors.push('Documentation is required (up to 5,000 characters).');
    if (old.attendance !== '' && !/^\d{1,5}$/.test(old.attendance)) errors.push('Attendance must be a whole number (0 to 99999).');
    if (errors.length > 0) {
      const event = await eventModel.findById(req.org.id, id);
      if (!event) return notFound(res);
      return res.status(422).render('manage/events/documentation', { title: 'Event documentation', event, old, errors });
    }
    const before = await eventModel.findById(req.org.id, id);
    if (!before) return notFound(res);
    const changed = await eventModel.saveDocumentation(req.org.id, id, old.documentation, old.attendance === '' ? null : Number(old.attendance));
    if (changed === 0) {
      return refuseOrNotFound(req, res, id, before.report_review === 'verified'
        ? 'SASO verified this report, so it can no longer be changed.'
        : 'Documentation can only be added to completed events.');
    }
    req.session.flash = {
      type: 'success',
      message: before.report_review === 'returned'
        ? 'Report fixed and sent back to SASO.'
        : 'Documentation saved. It is shown on the public event page.'
    };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Co-hosts and partners (C59): the LEAD organization's PRO / President ----------
// The event must be this organization's own (findById with req.org.id): a co-host's officers get 404.
// Partners change only while the event is a draft or waiting for the organization's approval.
const PARTNER_CLOSED = 'Partners can only be changed while the event is a draft or waiting for approval.';

router.post('/:id/partners', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    if (!eventPartnerModel.OPEN_STATUSES.includes(event.status)) {
      req.session.flash = { type: 'error', message: PARTNER_CLOSED };
      return res.redirect(303, `/manage/events/${id}`);
    }
    const old = {
      partner_org: String(req.body.partner_org ?? '').trim(),
      partner_name: String(req.body.partner_name ?? '').trim(),
      partner_type: String(req.body.partner_type ?? '').trim()
    };
    const errors = [];
    if (!eventPartnerModel.TYPES.includes(old.partner_type)) errors.push('Choose co-host or partner.');
    const orgId = /^[1-9]\d*$/.test(old.partner_org) ? Number(old.partner_org) : null;
    let invited = null;
    if (old.partner_org !== '' && old.partner_name !== '') {
      errors.push('Choose an organization OR type the name of an outside group, not both.');
    } else if (old.partner_org !== '') {
      if (orgId === req.org.id) {
        errors.push('An organization cannot invite itself.');
      } else {
        // Allow-list: only an organization the public can see (accredited, not inactive)
        invited = (await organizationModel.listPublic()).find((o) => o.id === orgId) || null;
        if (!invited) errors.push('Choose an organization from the list.');
      }
    } else if (old.partner_name === '' || old.partner_name.length > 150) {
      errors.push('Choose an organization, or type the name of an outside group (up to 150 characters).');
    }
    if (errors.length > 0) return renderEventPage(req, res, 422, event, { partnerErrors: errors, oldPartner: old });

    try {
      if (invited) await eventPartnerModel.inviteOrg(id, invited.id, old.partner_type, req.user.id);
      else await eventPartnerModel.addOutside(id, old.partner_name, old.partner_type, req.user.id);
    } catch (err) {
      // UNIQUE (event_id, org_id) / (event_id, partner_name): the same partner twice
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return renderEventPage(req, res, 422, event, {
        partnerErrors: ['That organization or group is already a partner of this event.'], oldPartner: old
      });
    }
    if (invited) {
      // The invited organization's President and VP for Internal Affairs answer it
      const answerers = await eventPartnerModel.listAnswerers(invited.id, req.app.locals.schoolYearOf());
      for (const userId of answerers) {
        await notify(userId, `${req.org.acronym} invited ${invited.acronym} to ${old.partner_type === 'co-host' ? 'co-host' : 'partner in'} "${event.title}".`,
          '/manage/partner-events', ['Open Co-hosted events to accept or decline.']);
      }
    }
    req.session.flash = {
      type: 'success',
      message: invited ? `${invited.acronym} was invited. It must accept or decline before the event goes to SASO.` : `${old.partner_name} was added as a ${old.partner_type}.`
    };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/partners/:partnerId/delete', writersOnly, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const partnerId = parseId(req.params.partnerId);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event || !partnerId) return notFound(res);
    const changed = await eventPartnerModel.remove(req.org.id, id, partnerId);
    if (changed === 0) {
      if (!eventPartnerModel.OPEN_STATUSES.includes(event.status)) {
        req.session.flash = { type: 'error', message: PARTNER_CLOSED };
        return res.redirect(303, `/manage/events/${id}`);
      }
      return notFound(res);
    }
    req.session.flash = { type: 'success', message: 'Partner removed.' };
    res.redirect(303, `/manage/events/${id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Registrants (all three roles) ----------
router.get('/:id/registrants', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const event = id ? await eventModel.findById(req.org.id, id) : null;
    if (!event) return notFound(res);
    const registrants = await eventModel.listRegistrants(req.org.id, id);
    // C87 / C87b: each registrant's parent's permit and medical certificate (only for the kinds that need them)
    let studentDocs = null;
    if (eventDocumentModel.needsParticipantDocs(event.activity_type)) {
      studentDocs = {};
      (await participantDocumentModel.listForRegistrants(id, event.event_date)).forEach((d) => { studentDocs[d.user_id] = d; });
    }
    res.render('manage/events/registrants', { title: 'Registrants', event, registrants, studentDocs });
  } catch (err) {
    next(err);
  }
});

// C87 / C87b: a registrant's permit or medical certificate. The event is found inside this organization
// (findById with req.org.id), and the document only if its owner registered for this event -> otherwise 404.
router.get('/:id/participant-documents/:docId', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const docId = parseId(req.params.docId);
    const event = id && docId ? await eventModel.findById(req.org.id, id) : null;
    const doc = event ? await participantDocumentModel.findForRegistrant(event.id, docId) : null;
    if (!doc) return notFound(res);
    sendParticipantDocument(res, doc, notFound);
  } catch (err) {
    next(err);
  }
});

// ---------- Photos (completed events only, PRO and President) ----------
// Photos and videos can be prepared on a DRAFT (before it is sent for approval) and added to a
// COMPLETED event (documentation, no new approval needed). Pending and published events are
// locked so nothing changes while the reviewer looks at it or while it is live.
// The public page shows them only once the event is completed.
const MEDIA_STATUSES = ['draft', 'completed'];
const uploadEventPhotos = photoUpload('events');

// Finds the event for a photo page. Sends the 404 / refusal itself and returns null.
async function findPhotoEvent(req, res) {
  const id = parseId(req.params.id);
  const event = id ? await eventModel.findById(req.org.id, id) : null;
  if (!event) {
    notFound(res);
    return null;
  }
  if (!MEDIA_STATUSES.includes(event.status)) {
    req.session.flash = {
      type: 'error',
      message: 'Photos and videos can be added to a draft, or after the event is marked completed.'
    };
    res.redirect(303, `/manage/events/${id}`);
    return null;
  }
  return event;
}

// The photos page also manages videos. extra: { videoErrors, videoTitle } after a failed video upload.
async function renderPhotos(res, status, event, errors, extra = {}) {
  const photos = await eventPhotoModel.listForEvent(event.id);
  const videos = await eventVideoModel.listForEvent(event.id);
  res.status(status).render('manage/events/photos', {
    title: `Photos and videos: ${event.title}`, event, photos, videos, errors, maxFiles: MAX_FILES,
    videoErrors: extra.videoErrors || [], videoTitle: extra.videoTitle || ''
  });
}

router.get('/:id/photos', writersOnly, async (req, res, next) => {
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return;
    await renderPhotos(res, 200, event, []);
  } catch (err) {
    next(err);
  }
});

// writersOnly runs BEFORE uploadEventPhotos, so no file is saved for the wrong role
router.post('/:id/photos', writersOnly, uploadEventPhotos, async (req, res, next) => {
  const files = req.files || [];
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return removeFiles(files);

    const real = files.filter((file) => isRealImage(file.path));
    const skipped = (req.skippedFiles || 0) + (files.length - real.length);
    const errors = [];
    if (req.uploadError) errors.push(req.uploadError);
    if (skipped > 0) errors.push(`Only JPG, PNG or WebP images can be uploaded (${skipped} file(s) refused).`);
    if (files.length === 0 && errors.length === 0) errors.push('Choose at least one photo to upload.');
    if (errors.length > 0) {
      removeFiles(files); // all or nothing: fix the selection and upload again
      return renderPhotos(res, 422, event, errors);
    }

    await eventPhotoModel.addMany(event.id, real.map((file) => `/uploads/events/${file.filename}`));
    req.session.flash = { type: 'success', message: `${real.length} photo(s) added.` };
    res.redirect(303, `/manage/events/${event.id}/photos`);
  } catch (err) {
    removeFiles(files);
    next(err);
  }
});

router.post('/:id/photos/:photoId/caption', writersOnly, async (req, res, next) => {
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return;
    const photoId = parseId(req.params.photoId);
    const caption = String(req.body.caption ?? '').trim();
    if (caption.length > 150) {
      return renderPhotos(res, 422, event, ['A caption can be up to 150 characters.']);
    }
    const changed = photoId ? await eventPhotoModel.updateCaption(event.id, photoId, caption || null) : 0;
    if (changed === 0) return notFound(res);
    req.session.flash = { type: 'success', message: 'Caption saved.' };
    res.redirect(303, `/manage/events/${event.id}/photos`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/photos/:photoId/move', writersOnly, async (req, res, next) => {
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return;
    const photoId = parseId(req.params.photoId);
    const direction = req.body.direction;
    if (!photoId || !['up', 'down'].includes(direction)) return notFound(res);
    const result = await eventPhotoModel.move(event.id, photoId, direction);
    if (result === 'not_found') return notFound(res);
    if (result === 'edge') {
      req.session.flash = { type: 'error', message: 'That photo cannot move any further.' };
    }
    res.redirect(303, `/manage/events/${event.id}/photos`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/photos/:photoId/delete', writersOnly, async (req, res, next) => {
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return;
    const photoId = parseId(req.params.photoId);
    const filePath = photoId ? await eventPhotoModel.remove(event.id, photoId) : null;
    if (!filePath) return notFound(res);
    removeUploadedPhoto(filePath);
    req.session.flash = { type: 'success', message: 'Photo removed.' };
    res.redirect(303, `/manage/events/${event.id}/photos`);
  } catch (err) {
    next(err);
  }
});

// ---------- Delete a public event permanently (President only, C23) ----------
// Published, completed or cancelled. Step 1 shows what will be lost; step 2 deletes it.
const PUBLIC_STATUSES = ['published', 'completed', 'cancelled'];

async function findPublicEvent(req, res) {
  const id = parseId(req.params.id);
  const event = id ? await eventModel.findById(req.org.id, id) : null;
  if (!event) {
    notFound(res);
    return null;
  }
  if (!PUBLIC_STATUSES.includes(event.status)) {
    req.session.flash = { type: 'error', message: 'Only published, completed or cancelled events can be deleted this way.' };
    res.redirect(303, `/manage/events/${id}`);
    return null;
  }
  return event;
}

router.get('/:id/remove', presidentOnly, async (req, res, next) => {
  try {
    const event = await findPublicEvent(req, res);
    if (!event) return;
    const photos = await eventPhotoModel.listForEvent(event.id);
    const videos = await eventVideoModel.listForEvent(event.id);
    res.render('manage/events/remove', {
      title: `Delete: ${event.title}`, event, photoCount: photos.length, videoCount: videos.length
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/remove', presidentOnly, async (req, res, next) => {
  try {
    const event = await findPublicEvent(req, res);
    if (!event) return;
    // Note the uploaded files first: their rows are deleted with the event
    const media = [...await eventPhotoModel.listForEvent(event.id), ...await eventVideoModel.listForEvent(event.id)];
    const deleted = await eventModel.deletePublic(req.org.id, event.id);
    if (deleted === 0) return refuseOrNotFound(req, res, event.id, 'Only published, completed or cancelled events can be deleted this way.');
    media.forEach((m) => removeUploadedPhoto(m.file_path));
    req.session.flash = { type: 'success', message: `"${event.title}" was deleted permanently.` };
    res.redirect(303, '/manage/events');
  } catch (err) {
    next(err);
  }
});

// ---------- Videos (completed events only, PRO and President, C21) ----------
const uploadEventVideo = videoUpload('events');

// writersOnly runs BEFORE the upload, so no file is saved for the wrong role
router.post('/:id/videos', writersOnly, uploadEventVideo, async (req, res, next) => {
  const file = req.file || null;
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return removeFiles(file ? [file] : []);

    const title = String(req.body.title ?? '').trim();
    const errors = [];
    if (req.uploadError) errors.push(req.uploadError);
    if (req.skippedFiles) errors.push('Only MP4, WebM or MOV videos can be uploaded.');
    if (file && !isRealVideo(file.path)) errors.push('That file is not a real MP4, WebM or MOV video.');
    if (!file && errors.length === 0) errors.push('Choose a video to upload.');
    if (title === '' || title.length > 150) errors.push('Give the video a title (up to 150 characters).');
    if (errors.length > 0) {
      removeFiles(file ? [file] : []); // all or nothing
      return renderPhotos(res, 422, event, [], { videoErrors: errors, videoTitle: title });
    }

    await eventVideoModel.add(event.id, `/uploads/events/${file.filename}`, title);
    req.session.flash = { type: 'success', message: 'Video added.' };
    res.redirect(303, `/manage/events/${event.id}/photos#videos`);
  } catch (err) {
    removeFiles(file ? [file] : []);
    next(err);
  }
});

router.post('/:id/videos/:videoId/delete', writersOnly, async (req, res, next) => {
  try {
    const event = await findPhotoEvent(req, res);
    if (!event) return;
    const videoId = parseId(req.params.videoId);
    const filePath = videoId ? await eventVideoModel.remove(event.id, videoId) : null;
    if (!filePath) return notFound(res);
    removeUploadedPhoto(filePath);
    req.session.flash = { type: 'success', message: 'Video removed.' };
    res.redirect(303, `/manage/events/${event.id}/photos#videos`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.sendEventDocument = sendEventDocument;
