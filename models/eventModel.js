// All SQL for the events and event_registrations tables.
// Every status change has the CURRENT status in its WHERE clause, so an illegal
// transition changes 0 rows.
// Every officer query also has org_id in its WHERE (C28): an event of another organization
// changes 0 rows and is not found, so the route answers 404.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');

// Counts registrations for each event row (used in several SELECTs)
const REGISTERED_COUNT =
  '(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) AS registered_count';

// The organization columns shown with public events
const ORG_COLUMNS = 'e.org_id, o.acronym AS org_acronym, o.name AS org_name';

// ---------- Public (organizations the public may see) ----------
// Published or cancelled events that have not happened yet. orgId optional: one organization's.
async function listUpcoming(orgId = null) {
  const params = [PUBLIC_STATUSES];
  let where = '';
  if (orgId) {
    where = 'AND e.org_id = ?';
    params.push(orgId);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, e.start_time, e.end_time, e.capacity, e.status,
            ${ORG_COLUMNS}, ${REGISTERED_COUNT}
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status IN ('published', 'cancelled') AND e.event_date >= CURDATE() AND o.status IN (?)
     ${where}
     ORDER BY e.event_date ASC, e.start_time ASC`,
    params
  );
  return rows;
}

// The calendar (FR-CAL-01): one month of events the public may see, from every public organization.
// from / to are 'YYYY-MM-DD' built by the route; orgId and category are optional and already allow-listed.
async function listForCalendar(from, to, orgId = null, category = '') {
  const params = [from, to, PUBLIC_STATUSES];
  let where = '';
  if (orgId) {
    where += ' AND e.org_id = ?';
    params.push(orgId);
  }
  if (category) {
    where += ' AND o.category = ?';
    params.push(category);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, e.start_time, e.status, ${ORG_COLUMNS}
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status IN ('published', 'completed', 'cancelled') AND e.event_date BETWEEN ? AND ?
       AND o.status IN (?) ${where}
     ORDER BY e.event_date ASC, e.start_time ASC`,
    params
  );
  return rows;
}

// cover_path = the first photo (NULL when the event has none)
async function listCompleted(orgId = null) {
  const params = [PUBLIC_STATUSES];
  let where = '';
  if (orgId) {
    where = 'AND e.org_id = ?';
    params.push(orgId);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, ${ORG_COLUMNS},
            (SELECT p.file_path FROM event_photos p
             WHERE p.event_id = e.id ORDER BY p.sort_order LIMIT 1) AS cover_path,
            (SELECT COUNT(*) FROM event_photos p WHERE p.event_id = e.id) AS photo_count
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status = 'completed' AND o.status IN (?)
     ${where}
     ORDER BY e.event_date DESC`,
    params
  );
  return rows;
}

// Drafts and pending events are never shown to the public
async function findPublicById(id) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.description, e.venue, e.event_date, e.start_time, e.end_time,
            e.capacity, e.documentation, e.status, ${ORG_COLUMNS}, ${REGISTERED_COUNT}
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.id = ? AND e.status IN ('published', 'completed', 'cancelled') AND o.status IN (?)`,
    [id, PUBLIC_STATUSES]
  );
  return rows[0] || null;
}

// ---------- Registration ----------
async function isRegistered(eventId, userId) {
  const [rows] = await pool.query(
    'SELECT id FROM event_registrations WHERE event_id = ? AND user_id = ?',
    [eventId, userId]
  );
  return rows.length > 0;
}

// Registers a user inside a transaction. Returns 'ok', 'closed', 'full' or 'duplicate'.
// SELECT ... FOR UPDATE locks the event row, so two students clicking at the same
// moment are handled one after the other and the capacity can never be exceeded.
async function register(eventId, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [events] = await conn.query(
      `SELECT e.id, e.capacity FROM events e
       JOIN organizations o ON o.id = e.org_id
       WHERE e.id = ? AND e.status = 'published' AND e.event_date >= CURDATE() AND o.status IN (?)
       FOR UPDATE`,
      [eventId, PUBLIC_STATUSES]
    );
    if (events.length === 0) {
      await conn.rollback();
      return 'closed';
    }

    const [counts] = await conn.query(
      'SELECT COUNT(*) AS total FROM event_registrations WHERE event_id = ?',
      [eventId]
    );
    // capacity NULL = no limit (C22)
    if (events[0].capacity !== null && counts[0].total >= events[0].capacity) {
      await conn.rollback();
      return 'full';
    }

    await conn.query(
      'INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)',
      [eventId, userId]
    );
    await conn.commit();
    return 'ok';
  } catch (err) {
    await conn.rollback();
    // UNIQUE(event_id, user_id) is the final guard against double registration
    if (err.code === 'ER_DUP_ENTRY') return 'duplicate';
    throw err;
  } finally {
    conn.release();
  }
}

async function listRegistrationsForUser(userId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, e.start_time, e.status, r.registered_at,
            o.acronym AS org_acronym
     FROM event_registrations r
     JOIN events e ON e.id = r.event_id
     JOIN organizations o ON o.id = e.org_id
     WHERE r.user_id = ?
     ORDER BY e.event_date DESC`,
    [userId]
  );
  return rows;
}

// ---------- Officers (always inside one organization) ----------
async function listForManage(orgId, status) {
  const params = [orgId];
  let where = 'WHERE e.org_id = ?';
  if (status) {
    where += ' AND e.status = ?';
    params.push(status);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.status, e.capacity, ${REGISTERED_COUNT}
     FROM events e
     ${where}
     ORDER BY e.event_date DESC`,
    params
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    `SELECT e.id, e.org_id, e.created_by, e.title, e.description, e.venue, e.event_date, e.start_time, e.end_time,
            e.capacity, e.documentation, e.status, e.review_remarks, e.published_at,
            e.created_at, e.updated_at, ${REGISTERED_COUNT},
            CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            CONCAT(rv.first_name, ' ', rv.last_name) AS reviewer_name
     FROM events e
     JOIN users u ON u.id = e.created_by
     LEFT JOIN users rv ON rv.id = e.reviewed_by
     WHERE e.id = ? AND e.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

async function create(orgId, event, userId) {
  const [result] = await pool.query(
    `INSERT INTO events (org_id, title, description, venue, event_date, start_time, end_time, capacity,
       status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    [orgId, event.title, event.description, event.venue, event.eventDate, event.startTime,
      event.endTime, event.capacity, userId]
  );
  return result.insertId;
}

async function updateDraft(orgId, id, event) {
  const [result] = await pool.query(
    `UPDATE events
     SET title = ?, description = ?, venue = ?, event_date = ?, start_time = ?, end_time = ?, capacity = ?
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [event.title, event.description, event.venue, event.eventDate, event.startTime,
      event.endTime, event.capacity, id, orgId]
  );
  return result.affectedRows;
}

// Editing a published event sends it back for approval (C14): the new details and the
// status change happen in ONE query, so a live event can never show unapproved text.
async function updatePublished(orgId, id, event) {
  const [result] = await pool.query(
    `UPDATE events
     SET title = ?, description = ?, venue = ?, event_date = ?, start_time = ?, end_time = ?, capacity = ?,
         status = 'pending', review_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [event.title, event.description, event.venue, event.eventDate, event.startTime,
      event.endTime, event.capacity, id, orgId]
  );
  return result.affectedRows;
}

async function deleteDraft(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM events WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// President only (C23): permanently deletes an event that is public (published, completed or
// cancelled). Registrations, photos and videos rows go with it (ON DELETE CASCADE).
async function deletePublic(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM events WHERE id = ? AND org_id = ? AND status IN ('published', 'completed', 'cancelled')`,
    [id, orgId]
  );
  return result.affectedRows;
}

// draft -> pending
async function submit(orgId, id) {
  const [result] = await pool.query(
    `UPDATE events SET status = 'pending' WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// pending -> saso_review: approved by the organization, sent to SASO (C30b).
// SASO publishes it (models/sasoReviewModel.js).
async function approve(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE events
     SET status = 'saso_review', reviewed_by = ?, review_remarks = NULL, saso_endorsed_by = NULL
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// pending -> draft, with remarks
async function returnToDraft(orgId, id, reviewerId, remarks) {
  const [result] = await pool.query(
    `UPDATE events SET status = 'draft', reviewed_by = ?, review_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// published -> cancelled
async function cancel(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE events SET status = 'cancelled', reviewed_by = ?
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// published -> completed (only on or after the event date)
async function complete(orgId, id) {
  const [result] = await pool.query(
    `UPDATE events SET status = 'completed'
     WHERE id = ? AND org_id = ? AND status = 'published' AND event_date <= CURDATE()`,
    [id, orgId]
  );
  return result.affectedRows;
}

// Documentation is only for completed events
async function saveDocumentation(orgId, id, documentation) {
  const [result] = await pool.query(
    `UPDATE events SET documentation = ? WHERE id = ? AND org_id = ? AND status = 'completed'`,
    [documentation, id, orgId]
  );
  return result.affectedRows;
}

// The JOIN on events makes the organization part of the query: another organization's
// event id returns no rows, even if a route forgot to check the event first.
async function listRegistrants(orgId, eventId) {
  const [rows] = await pool.query(
    `SELECT u.student_no, u.first_name, u.last_name, u.email, r.registered_at
     FROM event_registrations r
     JOIN users u ON u.id = r.user_id
     JOIN events e ON e.id = r.event_id
     WHERE r.event_id = ? AND e.org_id = ?
     ORDER BY r.registered_at ASC`,
    [eventId, orgId]
  );
  return rows;
}

module.exports = {
  listUpcoming,
  listForCalendar,
  listCompleted,
  findPublicById,
  isRegistered,
  register,
  listRegistrationsForUser,
  listForManage,
  findById,
  create,
  updateDraft,
  updatePublished,
  deleteDraft,
  deletePublic,
  submit,
  approve,
  returnToDraft,
  cancel,
  complete,
  saveDocumentation,
  listRegistrants
};
