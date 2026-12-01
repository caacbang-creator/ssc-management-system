// All SQL for org_violations (C67): warnings, violations and sanctions SASO records against an
// organization. Never public. SASO staff see every one; an organization's President sees only their
// own (every query for them has "AND v.org_id = ?"). Records are never deleted, only lifted.
const pool = require('../db');

const KINDS = ['warning', 'violation', 'sanction'];
const STATUSES = ['open', 'lifted'];

const COLUMNS = `v.id, v.org_id, v.kind, v.title, v.details, v.status, v.lift_remarks, v.created_at, v.lifted_at,
  DATE_FORMAT(v.incident_date, '%Y-%m-%d') AS incident_date,
  DATE_FORMAT(v.sanction_until, '%Y-%m-%d') AS sanction_until,
  o.name AS org_name, o.acronym AS org_acronym,
  CONCAT(r.first_name, ' ', r.last_name) AS recorder_name,
  CONCAT(l.first_name, ' ', l.last_name) AS lifter_name`;
const FROM = `FROM org_violations v
  JOIN organizations o ON o.id = v.org_id
  JOIN users r ON r.id = v.recorded_by
  LEFT JOIN users l ON l.id = v.lifted_by`;

// SASO list. Filters are allow-listed by the route (a real org id, a known kind and status).
async function listForSaso({ orgId = null, kind = '', status = '' } = {}) {
  const where = [];
  const params = [];
  if (orgId) { where.push('v.org_id = ?'); params.push(orgId); }
  if (kind) { where.push('v.kind = ?'); params.push(kind); }
  if (status) { where.push('v.status = ?'); params.push(status); }
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY v.status = 'open' DESC, v.incident_date DESC, v.id DESC`,
    params
  );
  return rows;
}

async function findForSaso(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE v.id = ?`, [id]);
  return rows[0] || null;
}

// The organization's own President: only this organization's records
async function listForOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} WHERE v.org_id = ? ORDER BY v.status = 'open' DESC, v.incident_date DESC, v.id DESC`,
    [orgId]
  );
  return rows;
}

async function create(v, userId) {
  const [result] = await pool.query(
    `INSERT INTO org_violations (org_id, kind, title, details, incident_date, sanction_until, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [v.orgId, v.kind, v.title, v.details, v.incidentDate, v.sanctionUntil, userId]
  );
  return result.insertId;
}

// open -> lifted (SASO admin). The status is in the WHERE clause, so lifting twice changes nothing.
async function lift(id, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE org_violations SET status = 'lifted', lifted_by = ?, lifted_at = NOW(), lift_remarks = ?
     WHERE id = ? AND status = 'open'`,
    [userId, remarks, id]
  );
  return result.affectedRows;
}

// Open records per organization (the ranking in slice 6 will use these counts)
async function countOpenByOrg() {
  const [rows] = await pool.query(
    "SELECT org_id, kind, COUNT(*) AS n FROM org_violations WHERE status = 'open' GROUP BY org_id, kind"
  );
  return rows;
}

module.exports = { KINDS, STATUSES, listForSaso, findForSaso, listForOrg, create, lift, countOpenByOrg };
