// Public venue schedules (C64). No login needed.
//   GET /venues        every campus venue with its open days and hours
//   GET /venues/:id    one venue's month: what is booked, which days it is closed (?month=2026-12)
// Published events show their title; events still waiting for approval show only "Booked",
// so nothing unpublished leaks (same rule as the double-booking message, C41).
const express = require('express');
const venueModel = require('../models/venueModel');
const { buildWeeks, readMonth } = require('./calendar');

const router = express.Router();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

router.get('/', async (req, res, next) => {
  try {
    const venues = await venueModel.listActive();
    res.render('venues/index', { title: 'Campus venues', venues });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const venue = id ? await venueModel.findActive(id) : null;
    if (!venue) return res.status(404).render('errors/404', { title: 'Page not found' });

    const { year, month } = readMonth(req.query.month);
    const from = ymd(new Date(year, month, 1));
    const to = ymd(new Date(year, month + 1, 0));
    const bookings = (await venueModel.bookings(venue.id, from, to)).map((b) => ({
      ...b, isPublic: b.status === 'published' || b.status === 'completed'
    }));

    const key = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
    const prev = new Date(year, month - 1, 1);
    const next = new Date(year, month + 1, 1);
    const venues = await venueModel.listActive();   // the switcher to the other venues
    res.render('venues/show', {
      title: `${venue.name}: ${MONTHS[month]} ${year}`,
      venue,
      venues,
      bookings,
      dayKeys: venueModel.DAYS,
      monthLabel: `${MONTHS[month]} ${year}`,
      prevHref: `/venues/${venue.id}?month=${key(prev.getFullYear(), prev.getMonth())}`,
      nextHref: `/venues/${venue.id}?month=${key(next.getFullYear(), next.getMonth())}`,
      weeks: buildWeeks(year, month, bookings)
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
