// C89a: safety (incident) reports. After an off-campus, overnight, outreach or field-trip activity the
// organization's President files one report: "no incident", or what happened and what was done
// (Student Handbook ch. 6: the organization and its adviser answer for the students' safety).
// One per activity (UNIQUE event_id) and final once filed. All SQL for event_safety_reports is here.
const pool = require('../db');
const { TYPES, needsParticipantDocs } = require('./eventDocumentModel');

const OUTCOMES = { no_incident: 'No incident', incident: 'Incident reported' };
const REPORTABLE_STATUSES = ['published', 'completed'];

// The kinds of activity that need a safety report: the same off-campus kinds as the students' documents
const REPORT_TYPES = Object.keys(TYPES).filter(needsParticipantDocs);

// Is a report due for this activity? Off-campus kind, held (published or completed), date reached.
function isDue(event, todayText) {
  return needsParticipantDocs(event.activity_type) && REPORTABLE_STATUSES.includes(event.status)
    && String(event.event_date).slice(0, 10) <= todayText;
}

async function findForEvent(eventId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.event_id, s.outcome, s.details, s.actions_taken, s.filed_at,
            CONCAT(u.first_name, ' ', u.last_name) AS filed_by_name
     FROM event_safety_reports s LEFT JOIN users u ON u.id = s.filed_by
     WHERE s.event_id = ?`,
    [eventId]
  );
  return rows[0] || null;
}

// Files the report. Returns false when one was already filed (UNIQUE event_id), so it stays final.
async function create(eventId, outcome, details, actionsTaken, userId) {
  try {
    await pool.query(
      `INSERT INTO event_safety_reports (event_id, outcome, details, actions_taken, filed_by)
       VALUES (?, ?, ?, ?, ?)`,
      [eventId, outcome, details, actionsTaken, userId]
    );
    return true;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return false;
    throw err;
  }
}

// SASO's list: every filed report (incidents first), and every activity still missing one
async function listFiled() {
  const [rows] = await pool.query(
    `SELECT s.id, s.outcome, s.details, s.actions_taken, s.filed_at, e.id AS event_id, e.title, e.event_date,
            e.activity_type, o.acronym AS org_acronym, CONCAT(u.first_name, ' ', u.last_name) AS filed_by_name
     FROM event_safety_reports s
     JOIN events e ON e.id = s.event_id
     JOIN organizations o ON o.id = e.org_id
     LEFT JOIN users u ON u.id = s.filed_by
     ORDER BY s.outcome = 'incident' DESC, s.filed_at DESC
     LIMIT 200`
  );
  return rows;
}

async function listMissing() {
  const [rows] = await pool.query(
    `SELECT e.id AS event_id, e.title, e.event_date, e.activity_type, o.acronym AS org_acronym,
            DATEDIFF(CURDATE(), e.event_date) AS days_since
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     LEFT JOIN event_safety_reports s ON s.event_id = e.id
     WHERE s.id IS NULL AND e.status IN (?) AND e.activity_type IN (?) AND e.event_date <= CURDATE()
     ORDER BY e.event_date ASC`,
    [REPORTABLE_STATUSES, REPORT_TYPES]
  );
  return rows;
}

module.exports = { OUTCOMES, REPORT_TYPES, REPORTABLE_STATUSES, isDue, findForEvent, create, listFiled, listMissing };
