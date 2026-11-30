// All SQL for venues: the campus places events can book (FR-ACT-02). The SASO head manages the list;
// a retired venue (is_active = 0) stays for old events but cannot be chosen again.
// C64: each venue has its own opening hours (open_time, close_time) and open days (open_days).
const pool = require('../db');

// Weekday keys in JavaScript's getDay() order (0 = Sunday); the same values as the SET column
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

// MySQL returns a SET as 'mon,tue,wed'; the pages need an array
function withDays(row) {
  return row ? { ...row, open_days: row.open_days ? String(row.open_days).split(',') : [] } : null;
}

const COLUMNS = 'id, name, open_time, close_time, open_days';

async function listActive() {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM venues WHERE is_active = 1 ORDER BY name`);
  return rows.map(withDays);
}

async function findActive(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM venues WHERE id = ? AND is_active = 1`, [id]);
  return withDays(rows[0]);
}

// The SASO head's list, retired ones too, with how many events use each
async function listAll() {
  const [rows] = await pool.query(
    `SELECT v.id, v.name, v.open_time, v.close_time, v.open_days, v.is_active,
            (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id) AS events
     FROM venues v ORDER BY v.is_active DESC, v.name`
  );
  return rows.map(withDays);
}

// Any venue, retired too (the SASO head's edit page)
async function findById(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS}, is_active FROM venues WHERE id = ?`, [id]);
  return withDays(rows[0]);
}

// UNIQUE (name) refuses a second venue with the same name: the route catches ER_DUP_ENTRY
async function create(venue) {
  const [result] = await pool.query(
    'INSERT INTO venues (name, open_time, close_time, open_days) VALUES (?, ?, ?, ?)',
    [venue.name, venue.openTime, venue.closeTime, venue.openDays.join(',')]
  );
  return result.insertId;
}

// New hours and days apply to events saved from now on; booked events are not changed
async function updateRules(id, venue) {
  const [result] = await pool.query(
    'UPDATE venues SET open_time = ?, close_time = ?, open_days = ? WHERE id = ?',
    [venue.openTime, venue.closeTime, venue.openDays.join(','), id]
  );
  return result.affectedRows;
}

// Retire (0) or bring back (1). Never deleted: old events keep pointing to it.
async function setActive(id, active) {
  const [result] = await pool.query('UPDATE venues SET is_active = ? WHERE id = ?', [active ? 1 : 0, id]);
  return result.affectedRows;
}

// The venue's schedule for one month (public page, C64): every booking that holds the venue.
// Only published / completed events show their title; the page hides the rest as "Booked".
async function bookings(venueId, from, to) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.status, DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.start_time,
            COALESCE(e.end_time, ADDTIME(e.start_time, '02:00:00')) AS end_time, o.acronym AS org_acronym
     FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.venue_id = ? AND e.event_date BETWEEN ? AND ?
       AND e.status IN ('pending', 'saso_review', 'published', 'completed')
     ORDER BY e.event_date, e.start_time`,
    [venueId, from, to]
  );
  return rows;
}

// Does an event fit the venue's days and hours? Returns an error message, or null when it fits.
// date 'YYYY-MM-DD', times 'HH:MM' (or 'HH:MM:SS'); an event without an end time counts as
// two hours, the same rule as the double-booking check (C41).
// No database here, so the unit tests and the mutation check can call it directly.
function checkHours(venue, date, startTime, endTime, formatTime) {
  const [y, m, d] = date.split('-').map(Number);
  const day = DAYS[new Date(y, m - 1, d).getDay()];
  if (!venue.open_days.includes(day)) {
    return `${venue.name} is closed on ${DAY_NAMES[day]}s. It is open ${daysLabel(venue.open_days)}.`;
  }
  const start = startTime.slice(0, 5);
  const end = endTime ? endTime.slice(0, 5) : addTwoHours(start);
  const open = String(venue.open_time).slice(0, 5);
  const close = String(venue.close_time).slice(0, 5);
  if (start < open || end > close) {
    const hours = `${formatTime(open)} to ${formatTime(close)}`;
    return endTime
      ? `${venue.name} can be booked from ${hours} only.`
      : `${venue.name} can be booked from ${hours} only. An event without an end time counts as 2 hours.`;
  }
  return null;
}

// '19:30' -> '21:30'; past midnight stays above '23:59' so it is always after closing time
function addTwoHours(time) {
  const [h, m] = time.split(':').map(Number);
  return `${String(h + 2).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ['mon','tue','wed','thu','fri'] -> 'Monday to Friday'; other sets are listed: 'Monday, Wednesday and Friday'
function daysLabel(days) {
  const sorted = DAYS.filter((d) => days.includes(d));
  if (sorted.length === 7) return 'every day';
  if (sorted.length === 0) return 'on no day';
  const first = DAYS.indexOf(sorted[0]);
  const isRun = sorted.every((d, i) => DAYS.indexOf(d) === first + i);
  if (isRun && sorted.length >= 3) return `${DAY_NAMES[sorted[0]]} to ${DAY_NAMES[sorted[sorted.length - 1]]}`;
  const names = sorted.map((d) => DAY_NAMES[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

module.exports = {
  DAYS, DAY_NAMES, listActive, findActive, listAll, findById, create, updateRules, setActive, bookings,
  checkHours, daysLabel
};
