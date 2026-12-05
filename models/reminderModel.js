// C89c: who to remind about activity deadlines (used by reminders.js, every hour). Read-only queries;
// reminder_log (accreditationModel.logReminder) makes each reminder go out only once.
//   listFilingDue        drafts / pending activities close to the handbook's filing deadline (C86)
//   listReportsOverdue   held activities whose post-activity report is not filed yet
//   listSafetyDue        off-campus activities held, safety report not filed (C89a)
//   listBlackoutsSoon    exam blackout weeks starting within the next 7 days (C86)
//   listPresidents       the active Presidents of the public organizations (for the exam blackout)
const pool = require('../db');
const { TYPES } = require('./eventDocumentModel');
const { REPORTABLE_STATUSES, REPORT_TYPES } = require('./safetyReportModel');
const { WEEK_BEFORE } = require('./examPeriodModel');

const FILING_WARN_DAYS = 3;   // remind this many days before the filing deadline is reached

// CASE e.activity_type WHEN 'on_campus' THEN 5 ... END, built from TYPES so the numbers live in one place
function leadDaysSql() {
  const keys = Object.keys(TYPES);
  return {
    sql: `CASE e.activity_type ${keys.map(() => 'WHEN ? THEN ?').join(' ')} ELSE 15 END`,
    params: keys.flatMap((k) => [k, TYPES[k].leadDays])
  };
}

// Not yet sent to SASO, and at most FILING_WARN_DAYS days before (or already past) the filing deadline
async function listFilingDue() {
  const lead = leadDaysSql();
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.activity_type, e.org_id, e.created_by, o.acronym,
            DATEDIFF(e.event_date, CURDATE()) AS days_left, ${lead.sql} AS lead_days
     FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.status IN ('draft', 'pending') AND e.event_date >= CURDATE()
       AND DATEDIFF(e.event_date, CURDATE()) <= ${lead.sql} + ?`,
    [...lead.params, ...lead.params, FILING_WARN_DAYS]
  );
  return rows;
}

// Still "published" the day after it was held = the post-activity report is not filed yet
async function listReportsOverdue() {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.org_id, e.created_by, o.acronym, DATEDIFF(CURDATE(), e.event_date) AS days_since
     FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.status = 'published' AND e.event_date < CURDATE()`
  );
  return rows;
}

async function listSafetyDue() {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.org_id, o.acronym
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     LEFT JOIN event_safety_reports s ON s.event_id = e.id
     WHERE s.id IS NULL AND e.status IN (?) AND e.activity_type IN (?) AND e.event_date <= CURDATE()`,
    [REPORTABLE_STATUSES, REPORT_TYPES]
  );
  return rows;
}

// The blackout starts WEEK_BEFORE days before the exams; remind when that start is 0-7 days away
async function listBlackoutsSoon() {
  const [rows] = await pool.query(
    `SELECT id, label, start_date, end_date, DATE_SUB(start_date, INTERVAL ? DAY) AS blackout_start
     FROM exam_periods
     WHERE DATE_SUB(start_date, INTERVAL ? DAY) BETWEEN CURDATE() AND CURDATE() + INTERVAL 7 DAY`,
    [WEEK_BEFORE, WEEK_BEFORE]
  );
  return rows;
}

async function listPresidents(schoolYear, orgStatuses) {
  const [rows] = await pool.query(
    `SELECT m.user_id, m.org_id, o.acronym
     FROM org_members m JOIN organizations o ON o.id = m.org_id
     WHERE m.position = 'president' AND m.status = 'active' AND m.school_year = ? AND o.status IN (?)`,
    [schoolYear, orgStatuses]
  );
  return rows;
}

module.exports = { FILING_WARN_DAYS, listFilingDue, listReportsOverdue, listSafetyDue, listBlackoutsSoon, listPresidents };
