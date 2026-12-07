// All SQL for the items table (things students can borrow).
// "Units out" is COMPUTED from item_loans that are not returned yet, never stored (C19).
// C111: every item belongs to one organization (the SSC or a student council); each query names it.
const pool = require('../db');

// Requests still in progress for an item (used to block risky deletes)
const ACTIVE_COUNT =
  `(SELECT COUNT(*) FROM transactions t
    WHERE t.item_id = i.id AND t.status IN ('pending', 'under_review', 'approved')) AS active_requests`;

const UNITS_OUT =
  `(SELECT COALESCE(SUM(l.quantity), 0) FROM item_loans l
    WHERE l.item_id = i.id AND l.returned_at IS NULL) AS units_out`;

// Public list (students): status and units out, but never who borrowed what
async function listAll(orgId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.name, i.description, i.quantity, i.status, i.status_note, i.photo_path, ${UNITS_OUT}, ${ACTIVE_COUNT}
     FROM items i
     WHERE i.org_id = ?
     ORDER BY i.name ASC`,
    [orgId]
  );
  return rows;
}

// Custodian list: also the last borrower (the newest loan of each item) and when
async function listForCustodian(orgId) {
  const [rows] = await pool.query(
    `SELECT i.id, i.name, i.description, i.quantity, i.status, i.status_note, i.photo_path, ${UNITS_OUT}, ${ACTIVE_COUNT},
            CONCAT(u.first_name, ' ', u.last_name) AS last_borrower,
            l.released_at AS last_released_at, l.returned_at AS last_returned_at
     FROM items i
     LEFT JOIN item_loans l ON l.id = (
       SELECT l2.id FROM item_loans l2 WHERE l2.item_id = i.id ORDER BY l2.released_at DESC, l2.id DESC LIMIT 1
     )
     LEFT JOIN users u ON u.id = l.borrower_id
     WHERE i.org_id = ?
     ORDER BY i.name ASC`,
    [orgId]
  );
  return rows;
}

// orgId given (officer pages): only that organization's item; another organization's is "not found" (C111).
// orgId left out (a student opening an item to borrow it): any item, with its organization, so the route
// can check that the student may borrow from it.
async function findById(id, orgId = null) {
  const [rows] = await pool.query(
    `SELECT i.id, i.org_id, i.name, i.description, i.quantity, i.status, i.status_note, i.photo_path, ${UNITS_OUT}
     FROM items i WHERE i.id = ? AND (? IS NULL OR i.org_id = ?)`,
    [id, orgId, orgId]
  );
  return rows[0] || null;
}

// Names are unique inside one organization (two councils may each have a "Projector")
async function nameExists(orgId, name, excludeId) {
  const [rows] = await pool.query(
    'SELECT id FROM items WHERE org_id = ? AND name = ? AND id <> ?',
    [orgId, name, excludeId || 0]
  );
  return rows.length > 0;
}

// photoPath: '/uploads/items/...' or null (no photo yet, C27)
async function create(orgId, item) {
  const [result] = await pool.query(
    'INSERT INTO items (org_id, name, description, quantity, photo_path) VALUES (?, ?, ?, ?, ?)',
    [orgId, item.name, item.description, item.quantity, item.photoPath]
  );
  return result.insertId;
}

// The route passes the photo to keep: the old one, a new upload, or null when removed
async function update(id, orgId, item) {
  const [result] = await pool.query(
    'UPDATE items SET name = ?, description = ?, quantity = ?, photo_path = ? WHERE id = ? AND org_id = ?',
    [item.name, item.description, item.quantity, item.photoPath, id, orgId]
  );
  return result.affectedRows;
}

// Available / not available, with an optional reason (C19)
async function setStatus(id, orgId, status, note) {
  const [result] = await pool.query(
    'UPDATE items SET status = ?, status_note = ? WHERE id = ? AND org_id = ?',
    [status, note, id, orgId]
  );
  return result.affectedRows;
}

// Deletes only when no request is in progress AND the item was never lent out.
// An item with a borrowing history keeps it: mark it "not available" instead.
async function removeIfUnused(id, orgId) {
  const [result] = await pool.query(
    `DELETE FROM items
     WHERE id = ? AND org_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM transactions t
         WHERE t.item_id = ? AND t.status IN ('pending', 'under_review', 'approved')
       )
       AND NOT EXISTS (SELECT 1 FROM item_loans l WHERE l.item_id = ?)`,
    [id, orgId, id, id]
  );
  return result.affectedRows;
}

module.exports = { listAll, listForCustodian, findById, nameExists, create, update, setStatus, removeIfUnused };
