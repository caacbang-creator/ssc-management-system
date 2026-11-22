// All SQL for event attendance (FR-ATT-01/02). Officer functions take orgId first and have
// org_id = ? in the SQL, so an officer can only open attendance for their own organization's events.
const pool = require('../db');

// Open on the event day only (default, C42): the event is published and its date is today
async function open(orgId, eventId, code) {
  const [result] = await pool.query(
    `UPDATE events SET attendance_code = ?
     WHERE id = ? AND org_id = ? AND status = 'published' AND event_date = CURDATE()`,
    [code, eventId, orgId]
  );
  return result.affectedRows;
}

async function close(orgId, eventId) {
  const [result] = await pool.query(
    'UPDATE events SET attendance_code = NULL WHERE id = ? AND org_id = ? AND attendance_code IS NOT NULL',
    [eventId, orgId]
  );
  return result.affectedRows;
}

// The officers' view of the code (never shown on a public page)
async function findCode(orgId, eventId) {
  const [rows] = await pool.query('SELECT attendance_code FROM events WHERE id = ? AND org_id = ?', [eventId, orgId]);
  return rows[0] ? rows[0].attendance_code : null;
}

// A student records attendance. Every rule is in ONE insert: the code matches, attendance is open
// today, the event is published, and the student registered for it. UNIQUE blocks a second record.
// Returns 'ok', 'wrong' (code, closed, or not registered) or 'duplicate'.
async function record(eventId, userId, code) {
  try {
    const [result] = await pool.query(
      `INSERT INTO event_attendance (event_id, user_id)
       SELECT e.id, r.user_id
       FROM events e JOIN event_registrations r ON r.event_id = e.id AND r.user_id = ?
       WHERE e.id = ? AND e.status = 'published' AND e.event_date = CURDATE()
         AND e.attendance_code IS NOT NULL AND e.attendance_code = ?`,
      [userId, eventId, code]
    );
    return result.affectedRows === 1 ? 'ok' : 'wrong';
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return 'duplicate';
    throw err;
  }
}

async function hasAttended(eventId, userId) {
  const [rows] = await pool.query('SELECT id FROM event_attendance WHERE event_id = ? AND user_id = ?', [eventId, userId]);
  return rows.length > 0;
}

// For the certificate: the attendee's name and the completed event, or null (-> 404)
async function findCertificate(eventId, userId) {
  const [rows] = await pool.query(
    `SELECT u.first_name, u.last_name, e.id AS event_id, e.title, e.event_date, e.venue,
            o.name AS org_name, o.acronym AS org_acronym, a.recorded_at
     FROM event_attendance a
     JOIN users u ON u.id = a.user_id
     JOIN events e ON e.id = a.event_id
     JOIN organizations o ON o.id = e.org_id
     WHERE a.event_id = ? AND a.user_id = ? AND e.status = 'completed'`,
    [eventId, userId]
  );
  return rows[0] || null;
}

module.exports = { open, close, findCode, record, hasAttended, findCertificate };
