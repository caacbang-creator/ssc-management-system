// C101: facts about the running system for the superadmin's System health page, and the site-wide notice.
// Nothing here reads an organization's records (C32): only counts, sizes and settings.
const pool = require('../db');

// Is the database answering, which version, and how big are this app's tables (data + indexes)
async function databaseInfo() {
  const [[row]] = await pool.query(
    `SELECT VERSION() AS version,
            (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()) AS tables,
            (SELECT COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE()) AS bytes`
  );
  return { version: row.version, tables: Number(row.tables), bytes: Number(row.bytes) };
}

// How many accounts of each role, and how many of them are locked
async function accountCounts() {
  const [rows] = await pool.query(
    `SELECT role, COUNT(*) AS total, SUM(is_active = 0) AS locked
     FROM users WHERE deleted_at IS NULL GROUP BY role
     ORDER BY FIELD(role, 'student', 'saso_moderator', 'saso_admin', 'superadmin')`
  );
  return rows.map((r) => ({ role: r.role, total: Number(r.total), locked: Number(r.locked) }));
}

// ---------- The site-wide notice (one row, id = 1) ----------
// Read on every page, so the current notice is kept in memory for 30 seconds; saving or clearing it
// empties the memory at once, so the superadmin sees the change straight away.
let cached = null;
let cachedAt = 0;
const CACHE_MS = 30 * 1000;

async function currentNotice() {
  if (Date.now() - cachedAt < CACHE_MS) return cached;
  const [rows] = await pool.query(
    'SELECT message, level, ends_at FROM site_notice WHERE id = 1 AND ends_at > NOW()'
  );
  cached = rows[0] || null;
  cachedAt = Date.now();
  return cached;
}

// The notice as saved (even if it has ended), for the form
async function savedNotice() {
  const [rows] = await pool.query('SELECT message, level, ends_at FROM site_notice WHERE id = 1');
  return rows[0] || null;
}

async function setNotice(message, level, endsAt, userId) {
  await pool.query(
    `INSERT INTO site_notice (id, message, level, ends_at, set_by) VALUES (1, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE message = VALUES(message), level = VALUES(level), ends_at = VALUES(ends_at), set_by = VALUES(set_by)`,
    [message, level, endsAt, userId]
  );
  cachedAt = 0;
}

async function clearNotice() {
  const [result] = await pool.query('DELETE FROM site_notice WHERE id = 1');
  cachedAt = 0;
  return result.affectedRows;
}

module.exports = { databaseInfo, accountCounts, currentNotice, savedNotice, setNotice, clearNotice };
