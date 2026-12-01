// All SQL for password_resets (FR-ACC-02). The code in the e-mail is never stored: only its
// SHA-256 hash, which the route computes from the code in the link.
const pool = require('../db');

const VALID_MINUTES = 30;

// A new code for one user. Older unused codes of that user stop working, so only the newest e-mail counts.
async function create(userId, tokenHash) {
  await pool.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId]);
  await pool.query(
    'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)',
    [userId, tokenHash, VALID_MINUTES]
  );
}

// The code is valid: not used, not expired, and its account is not locked
async function findValid(tokenHash) {
  const [rows] = await pool.query(
    `SELECT r.id, r.user_id
     FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW() AND u.is_active = 1`,
    [tokenHash]
  );
  return rows[0] || null;
}

// Sets the new password and uses up the code in ONE transaction. The code's state is checked again
// inside it (FOR UPDATE), so two tabs sending the same link cannot both succeed.
async function resetPassword(tokenHash, passwordHash) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT id, user_id FROM password_resets
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [tokenHash]
    );
    if (!rows[0]) {
      await conn.rollback();
      return null;
    }
    await conn.query('UPDATE users SET password_hash = ? WHERE id = ? AND is_active = 1', [passwordHash, rows[0].user_id]);
    await conn.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [rows[0].user_id]);
    await conn.commit();
    return rows[0].user_id;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { VALID_MINUTES, create, findValid, resetPassword };
