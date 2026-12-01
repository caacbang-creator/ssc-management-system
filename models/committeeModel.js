// All SQL for the committees table. Every query has org_id in its WHERE (C28),
// so a committee of another organization is never found or changed.
const pool = require('../db');

// Includes how many officers are in each committee
async function listAll(orgId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, c.description, COUNT(o.id) AS officer_count
     FROM committees c
     LEFT JOIN officers o ON o.committee_id = c.id
     WHERE c.org_id = ?
     GROUP BY c.id, c.name, c.description
     ORDER BY c.name ASC`,
    [orgId]
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    'SELECT id, name, description FROM committees WHERE id = ? AND org_id = ?',
    [id, orgId]
  );
  return rows[0] || null;
}

// Used to give a clear "name already used" message; excludeId skips the record being edited.
// Names are unique per organization: two organizations may both have a "Finance" committee.
async function nameExists(orgId, name, excludeId) {
  const [rows] = await pool.query(
    'SELECT id FROM committees WHERE org_id = ? AND name = ? AND id <> ?',
    [orgId, name, excludeId || 0]
  );
  return rows.length > 0;
}

async function create(orgId, committee) {
  const [result] = await pool.query(
    'INSERT INTO committees (org_id, name, description) VALUES (?, ?, ?)',
    [orgId, committee.name, committee.description]
  );
  return result.insertId;
}

async function update(orgId, id, committee) {
  const [result] = await pool.query(
    'UPDATE committees SET name = ?, description = ? WHERE id = ? AND org_id = ?',
    [committee.name, committee.description, id, orgId]
  );
  return result.affectedRows;
}

// Officers in this committee are kept; their committee becomes empty (ON DELETE SET NULL)
async function remove(orgId, id) {
  const [result] = await pool.query('DELETE FROM committees WHERE id = ? AND org_id = ?', [id, orgId]);
  return result.affectedRows;
}

module.exports = { listAll, findById, nameExists, create, update, remove };
