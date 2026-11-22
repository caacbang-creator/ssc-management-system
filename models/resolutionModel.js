// All SQL for the resolutions table.
// Every status change has the CURRENT status in its WHERE clause.
// Every officer query also has org_id in its WHERE (C28): another organization's resolution
// is never found or changed.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');

// ---------- Public (one organization's published resolutions) ----------
// Newest first; resolutions adopted on the same day: higher number first (005 before 004)
async function listPublished(orgId) {
  const [rows] = await pool.query(
    `SELECT id, resolution_no, title, date_adopted, photo_path, pdf_path, published_at
     FROM resolutions
     WHERE status = 'published' AND org_id = ?
     ORDER BY date_adopted DESC, resolution_no DESC`,
    [orgId]
  );
  return rows;
}

async function findPublishedById(id) {
  const [rows] = await pool.query(
    `SELECT s.id, s.org_id, s.created_by, s.resolution_no, s.title, s.body, s.date_adopted, s.photo_path, s.pdf_path,
            s.published_at, o.acronym AS org_acronym, o.name AS org_name
     FROM resolutions s
     JOIN organizations o ON o.id = s.org_id
     WHERE s.id = ? AND s.status = 'published' AND o.status IN (?)`,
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
    `SELECT id, resolution_no, title, date_adopted, status, updated_at
     FROM resolutions
     ${where}
     ORDER BY updated_at DESC`,
    params
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    `SELECT s.id, s.org_id, s.created_by, s.resolution_no, s.title, s.body, s.date_adopted, s.photo_path, s.pdf_path, s.status, s.review_remarks,
            s.published_at, s.updated_at,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name
     FROM resolutions s
     JOIN users u ON u.id = s.created_by
     LEFT JOIN users r ON r.id = s.reviewed_by
     WHERE s.id = ? AND s.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

// Used for a clear "number already used" message; excludeId skips the record being edited.
// Numbers are unique per organization (UNIQUE org_id, resolution_no).
async function numberExists(orgId, resolutionNo, excludeId) {
  const [rows] = await pool.query(
    'SELECT id FROM resolutions WHERE org_id = ? AND resolution_no = ? AND id <> ?',
    [orgId, resolutionNo, excludeId || 0]
  );
  return rows.length > 0;
}

async function create(orgId, resolution, userId) {
  const [result] = await pool.query(
    `INSERT INTO resolutions (org_id, resolution_no, title, body, date_adopted, status, created_by)
     VALUES (?, ?, ?, ?, ?, 'draft', ?)`,
    [orgId, resolution.resolutionNo, resolution.title, resolution.body, resolution.dateAdopted, userId]
  );
  return result.insertId;
}

async function updateDraft(orgId, id, resolution) {
  const [result] = await pool.query(
    `UPDATE resolutions SET resolution_no = ?, title = ?, body = ?, date_adopted = ?
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [resolution.resolutionNo, resolution.title, resolution.body, resolution.dateAdopted, id, orgId]
  );
  return result.affectedRows;
}

async function deleteDraft(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM resolutions WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// draft -> pending
async function submit(orgId, id) {
  const [result] = await pool.query(
    `UPDATE resolutions SET status = 'pending' WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// pending -> published (President)
async function publish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE resolutions
     SET status = 'published', reviewed_by = ?, review_remarks = NULL, published_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// pending -> draft with remarks (President)
async function returnToDraft(orgId, id, reviewerId, remarks) {
  const [result] = await pool.query(
    `UPDATE resolutions SET status = 'draft', reviewed_by = ?, review_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// published -> draft (President)
async function unpublish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE resolutions SET status = 'draft', reviewed_by = ?, published_at = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// ---------- Photo and PDF (C17) ----------
// Saves new file paths (null = keep the current one). Drafts only, or published, which then
// goes back to pending in the SAME query, so the President approves the new files (like C14).
async function setFiles(orgId, id, photoPath, pdfPath) {
  const [result] = await pool.query(
    `UPDATE resolutions
     SET photo_path = COALESCE(?, photo_path), pdf_path = COALESCE(?, pdf_path),
         status = IF(status = 'published', 'pending', status)
     WHERE id = ? AND org_id = ? AND status IN ('draft', 'published')`,
    [photoPath, pdfPath, id, orgId]
  );
  return result.affectedRows;
}

// Removes the photo or the PDF. which: 'photo' or 'pdf' (checked by the route).
// Column names cannot be ? placeholders, so each case has its own fixed SQL.
async function clearFile(orgId, id, which) {
  const sql = which === 'photo'
    ? `UPDATE resolutions SET photo_path = NULL, status = IF(status = 'published', 'pending', status)
       WHERE id = ? AND org_id = ? AND status IN ('draft', 'published')`
    : `UPDATE resolutions SET pdf_path = NULL, status = IF(status = 'published', 'pending', status)
       WHERE id = ? AND org_id = ? AND status IN ('draft', 'published')`;
  const [result] = await pool.query(sql, [id, orgId]);
  return result.affectedRows;
}

module.exports = {
  listPublished, findPublishedById, listForManage, findById, numberExists, create,
  updateDraft, deleteDraft, submit, publish, returnToDraft, unpublish, setFiles, clearFile
};
