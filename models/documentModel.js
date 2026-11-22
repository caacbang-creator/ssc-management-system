// All SQL for the documents table (an organization's other documents: minutes, memoranda, letters).
// Every status change has the CURRENT status in its WHERE clause.
// Every officer query also has org_id in its WHERE (C28).
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');

// ---------- Public (one organization's published documents) ----------
async function listPublished(orgId) {
  const [rows] = await pool.query(
    `SELECT id, title, doc_type, published_at
     FROM documents
     WHERE status = 'published' AND org_id = ?
     ORDER BY published_at DESC`,
    [orgId]
  );
  return rows;
}

async function findPublishedById(id) {
  const [rows] = await pool.query(
    `SELECT d.id, d.org_id, d.created_by, d.title, d.doc_type, d.body, d.published_at,
            o.acronym AS org_acronym, o.name AS org_name
     FROM documents d
     JOIN organizations o ON o.id = d.org_id
     WHERE d.id = ? AND d.status = 'published' AND o.status IN (?)`,
    [id, PUBLIC_STATUSES]
  );
  return rows[0] || null;
}

// ---------- Officers ----------
async function listForManage(orgId, status) {
  const params = [orgId];
  let where = 'WHERE org_id = ?';
  if (status) {
    where += ' AND status = ?';
    params.push(status);
  }
  const [rows] = await pool.query(
    `SELECT id, title, doc_type, status, updated_at
     FROM documents
     ${where}
     ORDER BY updated_at DESC`,
    params
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    `SELECT d.id, d.org_id, d.created_by, d.title, d.doc_type, d.body, d.status, d.review_remarks, d.published_at, d.updated_at,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name
     FROM documents d
     JOIN users u ON u.id = d.created_by
     LEFT JOIN users r ON r.id = d.reviewed_by
     WHERE d.id = ? AND d.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

async function create(orgId, doc, userId) {
  const [result] = await pool.query(
    `INSERT INTO documents (org_id, title, doc_type, body, status, created_by)
     VALUES (?, ?, ?, ?, 'draft', ?)`,
    [orgId, doc.title, doc.docType, doc.body, userId]
  );
  return result.insertId;
}

async function updateDraft(orgId, id, doc) {
  const [result] = await pool.query(
    `UPDATE documents SET title = ?, doc_type = ?, body = ?
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [doc.title, doc.docType, doc.body, id, orgId]
  );
  return result.affectedRows;
}

async function deleteDraft(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM documents WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// draft -> pending
async function submit(orgId, id) {
  const [result] = await pool.query(
    `UPDATE documents SET status = 'pending' WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// pending -> published (President)
async function publish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE documents
     SET status = 'published', reviewed_by = ?, review_remarks = NULL, published_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// pending -> draft with remarks (President)
async function returnToDraft(orgId, id, reviewerId, remarks) {
  const [result] = await pool.query(
    `UPDATE documents SET status = 'draft', reviewed_by = ?, review_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// published -> draft (President)
async function unpublish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE documents SET status = 'draft', reviewed_by = ?, published_at = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

module.exports = {
  listPublished, findPublishedById, listForManage, findById, create,
  updateDraft, deleteDraft, submit, publish, returnToDraft, unpublish
};
