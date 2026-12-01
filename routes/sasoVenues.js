// The SASO head manages the campus venue list (FR-ACT-02). Mounted in app.js at /saso/venues with
// requireRole('saso_admin'). Venues are retired, never deleted, so old events keep their venue.
// C64: each venue has its own opening hours and open days, set here.
const express = require('express');
const venueModel = require('../models/venueModel');
const auditModel = require('../models/auditModel');

const router = express.Router();

const BLANK = { name: '', open_time: '07:00', close_time: '21:00', open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] };

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Hours and days from the form. open_days arrives as one string or a list of checkbox values;
// only the seven known day keys are kept (allow-list).
function readRules(body) {
  const picked = [].concat(body.open_days ?? []).map((d) => String(d));
  const old = {
    open_time: String(body.open_time ?? '').trim(),
    close_time: String(body.close_time ?? '').trim(),
    open_days: venueModel.DAYS.filter((d) => picked.includes(d))
  };
  const errors = [];
  if (!isValidTime(old.open_time)) errors.push('Enter a valid opening time.');
  if (!isValidTime(old.close_time)) errors.push('Enter a valid closing time.');
  if (isValidTime(old.open_time) && isValidTime(old.close_time) && old.close_time <= old.open_time) {
    errors.push('The closing time must be later than the opening time.');
  }
  if (old.open_days.length === 0) errors.push('Tick at least one day the venue is open.');
  return { old, errors };
}

function toRecord(old) {
  return { name: old.name, openTime: old.open_time, closeTime: old.close_time, openDays: old.open_days };
}

async function renderList(res, status, old, errors) {
  const venues = await venueModel.listAll();
  return res.status(status).render('saso/venues', { title: 'Venues', venues, old, errors, days: venueModel.DAY_NAMES });
}

function renderEdit(res, status, venue, old, errors) {
  return res.status(status).render('saso/venue-edit', {
    title: `Edit ${venue.name}`, venue, old, errors, days: venueModel.DAY_NAMES
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderList(res, 200, BLANK, []);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { old, errors } = readRules(req.body);
    old.name = String(req.body.name ?? '').trim();
    if (old.name.length < 2 || old.name.length > 150) errors.unshift('The venue name must be 2 to 150 characters.');
    if (errors.length > 0) return await renderList(res, 422, old, errors);
    try {
      const id = await venueModel.create(toRecord(old));
      await auditModel.record(req, 'saso.venue.create', { targetType: 'venue', targetId: id, details: old.name });
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return await renderList(res, 422, old, ['A venue with this name is already on the list.']);
    }
    req.session.flash = { type: 'success', message: `${old.name} added. Organizations can now choose it.` };
    res.redirect(303, '/saso/venues');
  } catch (err) {
    next(err);
  }
});

// ---------- Edit one venue's hours and days (C64) ----------
router.get('/:id/edit', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const venue = id ? await venueModel.findById(id) : null;
    if (!venue) return notFound(res);
    const old = {
      open_time: String(venue.open_time).slice(0, 5),
      close_time: String(venue.close_time).slice(0, 5),
      open_days: venue.open_days
    };
    renderEdit(res, 200, venue, old, []);
  } catch (err) {
    next(err);
  }
});

router.post('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const venue = id ? await venueModel.findById(id) : null;
    if (!venue) return notFound(res);
    const { old, errors } = readRules(req.body);
    if (errors.length > 0) return renderEdit(res, 422, venue, old, errors);
    old.name = venue.name;
    const changed = await venueModel.updateRules(id, toRecord(old));
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'saso.venue.update', {
      targetType: 'venue', targetId: id, details: `${old.open_time}-${old.close_time} ${old.open_days.join(',')}`
    });
    req.session.flash = { type: 'success', message: `${venue.name}: new hours saved. They apply to events saved from now on.` };
    res.redirect(303, '/saso/venues');
  } catch (err) {
    next(err);
  }
});

async function setActive(req, res, next, active) {
  try {
    const id = parseId(req.params.id);
    const changed = id ? await venueModel.setActive(id, active) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, active ? 'saso.venue.restore' : 'saso.venue.retire', { targetType: 'venue', targetId: id });
    req.session.flash = { type: 'success', message: active ? 'Venue back on the list.' : 'Venue retired. Old events keep it; new events cannot choose it.' };
    res.redirect(303, '/saso/venues');
  } catch (err) {
    next(err);
  }
}

router.post('/:id/retire', (req, res, next) => setActive(req, res, next, false));
router.post('/:id/restore', (req, res, next) => setActive(req, res, next, true));

module.exports = router;
