// SASO's semester report (FR-RPT-01/02): counts only, never personal data. Read-only.
// from / to are 'YYYY-MM-DD' (already checked by the route); "in the period" means between them.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');
const { REPORT_DUE_DAYS } = require('./eventModel');

async function summary(from, to) {
  const end = `${to} 23:59:59`;
  const [[orgs]] = await pool.query(
    `SELECT
       SUM(status = 'pending') AS pending, SUM(status = 'active') AS active,
       SUM(status = 'probation') AS probation, SUM(status = 'inactive') AS inactive
     FROM organizations`
  );
  const [[events]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM events WHERE created_at BETWEEN ? AND ?) AS proposed,
       (SELECT COUNT(*) FROM events WHERE published_at BETWEEN ? AND ?) AS approved,
       (SELECT COUNT(*) FROM audit_log WHERE action = 'saso.event.return' AND created_at BETWEEN ? AND ?) AS returned,
       (SELECT COUNT(*) FROM events WHERE status = 'completed' AND report_submitted_at BETWEEN ? AND ?) AS completed,
       (SELECT COUNT(*) FROM events WHERE status = 'cancelled' AND updated_at BETWEEN ? AND ?) AS cancelled,
       (SELECT COUNT(*) FROM events WHERE status = 'published' AND event_date < CURDATE() - INTERVAL ? DAY) AS reports_overdue`,
    [from, end, from, end, from, end, from, end, from, end, REPORT_DUE_DAYS]
  );
  const [[reports]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM financial_reports WHERE published_at BETWEEN ? AND ?) AS acknowledged,
       (SELECT COUNT(*) FROM audit_log WHERE action = 'saso.financial_report.return' AND created_at BETWEEN ? AND ?) AS returned,
       (SELECT COUNT(*) FROM financial_reports WHERE status = 'saso_review') AS waiting`,
    [from, end, from, end]
  );
  // One line per public organization: what it did in the period
  const [perOrg] = await pool.query(
    `SELECT o.acronym, o.name,
            (SELECT COUNT(*) FROM events e WHERE e.org_id = o.id AND e.published_at BETWEEN ? AND ?) AS events_approved,
            (SELECT COUNT(*) FROM events e WHERE e.org_id = o.id AND e.status = 'completed'
               AND e.report_submitted_at BETWEEN ? AND ?) AS events_completed,
            (SELECT COUNT(*) FROM financial_reports f WHERE f.org_id = o.id AND f.published_at BETWEEN ? AND ?) AS reports_acknowledged
     FROM organizations o WHERE o.status IN (?) ORDER BY o.name`,
    [from, end, from, end, from, end, PUBLIC_STATUSES]
  );
  const num = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v) || 0]));
  return { orgs: num(orgs), events: num(events), reports: num(reports), perOrg };
}

// SASO dashboard chart (C53): approved events per month between two dates ('YYYY-MM-DD').
// Published, completed and cancelled events count (they all passed SASO); drafts and reviews do not.
async function eventsPerMonth(from, to) {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(e.event_date, '%Y-%m') AS month, COUNT(*) AS total
     FROM events e
     JOIN organizations o ON o.id = e.org_id
     WHERE e.status IN ('published', 'completed', 'cancelled') AND e.event_date BETWEEN ? AND ?
       AND o.status IN (?)
     GROUP BY month`,
    [from, to, PUBLIC_STATUSES]
  );
  return rows;
}

module.exports = { summary, eventsPerMonth };
