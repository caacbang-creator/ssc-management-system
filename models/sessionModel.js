// Session store kept in MySQL instead of server memory.
// With the default memory store, every redeploy or restart logs out all users.
// express-session calls get / set / destroy / touch; all SQL stays in this model.
const session = require('express-session');
const pool = require('../db');

class MySQLSessionStore extends session.Store {
  // Returns the saved session data, or nothing if it is missing or expired
  get(sid, callback) {
    pool.query(
      'SELECT data FROM sessions WHERE session_id = ? AND expires > ?',
      [sid, Date.now()]
    )
      .then(([rows]) => callback(null, rows.length ? JSON.parse(rows[0].data) : null))
      .catch(callback);
  }

  // Saves (or replaces) the session; also clears out old expired rows
  set(sid, sess, callback) {
    const expires = sess.cookie && sess.cookie.expires
      ? new Date(sess.cookie.expires).getTime()
      : Date.now() + 2 * 60 * 60 * 1000;
    pool.query(
      `INSERT INTO sessions (session_id, expires, data) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE expires = VALUES(expires), data = VALUES(data)`,
      [sid, expires, JSON.stringify(sess)]
    )
      .then(() => pool.query('DELETE FROM sessions WHERE expires < ?', [Date.now()]))
      .then(() => callback && callback(null))
      .catch((err) => callback && callback(err));
  }

  // Called on logout
  destroy(sid, callback) {
    pool.query('DELETE FROM sessions WHERE session_id = ?', [sid])
      .then(() => callback && callback(null))
      .catch((err) => callback && callback(err));
  }

  // Keeps an active user's session from expiring
  touch(sid, sess, callback) {
    this.set(sid, sess, callback);
  }
}

// Logs a user out everywhere else: after a password change (keepSid = the session that changed it)
// or when an account is locked (keepSid = null). The user id is read from the session's JSON.
// (Added when merging feat/saso-org-management, decision C39.)
async function destroyUserSessions(userId, keepSid = null) {
  const [result] = await pool.query(
    "DELETE FROM sessions WHERE JSON_EXTRACT(data, '$.userId') = ? AND session_id <> ?",
    [userId, keepSid || '']
  );
  return result.affectedRows;   // C101: how many devices were signed out
}

// C101: how many signed-in sessions (browsers or devices) each account has right now: { userId: count }.
// Only the count is read from the session data, never anything else in it.
async function countByUser() {
  const [rows] = await pool.query(
    `SELECT CAST(JSON_EXTRACT(data, '$.userId') AS UNSIGNED) AS user_id, COUNT(*) AS n
     FROM sessions WHERE expires > ? AND JSON_EXTRACT(data, '$.userId') IS NOT NULL
     GROUP BY user_id`,
    [Date.now()]
  );
  return Object.fromEntries(rows.map((r) => [r.user_id, Number(r.n)]));
}

// C101: signed-in sessions and all open sessions (visitors too), for the System health page
async function activeCounts() {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS open_sessions, SUM(JSON_EXTRACT(data, '$.userId') IS NOT NULL) AS signed_in
     FROM sessions WHERE expires > ?`,
    [Date.now()]
  );
  return { open: Number(row.open_sessions), signedIn: Number(row.signed_in || 0) };
}

module.exports = MySQLSessionStore;
module.exports.destroyUserSessions = destroyUserSessions;
module.exports.countByUser = countByUser;
module.exports.activeCounts = activeCounts;
