// All SQL for the org_about table: each organization's About page (at most one row each).
const pool = require('../db');

async function get(orgId) {
  const [rows] = await pool.query(
    'SELECT overview, mission, vision, goals, history, updated_at FROM org_about WHERE org_id = ?',
    [orgId]
  );
  return rows[0] || null;
}

// Creates the organization's row the first time, changes it after that.
// VALUES(column) means "the value this INSERT tried to put in"; it works on MySQL and MariaDB.
async function save(orgId, about, userId) {
  await pool.query(
    `INSERT INTO org_about (org_id, overview, mission, vision, goals, history, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE overview = VALUES(overview), mission = VALUES(mission),
       vision = VALUES(vision), goals = VALUES(goals), history = VALUES(history), updated_by = VALUES(updated_by)`,
    [orgId, about.overview, about.mission, about.vision, about.goals, about.history || null, userId]
  );
}

module.exports = { get, save };
