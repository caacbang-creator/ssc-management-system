// Keeps login sessions in MySQL (W16, decision C39) instead of the server's memory, so a restart or
// a new deployment does not log everyone out. express-session calls these four functions;
// all SQL uses the shared pool and ? placeholders like the models.
const session = require('express-session');
const pool = require('./db');

class MySqlSessionStore extends session.Store {
  // Called on every request that has a session cookie. An expired session counts as missing.
  get(sid, callback) {
    pool.query('SELECT data FROM sessions WHERE session_id = ? AND expires > UNIX_TIMESTAMP()', [sid])
      .then(([rows]) => callback(null, rows[0] ? JSON.parse(rows[0].data) : null))
      .catch(callback);
  }

  // Called when the session changed (login, flash message, CSRF token)
  set(sid, data, callback) {
    pool.query(
      `INSERT INTO sessions (session_id, expires, data) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE expires = VALUES(expires), data = VALUES(data)`,
      [sid, expiresAt(data), JSON.stringify(data)]
    ).then(() => callback && callback(null)).catch((err) => callback && callback(err));
  }

  // Called on logout and on session regeneration (login)
  destroy(sid, callback) {
    pool.query('DELETE FROM sessions WHERE session_id = ?', [sid])
      .then(() => callback && callback(null)).catch((err) => callback && callback(err));
  }

  // Called when the session is used but did not change: only the expiry moves forward
  touch(sid, data, callback) {
    pool.query('UPDATE sessions SET expires = ? WHERE session_id = ?', [expiresAt(data), sid])
      .then(() => callback && callback(null)).catch((err) => callback && callback(err));
  }
}

// Logs a user out everywhere else: after a password change (keep = the session that changed it)
// or when the account is locked (keep = null). The user id is read from the session's JSON.
async function destroyUserSessions(userId, keepSid = null) {
  await pool.query(
    "DELETE FROM sessions WHERE JSON_EXTRACT(data, '$.userId') = ? AND session_id <> ?",
    [userId, keepSid || '']
  );
}

// When the session cookie expires, as a Unix time in seconds (2 hours if the cookie has no date)
function expiresAt(data) {
  const expires = data && data.cookie && data.cookie.expires ? new Date(data.cookie.expires) : new Date(Date.now() + 2 * 60 * 60 * 1000);
  return Math.floor(expires.getTime() / 1000);
}

// Deletes expired sessions once an hour so the table does not grow forever.
// unref(): this timer alone never keeps the program (or a test run) alive.
function startCleanup() {
  const timer = setInterval(() => {
    pool.query('DELETE FROM sessions WHERE expires <= UNIX_TIMESTAMP()').catch((err) => {
      console.error(`[sessions] cleanup failed: ${err.message}`);
    });
  }, 60 * 60 * 1000);
  timer.unref();
}

module.exports = { MySqlSessionStore, startCleanup, destroyUserSessions };
