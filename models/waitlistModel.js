// All SQL for event_waitlist (C47), plus cancelling a registration, because a cancelled spot
// goes straight to the first student waiting.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');

// Joins the waitlist. Returns 'ok', 'closed' (not open for registration), 'not_full' (just register),
// 'registered' (already has a spot) or 'duplicate' (already waiting).
// The event row is locked so a spot freeing up at the same moment is handled one after the other.
async function join(eventId, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [events] = await conn.query(
      `SELECT e.id, e.capacity,
              (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) AS registered_count
       FROM events e
       JOIN organizations o ON o.id = e.org_id
       WHERE e.id = ? AND e.status = 'published' AND e.event_date >= CURDATE() AND o.status IN (?)
       FOR UPDATE`,
      [eventId, PUBLIC_STATUSES]
    );
    const event = events[0];
    let result = 'ok';
    if (!event) result = 'closed';
    else if (event.capacity === null || event.registered_count < event.capacity) result = 'not_full';
    else {
      const [mine] = await conn.query(
        'SELECT id FROM event_registrations WHERE event_id = ? AND user_id = ?', [eventId, userId]
      );
      if (mine.length > 0) result = 'registered';
      else await conn.query('INSERT INTO event_waitlist (event_id, user_id) VALUES (?, ?)', [eventId, userId]);
    }
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return 'duplicate';   // UNIQUE(event_id, user_id)
    throw err;
  } finally {
    conn.release();
  }
}

// Leaves the waitlist. Returns true when the student was on it.
async function leave(eventId, userId) {
  const [result] = await pool.query(
    'DELETE FROM event_waitlist WHERE event_id = ? AND user_id = ?', [eventId, userId]
  );
  return result.affectedRows === 1;
}

// 1 = next in line; null = not waiting
async function position(eventId, userId) {
  const [rows] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM event_waitlist w2
             WHERE w2.event_id = w.event_id AND (w2.joined_at < w.joined_at
               OR (w2.joined_at = w.joined_at AND w2.id <= w.id))) AS place
     FROM event_waitlist w
     WHERE w.event_id = ? AND w.user_id = ?`,
    [eventId, userId]
  );
  return rows[0] ? Number(rows[0].place) : null;
}

async function countForEvent(eventId) {
  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM event_waitlist WHERE event_id = ?', [eventId]);
  return Number(rows[0].total);
}

async function listForUser(userId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.start_time, e.venue, o.acronym AS org_acronym, w.joined_at
     FROM event_waitlist w
     JOIN events e ON e.id = w.event_id
     JOIN organizations o ON o.id = e.org_id
     WHERE w.user_id = ? AND e.event_date >= CURDATE()
     ORDER BY e.event_date`,
    [userId]
  );
  return rows;
}

// Cancels the student's own registration, allowed until the day BEFORE the event (on the day the
// spot can no longer be passed on, and attendance has started). In one transaction: the spot goes
// to the first student waiting, who leaves the waitlist.
// Returns { cancelled: false } or { cancelled: true, promotedUserId (or null), title }.
async function cancelRegistration(eventId, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [events] = await conn.query(
      `SELECT id, title FROM events
       WHERE id = ? AND status = 'published' AND event_date > CURDATE()
       FOR UPDATE`,
      [eventId]
    );
    if (events.length === 0) {
      await conn.rollback();
      return { cancelled: false };
    }
    // Ownership inside the SQL: only this student's own registration
    const [deleted] = await conn.query(
      'DELETE FROM event_registrations WHERE event_id = ? AND user_id = ?', [eventId, userId]
    );
    if (deleted.affectedRows === 0) {
      await conn.rollback();
      return { cancelled: false };
    }
    const [first] = await conn.query(
      'SELECT id, user_id FROM event_waitlist WHERE event_id = ? ORDER BY joined_at, id LIMIT 1 FOR UPDATE',
      [eventId]
    );
    let promotedUserId = null;
    if (first.length > 0) {
      await conn.query('INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)', [eventId, first[0].user_id]);
      await conn.query('DELETE FROM event_waitlist WHERE id = ?', [first[0].id]);
      promotedUserId = first[0].user_id;
    }
    await conn.commit();
    return { cancelled: true, promotedUserId, title: events[0].title };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { join, leave, position, countForEvent, listForUser, cancelRegistration };
