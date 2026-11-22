// All SQL for notifications (FR-NOT-01/02). Every read and change has user_id = ? in the SQL,
// so a user only ever sees or marks their own notifications.
const pool = require('../db');

async function create(userId, message, link) {
  await pool.query(
    'INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)',
    [userId, String(message).slice(0, 255), link ? String(link).slice(0, 255) : null]
  );
}

// The 50 newest; older ones stay in the database but are not listed
async function listForUser(userId) {
  const [rows] = await pool.query(
    `SELECT id, message, link, is_read, created_at
     FROM notifications WHERE user_id = ?
     ORDER BY created_at DESC, id DESC LIMIT 50`,
    [userId]
  );
  return rows;
}

// Shown as the number beside "Notifications" in the header, on every page
async function countUnread(userId) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId]
  );
  return Number(rows[0].n);
}

async function markAllRead(userId) {
  const [result] = await pool.query(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [userId]
  );
  return result.affectedRows;
}

module.exports = { create, listForUser, countUnread, markAllRead };
