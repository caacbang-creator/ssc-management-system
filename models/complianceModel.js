// Compliance (FR-CMP-01/02, FR-ACT-04): what each organization still owes SASO. Read-only.
// The rules are defaults to be confirmed with SASO (C41):
//   - a post-activity report is overdue REPORT_DUE_DAYS after a published event that was never completed
//   - this school year's accreditation must be approved
//   - at least one financial report must have been sent to SASO this school year
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');
const { REPORT_DUE_DAYS } = require('./eventModel');

const ROW = `
  o.id, o.name, o.acronym, o.status,
  (SELECT COUNT(*) FROM events e
   WHERE e.org_id = o.id AND e.status = 'published'
     AND e.event_date < CURDATE() - INTERVAL ? DAY) AS overdue_reports,
  (SELECT a.status FROM accreditations a WHERE a.org_id = o.id AND a.school_year = ?) AS accreditation_status,
  (SELECT COUNT(*) FROM financial_reports f
   WHERE f.org_id = o.id AND f.school_year = ? AND f.status IN ('saso_review', 'published')) AS reports_sent`;

// Every organization the public can see (SASO view), the ones with problems first
async function listAll(schoolYear) {
  const [rows] = await pool.query(
    `SELECT ${ROW} FROM organizations o WHERE o.status IN (?) ORDER BY o.name`,
    [REPORT_DUE_DAYS, schoolYear, schoolYear, PUBLIC_STATUSES]
  );
  return rows.map(withProblems).sort((a, b) => b.problems - a.problems);
}

// One organization (its own President's view): any status, so a pending organization sees it too
async function findForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT ${ROW} FROM organizations o WHERE o.id = ?`,
    [REPORT_DUE_DAYS, schoolYear, schoolYear, orgId]
  );
  return rows[0] ? withProblems(rows[0]) : null;
}

// The overdue events themselves (FR-ACT-04). orgId null = every organization (SASO)
async function listOverdueEvents(orgId = null) {
  const params = [REPORT_DUE_DAYS];
  let where = '';
  if (orgId) {
    where = 'AND e.org_id = ?';
    params.push(orgId);
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.event_date, e.org_id, o.acronym AS org_acronym,
            DATEDIFF(CURDATE(), e.event_date) AS days_since
     FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.status = 'published' AND e.event_date < CURDATE() - INTERVAL ? DAY ${where}
     ORDER BY e.event_date`,
    params
  );
  return rows;
}

// How many of the three checks fail (0 = compliant)
function withProblems(row) {
  const overdue = Number(row.overdue_reports);
  const reports = Number(row.reports_sent);
  const problems = (overdue > 0 ? 1 : 0) + (row.accreditation_status !== 'approved' ? 1 : 0) + (reports === 0 ? 1 : 0);
  return { ...row, overdue_reports: overdue, reports_sent: reports, problems };
}

module.exports = { listAll, findForOrg, listOverdueEvents };
