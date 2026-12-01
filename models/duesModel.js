// All SQL for membership_dues (FR-DUE-01): a record of who paid, not a payment system.
// Officer functions take orgId first and have org_id = ? in the SQL.
const pool = require('../db');

// This school year's active members of one organization, with their payment (or none)
async function listForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.user_id, u.first_name, u.last_name, u.student_no, m.position,
            d.amount, d.paid_on, CONCAT(r.first_name, ' ', r.last_name) AS recorded_by_name
     FROM org_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN membership_dues d ON d.org_id = m.org_id AND d.user_id = m.user_id AND d.school_year = m.school_year
     LEFT JOIN users r ON r.id = d.recorded_by
     WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active'
     ORDER BY u.last_name, u.first_name`,
    [orgId, schoolYear]
  );
  return rows;
}

// Records or corrects one member's payment. The INSERT ... SELECT only works for an ACTIVE member
// of THIS organization this year, so a typed user id of anyone else changes nothing.
async function record(orgId, userId, schoolYear, amount, paidOn, recorderId) {
  const [result] = await pool.query(
    `INSERT INTO membership_dues (org_id, user_id, school_year, amount, paid_on, recorded_by)
     SELECT m.org_id, m.user_id, m.school_year, ?, ?, ?
     FROM org_members m
     WHERE m.org_id = ? AND m.user_id = ? AND m.school_year = ? AND m.status = 'active'
     ON DUPLICATE KEY UPDATE amount = VALUES(amount), paid_on = VALUES(paid_on), recorded_by = VALUES(recorded_by)`,
    [amount, paidOn, recorderId, orgId, userId, schoolYear]
  );
  return result.affectedRows;   // 1 = new, 2 = corrected, 0 = not an active member here
}

// Undo a payment recorded by mistake
async function clear(orgId, userId, schoolYear) {
  const [result] = await pool.query(
    'DELETE FROM membership_dues WHERE org_id = ? AND user_id = ? AND school_year = ?',
    [orgId, userId, schoolYear]
  );
  return result.affectedRows;
}

// A member's own payments (My profile): only user_id = ?
async function listForUser(userId, schoolYear) {
  const [rows] = await pool.query(
    'SELECT org_id, amount, paid_on FROM membership_dues WHERE user_id = ? AND school_year = ?',
    [userId, schoolYear]
  );
  return rows;
}

module.exports = { listForOrg, record, clear, listForUser };
