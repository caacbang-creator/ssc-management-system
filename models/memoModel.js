// All SQL for memos and memo_recipients (FR-MEM-01/02).
// Organization functions take orgId first and have org_id = ? in the SQL: a President only sees,
// and acknowledges, memos addressed to their own organization.
const pool = require('../db');

// A memo and its recipients in ONE transaction. orgIds are already allow-listed by the route.
async function create(memo, userId, orgIds) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'INSERT INTO memos (title, body, attachment_file, attachment_type, attachment_label, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [memo.title, memo.body, memo.file ? memo.file.name : null, memo.file ? memo.file.type : null, memo.file ? memo.file.label : null, userId]
    );
    for (const orgId of orgIds) {
      await conn.query('INSERT INTO memo_recipients (memo_id, org_id) VALUES (?, ?)', [result.insertId, orgId]);
    }
    await conn.commit();
    return result.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ---------- SASO ----------
async function listForSaso() {
  const [rows] = await pool.query(
    `SELECT m.id, m.title, m.created_at, CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            COUNT(r.id) AS recipients, COUNT(r.acknowledged_at) AS acknowledged
     FROM memos m
     JOIN users u ON u.id = m.created_by
     LEFT JOIN memo_recipients r ON r.memo_id = m.id
     GROUP BY m.id, m.title, m.created_at, u.first_name, u.last_name
     ORDER BY m.created_at DESC, m.id DESC`
  );
  return rows;
}

async function findForSaso(id) {
  const [rows] = await pool.query(
    `SELECT m.id, m.title, m.body, m.attachment_file, m.attachment_type, m.attachment_label, m.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name
     FROM memos m JOIN users u ON u.id = m.created_by WHERE m.id = ?`,
    [id]
  );
  if (!rows[0]) return null;
  const [recipients] = await pool.query(
    `SELECT o.id AS org_id, o.name AS org_name, o.acronym, r.acknowledged_at,
            CONCAT(a.first_name, ' ', a.last_name) AS acknowledged_by_name
     FROM memo_recipients r
     JOIN organizations o ON o.id = r.org_id
     LEFT JOIN users a ON a.id = r.acknowledged_by
     WHERE r.memo_id = ?
     ORDER BY r.acknowledged_at IS NOT NULL, o.name`,
    [id]
  );
  return { ...rows[0], recipients };
}

// ---------- One organization ----------
async function listForOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT m.id, m.title, m.created_at, r.acknowledged_at
     FROM memo_recipients r JOIN memos m ON m.id = r.memo_id
     WHERE r.org_id = ?
     ORDER BY r.acknowledged_at IS NOT NULL, m.created_at DESC`,
    [orgId]
  );
  return rows;
}

async function findForOrg(orgId, id) {
  const [rows] = await pool.query(
    `SELECT m.id, m.title, m.body, m.attachment_file, m.attachment_type, m.attachment_label, m.created_at, r.acknowledged_at,
            CONCAT(a.first_name, ' ', a.last_name) AS acknowledged_by_name
     FROM memo_recipients r
     JOIN memos m ON m.id = r.memo_id
     LEFT JOIN users a ON a.id = r.acknowledged_by
     WHERE r.memo_id = ? AND r.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

// Once only: the WHERE needs acknowledged_at IS NULL, so a second click changes nothing
async function acknowledge(orgId, id, userId) {
  const [result] = await pool.query(
    `UPDATE memo_recipients SET acknowledged_by = ?, acknowledged_at = NOW()
     WHERE memo_id = ? AND org_id = ? AND acknowledged_at IS NULL`,
    [userId, id, orgId]
  );
  return result.affectedRows;
}

// The number on the President's sidebar and dashboard
async function countUnacknowledged(orgId) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS n FROM memo_recipients WHERE org_id = ? AND acknowledged_at IS NULL',
    [orgId]
  );
  return Number(rows[0].n);
}

module.exports = { create, listForSaso, findForSaso, listForOrg, findForOrg, acknowledge, countUnacknowledged };
