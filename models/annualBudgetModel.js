// All SQL for annual_budgets and budget_items (one budget per organization per school year, C18, C28).
// C69: the budget is a PROPOSAL with lines (budget_items). The total (amount) is always the sum of
// the lines, recomputed here after every change, never typed. Workflow:
//   draft / returned  -> the Treasurer or President adds and removes lines
//   -> submitted      (President sends it to SASO; at least one line)
//   -> approved       (SASO admin; final, the only budget shown publicly)
//   -> returned       (SASO moderator or admin, with remarks) -> submitted again
// Every change has the current status in its WHERE clause, so an illegal move changes nothing.
const pool = require('../db');

const EDITABLE = ['draft', 'returned'];

const COLUMNS = `b.org_id, b.school_year, b.amount, b.status, b.saso_remarks, b.submitted_at, b.decided_at, b.updated_at,
  o.acronym AS org_acronym, o.name AS org_name,
  CONCAT(s.first_name, ' ', s.last_name) AS submitter_name,
  CONCAT(d.first_name, ' ', d.last_name) AS decider_name,
  (SELECT COUNT(*) FROM budget_items i WHERE i.org_id = b.org_id AND i.school_year = b.school_year) AS item_count`;
const FROM = `FROM annual_budgets b
  JOIN organizations o ON o.id = b.org_id
  LEFT JOIN users s ON s.id = b.submitted_by
  LEFT JOIN users d ON d.id = b.decided_by`;

// The organization's own budget for a school year (any status), or null
async function find(orgId, schoolYear) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE b.org_id = ? AND b.school_year = ?`, [orgId, schoolYear]);
  return rows[0] || null;
}

// The public Documents page shows a budget only once SASO approved it
async function findApproved(orgId, schoolYear) {
  const budget = await find(orgId, schoolYear);
  return budget && budget.status === 'approved' ? budget : null;
}

async function listItems(orgId, schoolYear) {
  const [rows] = await pool.query(
    'SELECT id, item, amount FROM budget_items WHERE org_id = ? AND school_year = ? ORDER BY id',
    [orgId, schoolYear]
  );
  return rows;
}

// The total follows the lines (and is 0 with no lines)
async function recompute(conn, orgId, schoolYear, userId) {
  await conn.query(
    `UPDATE annual_budgets b
     SET b.amount = (SELECT COALESCE(SUM(i.amount), 0) FROM budget_items i WHERE i.org_id = b.org_id AND i.school_year = b.school_year),
         b.updated_by = ?
     WHERE b.org_id = ? AND b.school_year = ?`,
    [userId, orgId, schoolYear]
  );
}

// Adds a line. Creates the year's draft first if there is none. Refused (0) unless draft or returned.
async function addItem(orgId, schoolYear, item, amount, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      "INSERT IGNORE INTO annual_budgets (org_id, school_year, amount, status, updated_by) VALUES (?, ?, 0, 'draft', ?)",
      [orgId, schoolYear, userId]
    );
    const [result] = await conn.query(
      `INSERT INTO budget_items (org_id, school_year, item, amount)
       SELECT ?, ?, ?, ? FROM annual_budgets
       WHERE org_id = ? AND school_year = ? AND status IN (?)`,
      [orgId, schoolYear, item, amount, orgId, schoolYear, EDITABLE]
    );
    if (result.affectedRows === 1) await recompute(conn, orgId, schoolYear, userId);
    await conn.commit();
    return result.affectedRows;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Removes a line of this organization's budget, only while it is a draft or returned
async function deleteItem(orgId, schoolYear, itemId, userId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `DELETE i FROM budget_items i JOIN annual_budgets b ON b.org_id = i.org_id AND b.school_year = i.school_year
       WHERE i.id = ? AND i.org_id = ? AND i.school_year = ? AND b.status IN (?)`,
      [itemId, orgId, schoolYear, EDITABLE]
    );
    if (result.affectedRows === 1) await recompute(conn, orgId, schoolYear, userId);
    await conn.commit();
    return result.affectedRows;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// draft / returned -> submitted (President), only with at least one line
async function submit(orgId, schoolYear, userId) {
  const [result] = await pool.query(
    `UPDATE annual_budgets b SET b.status = 'submitted', b.submitted_by = ?, b.submitted_at = NOW()
     WHERE b.org_id = ? AND b.school_year = ? AND b.status IN (?)
       AND EXISTS (SELECT 1 FROM budget_items i WHERE i.org_id = b.org_id AND i.school_year = b.school_year)`,
    [userId, orgId, schoolYear, EDITABLE]
  );
  return result.affectedRows;
}

// ---------- SASO ----------
// Everything sent (never a draft), submitted first
async function listForSaso(status) {
  const where = status ? 'b.status = ?' : "b.status <> 'draft'";
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} WHERE ${where}
     ORDER BY FIELD(b.status, 'submitted', 'returned', 'approved'), b.submitted_at`,
    status ? [status] : []
  );
  return rows;
}

async function findForSaso(orgId, schoolYear) {
  const budget = await find(orgId, schoolYear);
  return budget && budget.status !== 'draft' ? budget : null;
}

// submitted -> returned with remarks (moderator or admin)
async function returnToOrg(orgId, schoolYear, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE annual_budgets SET status = 'returned', saso_remarks = ?, decided_by = ?, decided_at = NOW()
     WHERE org_id = ? AND school_year = ? AND status = 'submitted'`,
    [remarks, userId, orgId, schoolYear]
  );
  return result.affectedRows;
}

// submitted -> approved (SASO admin only, checked in the route)
async function approve(orgId, schoolYear, userId) {
  const [result] = await pool.query(
    `UPDATE annual_budgets SET status = 'approved', saso_remarks = NULL, decided_by = ?, decided_at = NOW()
     WHERE org_id = ? AND school_year = ? AND status = 'submitted'`,
    [userId, orgId, schoolYear]
  );
  return result.affectedRows;
}

module.exports = {
  EDITABLE, find, findApproved, listItems, addItem, deleteItem, submit,
  listForSaso, findForSaso, returnToOrg, approve
};
