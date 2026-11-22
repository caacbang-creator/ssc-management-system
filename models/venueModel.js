// All SQL for venues: the campus places events can book (FR-ACT-02). The list is seeded;
// a retired venue (is_active = 0) stays for old events but cannot be chosen again.
const pool = require('../db');

async function listActive() {
  const [rows] = await pool.query('SELECT id, name FROM venues WHERE is_active = 1 ORDER BY name');
  return rows;
}

async function findActive(id) {
  const [rows] = await pool.query('SELECT id, name FROM venues WHERE id = ? AND is_active = 1', [id]);
  return rows[0] || null;
}

module.exports = { listActive, findActive };
