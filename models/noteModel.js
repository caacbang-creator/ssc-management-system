// All SQL for org_notes (FR-NTE-01): SASO's internal notes about an organization.
// Used only by /saso routes (SASO roles at the mount); nobody else can reach these queries.
const pool = require('../db');

async function listForOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT n.id, n.body, n.created_at, CONCAT(u.first_name, ' ', u.last_name) AS author_name
     FROM org_notes n JOIN users u ON u.id = n.created_by
     WHERE n.org_id = ? ORDER BY n.created_at DESC, n.id DESC`,
    [orgId]
  );
  return rows;
}

async function create(orgId, body, userId) {
  const [result] = await pool.query('INSERT INTO org_notes (org_id, body, created_by) VALUES (?, ?, ?)', [orgId, body, userId]);
  return result.insertId;
}

module.exports = { listForOrg, create };
