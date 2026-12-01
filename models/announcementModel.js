// All SQL for the announcements table.
// Every status change has the CURRENT status in its WHERE clause, so an illegal
// transition (e.g. approving a draft, or approving twice) changes 0 rows.
// Every officer query also has org_id in its WHERE (C28): an announcement of another
// organization changes 0 rows and is not found, so the route answers 404.
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');

// The audiences an officer may choose (C55). The keys match the ENUM in schema.sql.
const AUDIENCES = ['all', 'members'];

// Who may read a members-only post (C55). viewer comes from viewerOf(req) in middleware/auth.js:
//   isSaso        - SASO staff read every post
//   memberOrgIds  - the organizations where the viewer is an ACTIVE member this school year
//                   (officers are active members too)
// A visitor who is not logged in has no organizations, so they see only 'all' posts.
// Returns a piece of WHERE text and its placeholder values; nothing from the visitor is in the SQL text.
function audienceFilter(viewer = {}) {
  if (viewer.isSaso) return { sql: '', params: [] };
  const orgIds = viewer.memberOrgIds && viewer.memberOrgIds.length > 0 ? viewer.memberOrgIds : [0];
  return { sql: " AND (a.audience = 'all' OR a.org_id IN (?))", params: [orgIds] };
}

// Scheduled publishing (C56): an approved post with a future publish_at is still hidden.
// NOW() is the database clock, so every page agrees on the moment it appears.
const LIVE_NOW = ' AND (a.publish_at IS NULL OR a.publish_at <= NOW())';

// ---------- Public (published only, from organizations the public may see) ----------
// cover_path = the first poster (NULL when there is none); photo_count > 1 means a carousel.
// orgId is optional: one organization's news, or every organization's (newest first).
// Optional search (FR-SRC-01): q looks in the title, the text and the organization's acronym;
// limit / offset give one page. Without options it returns everything, as before.
// viewer (C55): members-only posts are left out unless this viewer may read them.
async function listPublished(orgId = null, { q = '', limit = null, offset = 0, viewer = {}, eventId = null } = {}) {
  const audience = audienceFilter(viewer);
  const params = [PUBLIC_STATUSES, ...audience.params];
  let where = `WHERE a.status = 'published' AND o.status IN (?)${LIVE_NOW}${audience.sql}`;
  if (orgId) {
    where += ' AND a.org_id = ?';
    params.push(orgId);
  }
  // C76: the news posts about one event (its page lists them)
  if (eventId) {
    where += ' AND a.event_id = ?';
    params.push(eventId);
  }
  if (q) {
    // The search text is a placeholder value, never part of the SQL
    where += ' AND (a.title LIKE ? OR a.body LIKE ? OR o.acronym LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  let page = '';
  if (limit) {
    page = 'LIMIT ? OFFSET ?';
    params.push(limit, offset);
  }
  const [rows] = await pool.query(
    `SELECT a.id, a.title, a.category, a.audience, a.body, a.news_date, a.published_at,
            a.org_id, o.acronym AS org_acronym, o.name AS org_name,
            (SELECT p.file_path FROM announcement_photos p
             WHERE p.announcement_id = a.id ORDER BY p.sort_order LIMIT 1) AS cover_path,
            (SELECT COUNT(*) FROM announcement_photos p
             WHERE p.announcement_id = a.id) AS photo_count
     FROM announcements a
     JOIN organizations o ON o.id = a.org_id
     ${where}
     ORDER BY a.news_date DESC, a.published_at DESC
     ${page}`,
    params
  );
  return rows;
}

// A members-only post that this viewer may not read (C55), or a post scheduled for later (C56),
// is "not found" (404), like a draft
async function findPublishedById(id, viewer = {}) {
  const audience = audienceFilter(viewer);
  const [rows] = await pool.query(
    `SELECT a.id, a.title, a.category, a.audience, a.body, a.news_date, a.published_at,
            a.org_id, o.acronym AS org_acronym, o.name AS org_name,
            a.attachment_file, a.attachment_type, a.attachment_label,
            ev.id AS event_id, ev.title AS event_title
     FROM announcements a
     JOIN organizations o ON o.id = a.org_id
     LEFT JOIN events ev ON ev.id = a.event_id AND ev.status IN ('published', 'completed')
     WHERE a.id = ? AND a.status = 'published' AND o.status IN (?)${LIVE_NOW}${audience.sql}`,
    [id, PUBLIC_STATUSES, ...audience.params]
  );
  return rows[0] || null;
}

// ---------- Officers (always inside one organization) ----------
// status is optional; when given it has already been checked against an allow-list
async function listForManage(orgId, status) {
  const params = [orgId];
  let where = 'WHERE a.org_id = ?';
  if (status) {
    where += ' AND a.status = ?';
    params.push(status);
  }
  const [rows] = await pool.query(
    `SELECT a.id, a.title, a.category, a.audience, a.status, a.updated_at, a.publish_at,
            (a.publish_at IS NOT NULL AND a.publish_at > NOW()) AS is_scheduled,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name
     FROM announcements a
     JOIN users u ON u.id = a.created_by
     ${where}
     ORDER BY a.updated_at DESC`,
    params
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    `SELECT a.id, a.org_id, a.created_by, a.title, a.category, a.audience, a.body, a.status, a.review_remarks,
            a.news_date, a.published_at, a.publish_at, a.created_at, a.updated_at,
            a.attachment_file, a.attachment_type, a.attachment_label, a.event_id, ev.title AS event_title,
            (a.publish_at IS NOT NULL AND a.publish_at > NOW()) AS is_scheduled,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name
     FROM announcements a
     JOIN users u ON u.id = a.created_by
     LEFT JOIN users r ON r.id = a.reviewed_by
     LEFT JOIN events ev ON ev.id = a.event_id
     WHERE a.id = ? AND a.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

async function create(orgId, announcement, userId) {
  const [result] = await pool.query(
    `INSERT INTO announcements (org_id, title, category, audience, body, news_date, publish_at, event_id,
       attachment_file, attachment_type, attachment_label, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    [orgId, announcement.title, announcement.category, announcement.audience, announcement.body,
      announcement.news_date, announcement.publishAt, announcement.eventId,
      announcement.file ? announcement.file.name : null, announcement.file ? announcement.file.type : null,
      announcement.file ? announcement.file.label : null, userId]
  );
  return result.insertId;
}

// Only drafts can be edited
async function updateDraft(orgId, id, announcement) {
  const [result] = await pool.query(
    `UPDATE announcements SET title = ?, category = ?, audience = ?, body = ?, news_date = ?, publish_at = ?, event_id = ?
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [announcement.title, announcement.category, announcement.audience, announcement.body,
      announcement.news_date, announcement.publishAt, announcement.eventId, id, orgId]
  );
  return result.affectedRows;
}

// Editing a published announcement sends it back for approval (C14): the new text and the
// status change happen in ONE query, so the public never sees unapproved text.
async function updatePublished(orgId, id, announcement) {
  const [result] = await pool.query(
    `UPDATE announcements SET title = ?, category = ?, audience = ?, body = ?, news_date = ?, publish_at = ?, event_id = ?,
            status = 'pending', review_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [announcement.title, announcement.category, announcement.audience, announcement.body,
      announcement.news_date, announcement.publishAt, announcement.eventId, id, orgId]
  );
  return result.affectedRows;
}

// C76: replace (file) or remove (null) the attached file. Runs right after a successful edit of the
// same post by the same route, so only the organization is checked here.
async function setAttachment(orgId, id, file) {
  const [result] = await pool.query(
    `UPDATE announcements SET attachment_file = ?, attachment_type = ?, attachment_label = ?
     WHERE id = ? AND org_id = ?`,
    [file ? file.name : null, file ? file.type : null, file ? file.label : null, id, orgId]
  );
  return result.affectedRows;
}

// Only drafts can be deleted
async function deleteDraft(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM announcements WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// President only (C23): permanently deletes a PUBLISHED announcement.
// Its posters and videos rows go with it (ON DELETE CASCADE); the route deletes their files.
async function deletePublished(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM announcements WHERE id = ? AND org_id = ? AND status = 'published'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// draft -> pending
async function submit(orgId, id) {
  const [result] = await pool.query(
    `UPDATE announcements SET status = 'pending'
     WHERE id = ? AND org_id = ? AND status = 'draft'`,
    [id, orgId]
  );
  return result.affectedRows;
}

// pending -> published
async function approve(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE announcements
     SET status = 'published', reviewed_by = ?, review_remarks = NULL, published_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// pending -> draft, with the reviewer's remarks
async function returnToDraft(orgId, id, reviewerId, remarks) {
  const [result] = await pool.query(
    `UPDATE announcements
     SET status = 'draft', reviewed_by = ?, review_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
    [reviewerId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// published -> draft (published content is unpublished, never deleted)
async function unpublish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE announcements
     SET status = 'draft', reviewed_by = ?, published_at = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

// published -> pending: a published post was changed, so it must be approved again (C14).
// It is hidden from the public until a VP Internal or the President approves it.
async function sendBackForApproval(orgId, id) {
  const [result] = await pool.query(
    `UPDATE announcements SET status = 'pending', review_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'published'`,
    [id, orgId]
  );
  return result.affectedRows;
}

module.exports = {
  setAttachment,
  AUDIENCES,
  sendBackForApproval,
  listPublished,
  findPublishedById,
  listForManage,
  findById,
  create,
  updateDraft,
  updatePublished,
  deleteDraft,
  deletePublished,
  submit,
  approve,
  returnToDraft,
  unpublish
};
