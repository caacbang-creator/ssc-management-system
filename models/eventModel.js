// All SQL for the events and event_registrations tables.
// Every status change has the CURRENT status in its WHERE clause, so an illegal
// transition changes 0 rows.
// Every officer query also has org_id in its WHERE (C28): an event of another organization
// changes 0 rows and is not found, so the route answers 404.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');
const { PARTNER_LABEL_SQL, HOSTED_BY_SQL } = require('./eventPartnerModel');

// Counts registrations for each event row (used in several SELECTs)
const REGISTERED_COUNT =
  '(SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) AS registered_count';

// The organization columns shown with public events
const ORG_COLUMNS = 'e.org_id, o.acronym AS org_acronym, o.name AS org_name';

// ---------- Public (organizations the public may see) ----------
// Published or cancelled events that have not happened yet. orgId optional: one organization's.
// Optional search and paging (FR-SRC-01): q looks in the title, venue and organization acronym
async function listUpcoming(orgId = null, { q = '', limit = null, offset = 0 } = {}) {
  const params = [PUBLIC_STATUSES];
  let where = '';
  if (orgId) {
    // The organization's own events AND the ones it accepted to co-host (C59)
    where = `AND ${HOSTED_BY_SQL}`;
    params.push(orgId, orgId);
  }
  if (q) {
    where += ' AND (e.title LIKE ? OR e.venue LIKE ? OR o.acronym LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  let page = '';
  if (limit) {
    page = 'LIMIT ? OFFSET ?';
    params.push(limit, offset);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, e.start_time, e.end_time, e.capacity, e.status,
            ${ORG_COLUMNS}, ${REGISTERED_COUNT}, ${PARTNER_LABEL_SQL}
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status IN ('published', 'cancelled') AND e.event_date >= CURDATE() AND o.status IN (?)
     ${where}
     ORDER BY e.event_date ASC, e.start_time ASC
     ${page}`,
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
    where += ` AND ${HOSTED_BY_SQL}`;   // its own events and the ones it co-hosts (C59)
    params.push(orgId, orgId);
  }
  if (category) {
    where += ' AND o.category = ?';
    params.push(category);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, e.start_time, e.status, ${ORG_COLUMNS}, ${PARTNER_LABEL_SQL}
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
    where = `AND ${HOSTED_BY_SQL}`;   // C59
    params.push(orgId, orgId);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.event_date, ${ORG_COLUMNS}, ${PARTNER_LABEL_SQL},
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
            e.capacity, e.documentation, e.status, e.activity_type, ${ORG_COLUMNS}, ${REGISTERED_COUNT}, ${PARTNER_LABEL_SQL},
            e.attendance_code IS NOT NULL AS attendance_open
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
    // Waiting for this event? Not any more (C47)
    await conn.query('DELETE FROM event_waitlist WHERE event_id = ? AND user_id = ?', [eventId, userId]);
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
    `SELECT e.id, e.org_id, e.created_by, e.title, e.description, e.activity_type, e.sent_to_saso_at,
            e.venue, e.venue_id, e.event_date, e.start_time, e.end_time,
            e.capacity, e.documentation, e.actual_attendance, e.report_submitted_at,
            e.report_review, e.report_saso_remarks, e.report_reviewed_at,
            e.status, e.review_remarks, e.published_at,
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

// C76: this organization's events that already happened (published or completed, date today or
// earlier), newest first: the choices for "This news is about the event…"
async function listPastForOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT id, title, event_date FROM events
     WHERE org_id = ? AND status IN ('published', 'completed') AND event_date <= CURDATE()
     ORDER BY event_date DESC LIMIT 100`,
    [orgId]
  );
  return rows;
}

async function create(orgId, event, userId) {
  const [result] = await pool.query(
    `INSERT INTO events (org_id, title, description, activity_type, venue, venue_id, event_date, start_time, end_time, capacity,
       status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    [orgId, event.title, event.description, event.activityType || 'on_campus', event.venue, event.venueId, event.eventDate, event.startTime,
      event.endTime, event.capacity, userId]
  );
  return result.insertId;
}

async function updateDraft(orgId, id, event) {
  const [result] = await pool.query(
    `UPDATE events
     SET title = ?, description = ?, activity_type = ?, venue = ?, venue_id = ?, event_date = ?, start_time = ?, end_time = ?, capacity = ?
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [event.title, event.description, event.activityType || 'on_campus', event.venue, event.venueId, event.eventDate, event.startTime,
      event.endTime, event.capacity, id, orgId]
  );
  return result.affectedRows;
}

// Editing a published event sends it back for approval (C14): the new details and the
// status change happen in ONE query, so a live event can never show unapproved text.
async function updatePublished(orgId, id, event) {
  const [result] = await pool.query(
    `UPDATE events
     SET title = ?, description = ?, activity_type = ?, venue = ?, venue_id = ?, event_date = ?, start_time = ?, end_time = ?, capacity = ?,
         status = 'pending', review_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [event.title, event.description, event.activityType || 'on_campus', event.venue, event.venueId, event.eventDate, event.startTime,
      event.endTime, event.capacity, id, orgId]
  );
  return result.affectedRows;
}

// Venue double-booking (FR-ACT-01): another event at the same campus venue on the same day whose
// time overlaps, of ANY organization, that is waiting for approval, with SASO or published.
// An event without an end time counts as two hours long (default, to be confirmed with SASO, C41).
// Two times overlap when each one starts before the other one ends.
async function findVenueConflict(venueId, date, startTime, endTime, excludeId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.status, e.start_time,
            COALESCE(e.end_time, ADDTIME(e.start_time, '02:00:00')) AS end_time, o.acronym AS org_acronym
     FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.venue_id = ? AND e.event_date = ? AND e.id <> ?
       AND e.status IN ('pending', 'saso_review', 'published')
       AND e.start_time < COALESCE(?, ADDTIME(?, '02:00:00'))
       AND ? < COALESCE(e.end_time, ADDTIME(e.start_time, '02:00:00'))
     ORDER BY e.start_time LIMIT 1`,
    [venueId, date, excludeId || 0, endTime, startTime, startTime]
  );
  return rows[0] || null;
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
// Not while a co-host invitation is unanswered (C59): checked in the SQL, so it holds even if the
// route's own check was passed a moment before an invitation was added.
// SASO publishes it (models/sasoReviewModel.js).
async function approve(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE events
     SET status = 'saso_review', reviewed_by = ?, review_remarks = NULL, saso_endorsed_by = NULL, sent_to_saso_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending'
       AND NOT EXISTS (SELECT 1 FROM event_partners p WHERE p.event_id = events.id AND p.status = 'invited')`,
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

// Days an organization has to file the post-activity report after the event
// (default, to be confirmed with SASO, C41)
const REPORT_DUE_DAYS = 7;

// published -> completed, only on or after the event date and only WITH the post-activity report
// (FR-ACT-03): the narrative and the actual attendance are saved in the same query.
async function complete(orgId, id, documentation, attendance) {
  const [result] = await pool.query(
    `UPDATE events
     SET status = 'completed', documentation = ?, actual_attendance = ?, report_submitted_at = NOW(),
         attendance_code = NULL, report_review = 'pending', report_saso_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'published' AND event_date <= CURDATE()`,
    [documentation, attendance, id, orgId]
  );
  return result.affectedRows;
}

// Documentation is only for completed events. C68: a report SASO verified is locked; one SASO
// returned goes back to SASO (pending) as soon as the organization saves the fix.
async function saveDocumentation(orgId, id, documentation, attendance) {
  const [result] = await pool.query(
    `UPDATE events
     SET documentation = ?, actual_attendance = COALESCE(?, actual_attendance),
         report_review = IF(report_review = 'returned', 'pending', report_review)
     WHERE id = ? AND org_id = ? AND status = 'completed'
       AND (report_review IS NULL OR report_review <> 'verified')`,
    [documentation, attendance, id, orgId]
  );
  return result.affectedRows;
}

// ---------- SASO checks post-activity reports (C68) ----------
const REPORT_COLUMNS = `e.id, e.org_id, e.title, e.venue, e.event_date, e.start_time, e.documentation, e.actual_attendance,
  e.report_submitted_at, e.report_review, e.report_reviewed_at, e.report_saso_remarks, e.created_by,
  o.acronym AS org_acronym, o.name AS org_name, ${REGISTERED_COUNT},
  (SELECT COUNT(*) FROM event_attendance a WHERE a.event_id = e.id) AS checked_in,
  (SELECT COUNT(*) FROM event_photos p WHERE p.event_id = e.id) AS photo_count,
  CONCAT(rv.first_name, ' ', rv.last_name) AS report_reviewer_name`;
const REPORT_FROM = `FROM events e JOIN organizations o ON o.id = e.org_id
  LEFT JOIN users rv ON rv.id = e.report_reviewed_by`;

// The queue: pending first (oldest report first), then the rest. status '' = every reviewed one.
async function listReportQueue(status) {
  const where = status ? 'e.report_review = ?' : 'e.report_review IS NOT NULL';
  const [rows] = await pool.query(
    `SELECT ${REPORT_COLUMNS} ${REPORT_FROM} WHERE e.status = 'completed' AND ${where}
     ORDER BY e.report_review = 'pending' DESC, e.report_submitted_at`,
    status ? [status] : []
  );
  return rows;
}

async function findReportForSaso(id) {
  const [rows] = await pool.query(
    `SELECT ${REPORT_COLUMNS} ${REPORT_FROM} WHERE e.id = ? AND e.status = 'completed' AND e.report_review IS NOT NULL`,
    [id]
  );
  return rows[0] || null;
}

// pending -> returned with remarks (SASO moderator or admin)
async function returnReport(id, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE events SET report_review = 'returned', report_saso_remarks = ?, report_reviewed_by = ?, report_reviewed_at = NOW()
     WHERE id = ? AND status = 'completed' AND report_review = 'pending'`,
    [remarks, userId, id]
  );
  return result.affectedRows;
}

// pending -> verified (SASO admin only, checked in the route). The status in the WHERE makes it once only.
async function verifyReport(id, userId) {
  const [result] = await pool.query(
    `UPDATE events SET report_review = 'verified', report_saso_remarks = NULL, report_reviewed_by = ?, report_reviewed_at = NOW()
     WHERE id = ? AND status = 'completed' AND report_review = 'pending'`,
    [userId, id]
  );
  return result.affectedRows;
}

// The JOIN on events makes the organization part of the query: another organization's
// event id returns no rows, even if a route forgot to check the event first.
async function listRegistrants(orgId, eventId) {
  const [rows] = await pool.query(
    `SELECT r.user_id, u.student_no, u.first_name, u.last_name, u.email, r.registered_at,
            EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = r.event_id AND a.user_id = r.user_id) AS attended
     FROM event_registrations r
     JOIN users u ON u.id = r.user_id
     JOIN events e ON e.id = r.event_id
     WHERE r.event_id = ? AND e.org_id = ?
     ORDER BY r.registered_at ASC`,
    [eventId, orgId]
  );
  return rows;
}

// Co-hosts (C59): an organization that ACCEPTED to co-host, and that SASO VERIFIED (C61), sees the
// event and its registrants.
// The event_partners JOIN is the check: any other organization gets no row (404).
async function findForCoHost(orgId, eventId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.start_time, e.end_time, e.venue, e.status, e.capacity,
            ${ORG_COLUMNS}, ${REGISTERED_COUNT}, p.partner_type
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     JOIN event_partners p ON p.event_id = e.id AND p.org_id = ? AND p.status = 'accepted' AND p.saso_status = 'verified'
     WHERE e.id = ?`,
    [orgId, eventId]
  );
  return rows[0] || null;
}

async function listRegistrantsForCoHost(orgId, eventId) {
  const [rows] = await pool.query(
    `SELECT u.student_no, u.first_name, u.last_name, u.email, r.registered_at,
            EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = r.event_id AND a.user_id = r.user_id) AS attended
     FROM event_registrations r
     JOIN users u ON u.id = r.user_id
     JOIN event_partners p ON p.event_id = r.event_id AND p.org_id = ? AND p.status = 'accepted' AND p.saso_status = 'verified'
     WHERE r.event_id = ?
     ORDER BY r.registered_at ASC`,
    [orgId, eventId]
  );
  return rows;
}

// ---------- Activity permit (C60) ----------
// An activity SASO approved has a permit: published and completed events, and cancelled ones
// (the permit then says it is not valid). Drafts, pending and saso_review events have none.
const PERMIT_STATUSES = ['published', 'completed', 'cancelled'];

// Gives the event the next permit number of this year, e.g. 'AP-2026-0007', if it has none yet.
// The number is the highest of the year + 1. If two approvals pick the same number at the same
// moment, UNIQUE (permit_no) refuses the second (ER_DUP_ENTRY) and it simply tries again.
async function assignPermitNo(eventId) {
  const prefix = `AP-${new Date().getFullYear()}-`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const [rows] = await pool.query(
      'SELECT MAX(CAST(SUBSTRING(permit_no, 9) AS UNSIGNED)) AS last FROM events WHERE permit_no LIKE ?',
      [`${prefix}%`]
    );
    const permitNo = `${prefix}${String(Number(rows[0].last || 0) + 1).padStart(4, '0')}`;
    try {
      const [result] = await pool.query(
        'UPDATE events SET permit_no = ? WHERE id = ? AND permit_no IS NULL AND status IN (?)',
        [permitNo, eventId, PERMIT_STATUSES]
      );
      return result.affectedRows;
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY' || attempt === 3) throw err;
    }
  }
  return 0;
}

// SASO's conditions for the permit (C61), saved with the approval. Only on an approved activity.
async function setPermitConditions(eventId, conditions) {
  await pool.query(
    'UPDATE events SET permit_conditions = ? WHERE id = ? AND status IN (?)',
    [conditions, eventId, PERMIT_STATUSES]
  );
}

// Everything printed on the permit. approver_name = the SASO head who approved it (review history, C57).
async function findForPermit(eventId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.start_time, e.end_time, e.venue, e.status, e.permit_no,
            e.permit_conditions, e.published_at, e.capacity, ${ORG_COLUMNS}, ${PARTNER_LABEL_SQL},
            CONCAT(en.first_name, ' ', en.last_name) AS endorser_name,
            ap.approver_name, ap.approver_role
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     LEFT JOIN users en ON en.id = e.saso_endorsed_by
     -- the SASO head who approved it, from the review history (C57)
     LEFT JOIN (
       SELECT h.item_id, CONCAT(u.first_name, ' ', u.last_name) AS approver_name, u.role AS approver_role
       FROM review_history h JOIN users u ON u.id = h.reviewer_id
       WHERE h.item_type = 'event' AND h.stage = 'saso' AND h.action = 'approved'
         AND h.id = (SELECT MAX(h2.id) FROM review_history h2
                     WHERE h2.item_type = 'event' AND h2.item_id = h.item_id AND h2.stage = 'saso' AND h2.action = 'approved')
     ) ap ON ap.item_id = e.id
     WHERE e.id = ? AND e.status IN (?)`,
    [eventId, PERMIT_STATUSES]
  );
  return rows[0] || null;
}

// ---------- Day-before reminders (C49) ----------
// Registrations for a published event happening TOMORROW whose reminder was not sent yet
async function listDueReminders() {
  const [rows] = await pool.query(
    `SELECT r.id, r.user_id, e.id AS event_id, e.title, e.start_time, e.venue, o.acronym AS org_acronym
     FROM event_registrations r
     JOIN events e ON e.id = r.event_id
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status = 'published' AND e.event_date = CURDATE() + INTERVAL 1 DAY
       AND r.reminder_sent_at IS NULL`
  );
  return rows;
}

// Claims one reminder. "AND reminder_sent_at IS NULL" makes it work once: if two runs overlap,
// only one of them changes the row (affectedRows 1), so the student is never told twice.
async function markReminded(registrationId) {
  const [result] = await pool.query(
    'UPDATE event_registrations SET reminder_sent_at = NOW() WHERE id = ? AND reminder_sent_at IS NULL',
    [registrationId]
  );
  return result.affectedRows === 1;
}

module.exports = {
  listPastForOrg,
  PERMIT_STATUSES,
  assignPermitNo,
  setPermitConditions,
  findForPermit,
  findForCoHost,
  listRegistrantsForCoHost,
  listDueReminders,
  markReminded,
  listUpcoming,
  listForCalendar,
  findVenueConflict,
  listReportQueue,
  findReportForSaso,
  returnReport,
  verifyReport,
  REPORT_DUE_DAYS,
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
