// All SQL for president_nominations (C51): handing the presidency over.
// Every change has status = 'pending' in its WHERE, so deciding or withdrawing twice changes nothing.
const pool = require('../db');
const { setPresident } = require('./orgMemberModel');

// The organization's waiting nomination (at most one), with the nominee's name
async function findPendingForOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT n.id, n.org_id, n.school_year, n.nominee_id, n.nominated_by, n.reason, n.created_at,
            u.first_name, u.last_name, u.student_no
     FROM president_nominations n
     JOIN users u ON u.id = n.nominee_id
     WHERE n.org_id = ? AND n.status = 'pending'`,
    [orgId]
  );
  return rows[0] || null;
}

// The most recent decided nomination, so the President sees why one was rejected
async function findLastDecided(orgId) {
  const [rows] = await pool.query(
    `SELECT n.status, n.remarks, n.decided_at, u.first_name, u.last_name
     FROM president_nominations n
     JOIN users u ON u.id = n.nominee_id
     WHERE n.org_id = ? AND n.status IN ('approved', 'rejected')
     ORDER BY n.decided_at DESC, n.id DESC LIMIT 1`,
    [orgId]
  );
  return rows[0] || null;
}

// Creates a nomination only if the organization has none waiting. Returns the new id, or null.
async function create(orgId, schoolYear, nomineeId, nominatedBy, reason) {
  const [result] = await pool.query(
    `INSERT INTO president_nominations (org_id, school_year, nominee_id, nominated_by, reason)
     SELECT ?, ?, ?, ?, ? FROM DUAL
     WHERE NOT EXISTS (SELECT 1 FROM president_nominations WHERE org_id = ? AND status = 'pending')`,
    [orgId, schoolYear, nomineeId, nominatedBy, reason, orgId]
  );
  return result.affectedRows === 1 ? result.insertId : null;
}

// The President withdraws their organization's waiting nomination
async function withdraw(orgId) {
  const [result] = await pool.query(
    "UPDATE president_nominations SET status = 'withdrawn' WHERE org_id = ? AND status = 'pending'",
    [orgId]
  );
  return result.affectedRows;
}

// SASO head: every waiting nomination
async function listPending() {
  const [rows] = await pool.query(
    `SELECT n.id, n.org_id, n.created_at, o.acronym AS org_acronym, u.first_name, u.last_name
     FROM president_nominations n
     JOIN organizations o ON o.id = n.org_id
     JOIN users u ON u.id = n.nominee_id
     WHERE n.status = 'pending'
     ORDER BY n.created_at`
  );
  return rows;
}

// SASO head approves: in ONE transaction the nomination is marked approved and the nominee becomes
// President (the outgoing President becomes a member). Returns the nomination, or null if it was not
// pending (decided twice, withdrawn, or of another organization).
async function approve(orgId, id, deciderId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT id, nominee_id, nominated_by, school_year FROM president_nominations WHERE id = ? AND org_id = ? AND status = 'pending' FOR UPDATE",
      [id, orgId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return null;
    }
    await conn.query(
      "UPDATE president_nominations SET status = 'approved', decided_by = ?, decided_at = NOW() WHERE id = ?",
      [deciderId, id]
    );
    await setPresident(conn, orgId, rows[0].nominee_id, rows[0].school_year, deciderId);
    await conn.commit();
    return rows[0];
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// SASO head rejects with remarks. Returns affectedRows (0 = not pending, or not this organization's).
async function reject(orgId, id, deciderId, remarks) {
  const [result] = await pool.query(
    `UPDATE president_nominations SET status = 'rejected', remarks = ?, decided_by = ?, decided_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [remarks, deciderId, id, orgId]
  );
  return result.affectedRows;
}

// Who nominated whom (for the notifications after a rejection)
async function findById(orgId, id) {
  const [rows] = await pool.query(
    'SELECT id, nominee_id, nominated_by FROM president_nominations WHERE id = ? AND org_id = ?', [id, orgId]
  );
  return rows[0] || null;
}

module.exports = { findPendingForOrg, findLastDecided, create, withdraw, listPending, approve, reject, findById };
