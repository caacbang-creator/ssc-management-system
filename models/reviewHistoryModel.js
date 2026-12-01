// All SQL for review_history (C57): one row for every approve, return, endorse or reject, so the
// whole trail of remarks is kept. The record's own review_remarks column still holds the latest one.
const pool = require('../db');

// The values allowed in each ENUM column (schema.sql). The routes pass only these constants.
const ITEM_TYPES = ['announcement', 'event', 'financial_report', 'resolution', 'document', 'accreditation'];
const STAGES = ['organization', 'saso'];
const ACTIONS = ['approved', 'returned', 'endorsed', 'rejected', 'verified'];

// Adds one row. Called by a route right AFTER its status change succeeded (affectedRows = 1),
// so a refused or repeated action never leaves a history row.
async function record({ itemType, itemId, orgId, reviewerId, stage, action, remarks = null }) {
  if (!ITEM_TYPES.includes(itemType) || !STAGES.includes(stage) || !ACTIONS.includes(action)) {
    throw new Error(`review_history: unknown value (${itemType}, ${stage}, ${action})`);
  }
  await pool.query(
    `INSERT INTO review_history (item_type, item_id, org_id, reviewer_id, stage, action, remarks)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [itemType, itemId, orgId, reviewerId, stage, action, remarks]
  );
}

// The trail of one record, oldest first. orgId is ALWAYS part of the WHERE: an officer page
// passes req.org.id, a SASO page passes the record's own org_id, so a record id of another
// organization finds nothing.
async function listFor(itemType, itemId, orgId) {
  const [rows] = await pool.query(
    `SELECT h.id, h.stage, h.action, h.remarks, h.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS reviewer_name
     FROM review_history h
     LEFT JOIN users u ON u.id = h.reviewer_id
     WHERE h.item_type = ? AND h.item_id = ? AND h.org_id = ?
     ORDER BY h.created_at, h.id`,
    [itemType, itemId, orgId]
  );
  return rows;
}

module.exports = { ITEM_TYPES, record, listFor };
