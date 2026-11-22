// All SQL for closed_school_years and the archive pages (FR-ARC-01).
// A closed year's financial reports and accreditations are read-only: their change queries add
// NOT_CLOSED (see financialReportModel, accreditationModel, sasoReviewModel).
const pool = require('../db');

// Appended to the WHERE of a change query on a table with a school_year column (alias given)
const notClosed = (alias) => `${alias}.school_year NOT IN (SELECT school_year FROM closed_school_years)`;

async function listClosed() {
  const [rows] = await pool.query(
    `SELECT c.school_year, c.closed_at, CONCAT(u.first_name, ' ', u.last_name) AS closed_by_name
     FROM closed_school_years c JOIN users u ON u.id = c.closed_by ORDER BY c.school_year DESC`
  );
  return rows;
}

async function isClosed(schoolYear) {
  const [rows] = await pool.query('SELECT school_year FROM closed_school_years WHERE school_year = ?', [schoolYear]);
  return rows.length > 0;
}

// The route only allows a year that has already ended; INSERT IGNORE makes a second close harmless
async function close(schoolYear, userId) {
  const [result] = await pool.query('INSERT IGNORE INTO closed_school_years (school_year, closed_by) VALUES (?, ?)', [schoolYear, userId]);
  return result.affectedRows;
}

// Everything kept for one closed year (SASO view)
async function findYear(schoolYear) {
  const [accreditations] = await pool.query(
    `SELECT a.id, a.status, o.name AS org_name, o.acronym
     FROM accreditations a JOIN organizations o ON o.id = a.org_id
     WHERE a.school_year = ? ORDER BY o.name`,
    [schoolYear]
  );
  const [reports] = await pool.query(
    `SELECT f.id, f.title, f.status, f.period_end, o.acronym
     FROM financial_reports f JOIN organizations o ON o.id = f.org_id
     WHERE f.school_year = ? ORDER BY o.acronym, f.period_end`,
    [schoolYear]
  );
  const start = `${schoolYear.slice(0, 4)}-06-01`;
  const end = `${schoolYear.slice(5)}-05-31`;
  const [[events]] = await pool.query(
    `SELECT COUNT(*) AS total, SUM(status = 'completed') AS completed
     FROM events WHERE event_date BETWEEN ? AND ? AND status IN ('published', 'completed', 'cancelled')`,
    [start, end]
  );
  const [[members]] = await pool.query(
    "SELECT COUNT(*) AS n FROM org_members WHERE school_year = ? AND status = 'active'",
    [schoolYear]
  );
  return { accreditations, reports, events: { total: Number(events.total), completed: Number(events.completed) || 0 }, members: Number(members.n) };
}

// The school years that have any record, for the "close a year" choice
async function listYearsWithRecords() {
  const [rows] = await pool.query(
    `SELECT school_year FROM org_members UNION SELECT school_year FROM accreditations
     UNION SELECT school_year FROM financial_reports ORDER BY school_year DESC`
  );
  return rows.map((r) => r.school_year);
}

module.exports = { notClosed, listClosed, isClosed, close, findYear, listYearsWithRecords };
