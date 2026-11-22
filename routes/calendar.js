// Public: a month calendar of every organization's published events (FR-CAL-01). No login needed.
// ?month=2026-11 picks the month (default: this month); ?org= and ?category= filter it.
const express = require('express');
const eventModel = require('../models/eventModel');
const organizationModel = require('../models/organizationModel');

const router = express.Router();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// 'YYYY-MM-DD' of a local date (no time-zone shift)
function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The month as { year, month (0-11) }; anything that is not 'YYYY-MM' (2000-2099) means this month
function readMonth(value) {
  const m = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(String(value ?? ''));
  const today = new Date();
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1 } : { year: today.getFullYear(), month: today.getMonth() };
}

// The weeks shown for a month: Sunday to Saturday, with the days of the months before and after
// that complete the first and last week. Each day lists its events.
function buildWeeks(year, month, events) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());            // back to Sunday
  const last = new Date(year, month + 1, 0);
  const end = new Date(year, month + 1, 0 + (6 - last.getDay()));     // forward to Saturday
  const today = ymd(new Date());
  const weeks = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0) weeks.push([]);
    const date = ymd(d);
    weeks[weeks.length - 1].push({
      date,
      day: d.getDate(),
      inMonth: d.getMonth() === month,
      isToday: date === today,
      events: events.filter((e) => e.event_date === date)
    });
  }
  return weeks;
}

router.get('/', async (req, res, next) => {
  try {
    const { year, month } = readMonth(req.query.month);
    // Filters are allow-listed: only a public organization's id, only a known category
    const organizations = await organizationModel.listPublicNames();
    const orgId = organizations.some((o) => String(o.id) === req.query.org) ? Number(req.query.org) : null;
    const category = organizationModel.CATEGORIES.includes(req.query.category) ? req.query.category : '';

    const from = ymd(new Date(year, month, 1));
    const to = ymd(new Date(year, month + 1, 0));
    const events = await eventModel.listForCalendar(from, to, orgId, category);

    const key = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
    const prev = new Date(year, month - 1, 1);
    const next = new Date(year, month + 1, 1);
    // Keep the filters when moving to another month
    const filters = `${orgId ? `&org=${orgId}` : ''}${category ? `&category=${category}` : ''}`;
    res.render('calendar/index', {
      title: `Calendar: ${MONTHS[month]} ${year}`,
      monthLabel: `${MONTHS[month]} ${year}`,
      monthKey: key(year, month),
      prevHref: `/calendar?month=${key(prev.getFullYear(), prev.getMonth())}${filters}`,
      nextHref: `/calendar?month=${key(next.getFullYear(), next.getMonth())}${filters}`,
      weeks: buildWeeks(year, month, events),
      events,
      organizations,
      orgId,
      category,
      categories: organizationModel.CATEGORIES
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.buildWeeks = buildWeeks;   // for the unit tests
module.exports.readMonth = readMonth;
