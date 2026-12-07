// Counts for the dashboards. Read-only.
const pool = require('../db');

// The logged-in user's own items. Every count is filtered by user_id = ?,
// so a student only ever sees numbers about their own records.
async function getStudentSummary(userId) {
  const [rows] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM concerns
         WHERE user_id = ? AND status IN ('submitted', 'under_review', 'responded')) AS open_concerns,
       (SELECT COUNT(*) FROM transactions
         WHERE user_id = ? AND status IN ('pending', 'under_review', 'approved')) AS active_requests,
       (SELECT COUNT(*) FROM event_registrations r
         JOIN events e ON e.id = r.event_id
         WHERE r.user_id = ? AND e.status = 'published' AND e.event_date >= CURDATE()) AS upcoming_events`,
    [userId, userId, userId]
  );
  return rows[0];
}

// Work waiting inside ONE organization (the officer's active organization). Every count has
// org_id = ?, so officers never see numbers about another organization.
async function getOrgCounts(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM org_members WHERE org_id = ? AND school_year = ? AND status = 'pending') AS members_pending,
       (SELECT COUNT(*) FROM memo_recipients WHERE org_id = ? AND acknowledged_at IS NULL) AS memos_unacknowledged,
       (SELECT COUNT(*) FROM announcements WHERE org_id = ? AND status = 'draft') AS announcements_draft,
       (SELECT COUNT(*) FROM announcements WHERE org_id = ? AND status = 'pending') AS announcements_pending,
       (SELECT COUNT(*) FROM events WHERE org_id = ? AND status = 'draft') AS events_draft,
       (SELECT COUNT(*) FROM events WHERE org_id = ? AND status = 'pending') AS events_pending,
       (SELECT COUNT(*) FROM events WHERE org_id = ? AND status = 'published' AND event_date < CURDATE()) AS events_to_complete,
       (SELECT COUNT(*) FROM financial_reports WHERE org_id = ? AND status = 'draft') AS financial_draft,
       (SELECT COUNT(*) FROM financial_reports WHERE org_id = ? AND status = 'pending') AS financial_pending,
       (SELECT COUNT(*) FROM resolutions WHERE org_id = ? AND status = 'draft') AS resolutions_draft,
       (SELECT COUNT(*) FROM resolutions WHERE org_id = ? AND status = 'pending') AS resolutions_pending,
       (SELECT COUNT(*) FROM documents WHERE org_id = ? AND status = 'draft') AS documents_draft,
       (SELECT COUNT(*) FROM documents WHERE org_id = ? AND status = 'pending') AS documents_pending,
       (SELECT COUNT(*) FROM concerns WHERE org_id = ? AND status = 'submitted') AS concerns_submitted,
       (SELECT COUNT(*) FROM concerns WHERE org_id = ? AND status = 'under_review') AS concerns_under_review`,
    [orgId, schoolYear, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId]
  );
  return rows[0];
}

// Work waiting in ONE lending organization's services (C29, C111): requests and item loans of the SSC or of a
// student council. Concerns are per council (C52) and counted above.
async function getSscServiceCounts(orgId) {
  const [rows] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM transactions WHERE org_id = ? AND status = 'pending') AS transactions_pending,
       (SELECT COUNT(*) FROM transactions WHERE org_id = ? AND status = 'under_review') AS transactions_under_review,
       (SELECT COUNT(*) FROM transactions WHERE org_id = ? AND status = 'approved') AS transactions_approved,
       (SELECT COUNT(*) FROM transactions t
        WHERE t.org_id = ? AND t.type = 'item_borrowing' AND t.status = 'approved'
          AND NOT EXISTS (SELECT 1 FROM item_loans l WHERE l.transaction_id = t.id)) AS loans_to_release,
       (SELECT COUNT(*) FROM item_loans l JOIN items i ON i.id = l.item_id
        WHERE i.org_id = ? AND l.returned_at IS NULL) AS loans_out,
       (SELECT COUNT(*) FROM item_loans l JOIN items i ON i.id = l.item_id
        WHERE i.org_id = ? AND l.returned_at IS NULL AND l.due_date < CURDATE()) AS loans_overdue`,
    [orgId, orgId, orgId, orgId, orgId, orgId]
  );
  return rows[0];
}

module.exports = { getStudentSummary, getOrgCounts, getSscServiceCounts };
