// The SASO head manages the campus venue list (FR-ACT-02). Mounted in app.js at /saso/venues with
// requireRole('saso_admin'). Venues are retired, never deleted, so old events keep their venue.
const express = require('express');
const venueModel = require('../models/venueModel');
const auditModel = require('../models/auditModel');

const router = express.Router();

async function renderList(res, status, oldName, errors) {
  const venues = await venueModel.listAll();
  return res.status(status).render('saso/venues', { title: 'Venues', venues, oldName, errors });
}

router.get('/', async (req, res, next) => {
  try {
    await renderList(res, 200, '', []);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name ?? '').trim();
    if (name.length < 2 || name.length > 150) {
      return await renderList(res, 422, name, ['The venue name must be 2 to 150 characters.']);
    }
    try {
      const id = await venueModel.create(name);
      await auditModel.record(req, 'saso.venue.create', { targetType: 'venue', targetId: id, details: name });
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return await renderList(res, 422, name, ['A venue with this name is already on the list.']);
    }
    req.session.flash = { type: 'success', message: `${name} added. Organizations can now choose it.` };
    res.redirect(303, '/saso/venues');
  } catch (err) {
    next(err);
  }
});

async function setActive(req, res, next, active) {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const changed = id ? await venueModel.setActive(id, active) : 0;
    if (changed === 0) return res.status(404).render('errors/404', { title: 'Page not found' });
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
