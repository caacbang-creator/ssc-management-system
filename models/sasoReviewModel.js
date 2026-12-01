// SASO's review of activity proposals (events, C30b) and financial reports (C30c).
// The organization's own approval moves a record to 'saso_review'. Then:
//   SASO moderator: endorse (checked), or return to the organization as a draft with remarks
//   SASO admin:     approve -> published, with or without a moderator's endorsement (C74); or return it
// Separation of duties still holds (C32): only the admin approves, a moderator never does. The
// endorsement is an optional "checked by staff" mark the admin sees before deciding.
const pool = require('../db');
const { notClosed } = require('./archiveModel');

// A closed school year's financial reports are read-only (FR-ARC-01); events have no school_year column
const closedGuard = (kind) => (kind === 'financial-reports' ? `AND ${notClosed(KINDS[kind].table)}` : '');

// An activity cannot be approved while an accepted co-host or partner is not yet verified or rejected
// by SASO (C61). Also checked by the route, with a message; this keeps it true inside the SQL itself.
const partnersGuard = (kind) => (kind === 'events'
  ? `AND NOT EXISTS (SELECT 1 FROM event_partners p
       WHERE p.event_id = events.id AND p.status = 'accepted' AND p.saso_status = 'pending')`
  : '');

// The two kinds of record SASO reviews. The table name comes from THIS list, never from the URL,
// so it is safe to write it into the SQL text.
const KINDS = {
  events: { table: 'events', dateColumn: 'event_date' },
  'financial-reports': { table: 'financial_reports', dateColumn: 'period_end' }
};

// Waiting for SASO, oldest first, with the organization and who endorsed it
async function listQueue(kind) {
  const { table, dateColumn } = KINDS[kind];
  const [rows] = await pool.query(
    `SELECT r.id, r.org_id, r.title, r.${dateColumn} AS record_date, r.updated_at, r.saso_endorsed_by,
            o.acronym AS org_acronym, o.name AS org_name,
            CONCAT(e.first_name, ' ', e.last_name) AS endorser_name
     FROM ${table} r
     JOIN organizations o ON o.id = r.org_id
     LEFT JOIN users e ON e.id = r.saso_endorsed_by
     WHERE r.status = 'saso_review'
     ORDER BY r.updated_at`
  );
  return rows;
}

// Which organization a record belongs to, so the route can load it with that organization's
// own model function (eventModel.findById(orgId, id), ...). Any status: SASO may look back.
async function findOwner(kind, id) {
  const { table } = KINDS[kind];
  const [rows] = await pool.query(
    `SELECT r.id, r.org_id, r.title, r.status, r.created_by, r.saso_endorsed_by,
            CONCAT(e.first_name, ' ', e.last_name) AS endorser_name
     FROM ${table} r LEFT JOIN users e ON e.id = r.saso_endorsed_by
     WHERE r.id = ? AND r.status <> 'draft'`,
    [id]
  );
  return rows[0] || null;
}

// Moderator: saso_review (not yet endorsed) -> endorsed
async function endorse(kind, id, moderatorId) {
  const { table } = KINDS[kind];
  const [result] = await pool.query(
    `UPDATE ${table} SET saso_endorsed_by = ?
     WHERE id = ? AND status = 'saso_review' AND saso_endorsed_by IS NULL`,
    [moderatorId, id]
  );
  return result.affectedRows;
}

// Admin: saso_review -> published. C74: the SASO head does not have to wait for a moderator.
async function approve(kind, id) {
  const { table } = KINDS[kind];
  const [result] = await pool.query(
    `UPDATE ${table} SET status = 'published', published_at = NOW(), review_remarks = NULL
     WHERE id = ? AND status = 'saso_review' ${closedGuard(kind)} ${partnersGuard(kind)}`,
    [id]
  );
  return result.affectedRows;
}

// Moderator or admin: saso_review -> draft with remarks (the organization fixes and sends again)
async function returnToOrg(kind, id, userId, remarks) {
  const { table } = KINDS[kind];
  const [result] = await pool.query(
    `UPDATE ${table}
     SET status = 'draft', review_remarks = ?, reviewed_by = ?, saso_endorsed_by = NULL
     WHERE id = ? AND status = 'saso_review' ${closedGuard(kind)}`,
    [`SASO: ${remarks}`, userId, id]
  );
  return result.affectedRows;
}

// The SASO dashboard numbers
async function getCounts() {
  const [rows] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM accreditations WHERE status = 'submitted') AS accreditations_submitted,
       (SELECT COUNT(*) FROM accreditations WHERE status = 'under_review') AS accreditations_under_review,
       (SELECT COUNT(*) FROM events WHERE status = 'saso_review' AND saso_endorsed_by IS NULL) AS events_to_check,
       (SELECT COUNT(*) FROM events WHERE status = 'saso_review' AND saso_endorsed_by IS NOT NULL) AS events_endorsed,
       (SELECT COUNT(*) FROM financial_reports WHERE status = 'saso_review' AND saso_endorsed_by IS NULL) AS reports_to_check,
       (SELECT COUNT(*) FROM financial_reports WHERE status = 'saso_review' AND saso_endorsed_by IS NOT NULL) AS reports_endorsed,
       (SELECT COUNT(*) FROM organizations WHERE status = 'pending') AS orgs_pending,
       (SELECT COUNT(*) FROM events WHERE status = 'completed' AND report_review = 'pending') AS activity_reports_pending,
       (SELECT COUNT(*) FROM president_nominations WHERE status = 'pending') AS nominations_pending`
  );
  return rows[0];
}

module.exports = { KINDS, listQueue, findOwner, endorse, approve, returnToOrg, getCounts };
