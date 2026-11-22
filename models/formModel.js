// All SQL for saso_forms (FR-FRM-01): blank forms SASO publishes for organizations.
const pool = require('../db');

// The public list: active forms only, newest first
async function listActive() {
  const [rows] = await pool.query(
    'SELECT id, title, description, file_path, created_at FROM saso_forms WHERE is_active = 1 ORDER BY created_at DESC, id DESC'
  );
  return rows;
}

// The SASO head's list: retired ones too
async function listAll() {
  const [rows] = await pool.query(
    'SELECT id, title, description, file_path, is_active, created_at FROM saso_forms ORDER BY is_active DESC, created_at DESC'
  );
  return rows;
}

async function create(form, filePath, userId) {
  const [result] = await pool.query(
    'INSERT INTO saso_forms (title, description, file_path, uploaded_by) VALUES (?, ?, ?, ?)',
    [form.title, form.description, filePath, userId]
  );
  return result.insertId;
}

// Retire (0) or bring back (1); the file stays, so an old link keeps working
async function setActive(id, active) {
  const [result] = await pool.query('UPDATE saso_forms SET is_active = ? WHERE id = ?', [active ? 1 : 0, id]);
  return result.affectedRows;
}

module.exports = { listActive, listAll, create, setActive };
