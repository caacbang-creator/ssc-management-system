// All SQL for upload_flags and upload_reports (C112, C113): uploads that people reported.
//   reported  someone reported it; still shown (one person alone cannot hide another person's photo)
//   held      REPORTS_TO_HOLD different people reported it: not sent to anyone until the superadmin decides
//   released  the superadmin looked and it is fine: shown again; new reports are not taken
//   removed   the superadmin deleted the file: stays hidden for good
// A file is known by its key: '/uploads/<folder>/<name>' for public files, 'private/<folder>/<name>' for
// officer documents (never a full disk path).
const pool = require('../db');

const REPORTS_TO_HOLD = 3;
const HIDDEN = ['held', 'removed'];

// ---------- Which files are hidden (asked on every file request, so kept in memory) ----------
// Reloaded after every change here and at least every 30 seconds (another server process may have changed it).
let hidden = null;
let loadedAt = 0;
async function loadHidden() {
  const [rows] = await pool.query('SELECT file_key FROM upload_flags WHERE status IN (?)', [HIDDEN]);
  hidden = new Set(rows.map((r) => r.file_key));
  loadedAt = Date.now();
}
async function isHidden(fileKey) {
  if (!hidden || Date.now() - loadedAt > 30000) await loadHidden();
  return hidden.has(fileKey);
}

// A logged-in user reports a file. One report per person per file (the PRIMARY KEY of upload_reports).
// Returns { id, counted, held, alreadyReviewed }: counted = a new report; held = this report hid it.
async function report(fileKey, userId, reason) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT IGNORE INTO upload_flags (file_key, reason, status) VALUES (?, ?, 'reported')`,
      [fileKey, `Reported: ${reason}`]
    );
    const [[flag]] = await conn.query('SELECT id, status, report_count FROM upload_flags WHERE file_key = ? FOR UPDATE', [fileKey]);
    // Already looked at by the superadmin (released or removed): nothing more to do
    if (flag.status === 'released' || flag.status === 'removed') {
      await conn.commit();
      return { id: flag.id, counted: false, held: false, alreadyReviewed: true };
    }
    const [added] = await conn.query('INSERT IGNORE INTO upload_reports (flag_id, user_id, reason) VALUES (?, ?, ?)', [flag.id, userId, reason]);
    let held = false;
    if (added.affectedRows === 1) {
      const count = flag.report_count + 1;
      held = flag.status === 'reported' && count >= REPORTS_TO_HOLD;
      await conn.query('UPDATE upload_flags SET report_count = ?, status = ? WHERE id = ?',
        [count, held ? 'held' : flag.status, flag.id]);
    }
    await conn.commit();
    if (held) await loadHidden();
    return { id: flag.id, counted: added.affectedRows === 1, held, alreadyReviewed: false };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// C120: the automatic check found a photo that may be 18+: hold it at once (no reports needed).
// A file the superadmin already released or removed keeps that decision. Returns the flag id, or null.
async function autoHold(fileKey, uploaderId, reason) {
  await pool.query(
    `INSERT IGNORE INTO upload_flags (file_key, uploaded_by, reason, status) VALUES (?, ?, ?, 'held')`,
    [fileKey, uploaderId, reason]
  );
  // Already reported by someone: the automatic check holds it too
  await pool.query(
    `UPDATE upload_flags SET status = 'held', reason = ?, uploaded_by = COALESCE(uploaded_by, ?)
     WHERE file_key = ? AND status = 'reported'`,
    [reason, uploaderId, fileKey]
  );
  const [rows] = await pool.query('SELECT id, status FROM upload_flags WHERE file_key = ?', [fileKey]);
  await loadHidden();
  return rows[0] && rows[0].status === 'held' ? rows[0].id : null;
}

const LIST_COLUMNS =`f.id, f.file_key, f.reason, f.report_count, f.status, f.created_at, f.reviewed_at,
  f.uploaded_by, CONCAT(u.first_name, ' ', u.last_name) AS uploader_name, u.email AS uploader_email,
  CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name`;
const LIST_JOINS = `FROM upload_flags f
  LEFT JOIN users u ON u.id = f.uploaded_by
  LEFT JOIN users r ON r.id = f.reviewed_by`;

// Waiting for the superadmin: held first, then reported
async function listOpen() {
  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS} ${LIST_JOINS}
     WHERE f.status IN ('held', 'reported')
     ORDER BY f.status = 'held' DESC, f.created_at DESC`
  );
  return rows;
}

async function listReviewed(limit = 20) {
  const [rows] = await pool.query(
    `SELECT ${LIST_COLUMNS} ${LIST_JOINS}
     WHERE f.status IN ('released', 'removed')
     ORDER BY f.reviewed_at DESC LIMIT ?`,
    [limit]
  );
  return rows;
}

async function findById(id) {
  const [rows] = await pool.query(`SELECT ${LIST_COLUMNS} ${LIST_JOINS} WHERE f.id = ?`, [id]);
  return rows[0] || null;
}

async function countOpen() {
  const [rows] = await pool.query("SELECT COUNT(*) AS n FROM upload_flags WHERE status IN ('held', 'reported')");
  return Number(rows[0].n);
}

// The superadmin's decision. Only an open flag can be decided (0 = not found or already decided).
async function release(id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE upload_flags SET status = 'released', reviewed_by = ?, reviewed_at = NOW()
     WHERE id = ? AND status IN ('held', 'reported')`,
    [reviewerId, id]
  );
  await loadHidden();
  return result.affectedRows;
}

async function markRemoved(id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE upload_flags SET status = 'removed', reviewed_by = ?, reviewed_at = NOW()
     WHERE id = ? AND status IN ('held', 'reported')`,
    [reviewerId, id]
  );
  await loadHidden();
  return result.affectedRows;
}

module.exports = {
  REPORTS_TO_HOLD, isHidden, loadHidden, report, autoHold, listOpen, listReviewed, findById, countOpen,
  release, markRemoved
};
