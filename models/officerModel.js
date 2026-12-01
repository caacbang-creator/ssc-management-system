// All SQL for the officers table: each organization's public directory, separate from
// login accounts. Every query has org_id in its WHERE (C28).
const pool = require('../db');

async function listAll(orgId) {
  const [rows] = await pool.query(
    `SELECT o.id, o.full_name, o.position, o.term, o.photo_path, o.sort_order, c.name AS committee_name
     FROM officers o
     LEFT JOIN committees c ON c.id = o.committee_id
     WHERE o.org_id = ?
     ORDER BY o.sort_order ASC, o.full_name ASC`,
    [orgId]
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    'SELECT id, full_name, position, committee_id, term, sort_order FROM officers WHERE id = ? AND org_id = ?',
    [id, orgId]
  );
  return rows[0] || null;
}

async function create(orgId, officer) {
  const [result] = await pool.query(
    `INSERT INTO officers (org_id, full_name, position, committee_id, term, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [orgId, officer.fullName, officer.position, officer.committeeId, officer.term, officer.sortOrder]
  );
  return result.insertId;
}

async function update(orgId, id, officer) {
  const [result] = await pool.query(
    `UPDATE officers
     SET full_name = ?, position = ?, committee_id = ?, term = ?, sort_order = ?
     WHERE id = ? AND org_id = ?`,
    [officer.fullName, officer.position, officer.committeeId, officer.term, officer.sortOrder, id, orgId]
  );
  return result.affectedRows;
}

async function remove(orgId, id) {
  const [result] = await pool.query('DELETE FROM officers WHERE id = ? AND org_id = ?', [id, orgId]);
  return result.affectedRows;
}

module.exports = { listAll, findById, create, update, remove };
