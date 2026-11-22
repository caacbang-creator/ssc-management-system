// All SQL for venues: the campus places events can book (FR-ACT-02). The SASO head manages the list;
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

// The SASO head's list, retired ones too, with how many events use each
async function listAll() {
  const [rows] = await pool.query(
    `SELECT v.id, v.name, v.is_active, (SELECT COUNT(*) FROM events e WHERE e.venue_id = v.id) AS events
     FROM venues v ORDER BY v.is_active DESC, v.name`
  );
  return rows;
}

// UNIQUE (name) refuses a second venue with the same name: the route catches ER_DUP_ENTRY
async function create(name) {
  const [result] = await pool.query('INSERT INTO venues (name) VALUES (?)', [name]);
  return result.insertId;
}

// Retire (0) or bring back (1). Never deleted: old events keep pointing to it.
async function setActive(id, active) {
  const [result] = await pool.query('UPDATE venues SET is_active = ? WHERE id = ?', [active ? 1 : 0, id]);
  return result.affectedRows;
}

module.exports = { listActive, findActive, listAll, create, setActive };
