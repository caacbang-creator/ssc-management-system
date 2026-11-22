// All SQL for accreditations and accreditation_items (C30a).
//   organization President: draft -> submitted (and returned -> submitted)
//   SASO moderator:         submitted -> under_review, ticks documents received, under_review -> returned
//   SASO admin:             under_review -> approved / rejected
// Every status change has the CURRENT status in its WHERE clause, so an illegal move changes nothing.
const pool = require('../db');
// A closed school year's applications are read-only (FR-ARC-01): every change query below has this
const { notClosed } = require('./archiveModel');

// The paper documents SASO asks for. To be confirmed in the SASO interview (docs/saso-interview.md).
const ITEMS = [
  ['constitution', 'Constitution and by-laws'],
  ['officer_list', 'List of officers for the school year'],
  ['member_list', 'List of members'],
  ['adviser_letter', "Adviser's letter of acceptance"],
  ['action_plan', 'Plan of activities for the school year'],
  ['financial_statement', "Previous year's financial statement"]
];
const ITEM_KEYS = ITEMS.map(([key]) => key);

const COLUMNS = `a.id, a.org_id, a.school_year, a.status, a.org_remarks, a.saso_remarks, a.submitted_at,
  a.decided_at, a.updated_at, o.name AS org_name, o.acronym AS org_acronym, o.status AS org_status,
  a.submitted_by, CONCAT(s.first_name, ' ', s.last_name) AS submitter_name,
  CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name,
  CONCAT(d.first_name, ' ', d.last_name) AS decider_name,
  (SELECT COUNT(*) FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 1) AS received_count`;
const FROM = `FROM accreditations a
  JOIN organizations o ON o.id = a.org_id
  LEFT JOIN users s ON s.id = a.submitted_by
  LEFT JOIN users r ON r.id = a.reviewed_by
  LEFT JOIN users d ON d.id = a.decided_by`;

async function listItems(accreditationId) {
  const [rows] = await pool.query(
    `SELECT i.item_key, i.is_received, i.received_at, CONCAT(u.first_name, ' ', u.last_name) AS receiver_name
     FROM accreditation_items i LEFT JOIN users u ON u.id = i.received_by
     WHERE i.accreditation_id = ?`,
    [accreditationId]
  );
  // In the order of ITEMS, with the label
  return ITEMS.map(([key, label]) => {
    const row = rows.find((r) => r.item_key === key);
    return { key, label, is_received: row ? row.is_received === 1 : false, received_at: row ? row.received_at : null, receiver_name: row ? row.receiver_name : null };
  });
}

// ---------- Organization President (always inside one organization) ----------
async function findForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.org_id = ? AND a.school_year = ?`, [orgId, schoolYear]);
  return rows[0] || null;
}

// Earlier school years, for the history list
async function listForOrg(orgId) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.org_id = ? ORDER BY a.school_year DESC`, [orgId]);
  return rows;
}

// Creates this year's application with its checklist, in one transaction.
// UNIQUE (org_id, school_year): a second one is refused (the route catches ER_DUP_ENTRY).
async function create(orgId, schoolYear) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      "INSERT INTO accreditations (org_id, school_year, status) VALUES (?, ?, 'draft')",
      [orgId, schoolYear]
    );
    for (const key of ITEM_KEYS) {
      await conn.query('INSERT INTO accreditation_items (accreditation_id, item_key) VALUES (?, ?)', [result.insertId, key]);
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

// draft / returned -> submitted. The remarks are what the organization tells SASO.
async function submit(orgId, id, userId, orgRemarks) {
  const [result] = await pool.query(
    `UPDATE accreditations
     SET status = 'submitted', org_remarks = ?, submitted_by = ?, submitted_at = NOW()
     WHERE id = ? AND org_id = ? AND status IN ('draft', 'returned') AND ${notClosed('accreditations')}`,
    [orgRemarks, userId, id, orgId]
  );
  return result.affectedRows;
}

// ---------- SASO (every organization) ----------
async function listForSaso(status) {
  const params = [];
  let where = '';
  if (status) {
    where = 'WHERE a.status = ?';
    params.push(status);
  } else {
    where = "WHERE a.status <> 'draft'";   // a draft is not sent yet: SASO does not see it
  }
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} ${where}
     ORDER BY FIELD(a.status, 'submitted', 'under_review', 'returned', 'approved', 'rejected'), a.submitted_at`,
    params
  );
  return rows;
}

async function findForSaso(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.id = ? AND a.status <> 'draft'`, [id]);
  return rows[0] || null;
}

// submitted -> under_review (moderator)
async function startReview(id, moderatorId) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'under_review', reviewed_by = ? WHERE id = ? AND status = 'submitted' AND ${notClosed('accreditations')}`,
    [moderatorId, id]
  );
  return result.affectedRows;
}

// Tick or untick one checklist line, only while the application is under review.
// A line that is already in that state is not touched, so its "received on" date is kept.
async function setReceived(id, itemKey, received, moderatorId) {
  const [result] = await pool.query(
    `UPDATE accreditation_items i
     JOIN accreditations a ON a.id = i.accreditation_id
     SET i.is_received = ?, i.received_by = ?, i.received_at = IF(? = 1, NOW(), NULL)
     WHERE i.accreditation_id = ? AND i.item_key = ? AND a.status = 'under_review' AND i.is_received <> ? AND ${notClosed('a')}`,
    [received ? 1 : 0, received ? moderatorId : null, received ? 1 : 0, id, itemKey, received ? 1 : 0]
  );
  return result.affectedRows;
}

// under_review -> returned with remarks (moderator or admin)
async function returnToOrg(id, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'returned', saso_remarks = ?, reviewed_by = ?
     WHERE id = ? AND status = 'under_review' AND ${notClosed('accreditations')}`,
    [remarks, userId, id]
  );
  return result.affectedRows;
}

// under_review -> approved (admin), only when EVERY document was received.
// The organization becomes active in the same transaction (a pending or probation one too).
async function approve(id, adminId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `UPDATE accreditations a
       SET a.status = 'approved', a.decided_by = ?, a.decided_at = NOW(), a.saso_remarks = NULL
       WHERE a.id = ? AND a.status = 'under_review' AND ${notClosed('a')}
         AND NOT EXISTS (SELECT 1 FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 0)`,
      [adminId, id]
    );
    if (result.affectedRows === 1) {
      await conn.query(
        "UPDATE organizations o JOIN accreditations a ON a.org_id = o.id SET o.status = 'active' WHERE a.id = ?",
        [id]
      );
    }
    await conn.commit();
    return result.affectedRows;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// under_review -> rejected with remarks (admin). The organization's status is not changed here:
// the SASO admin sets it on the registry page.
async function reject(id, adminId, remarks) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'rejected', decided_by = ?, decided_at = NOW(), saso_remarks = ?
     WHERE id = ? AND status = 'under_review' AND ${notClosed('accreditations')}`,
    [adminId, remarks, id]
  );
  return result.affectedRows;
}

module.exports = {
  ITEMS, ITEM_KEYS, listItems, findForOrg, listForOrg, create, submit,
  listForSaso, findForSaso, startReview, setReceived, returnToOrg, approve, reject
};
