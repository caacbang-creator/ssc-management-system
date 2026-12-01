// All SQL for the financial_reports table.
// A report's totals are COMPUTED here from its expense and sales lines and never stored,
// so they can never disagree with the lines they come from.
// Every status change has the CURRENT status in its WHERE clause.
// Every officer query also has org_id in its WHERE (C28): another organization's report is
// never found or changed. Expense and sales lines are only reached through their report.
const pool = require('../db');
const financialExpenseModel = require('./financialExpenseModel');
const financialSaleModel = require('./financialSaleModel');
const { PUBLIC_STATUSES } = require('./organizationModel');
// A closed school year's reports are read-only (FR-ARC-01): every change query below has this
const { notClosed } = require('./archiveModel');

const TOTALS = `
  (SELECT COALESCE(SUM(x.amount), 0) FROM financial_report_expenses x WHERE x.report_id = f.id) AS total_expenses,
  (SELECT COALESCE(SUM(s.quantity * s.unit_price), 0) FROM financial_report_sales s WHERE s.report_id = f.id) AS total_sales`;

// ---------- Public (one organization's published reports) ----------
async function listPublished(orgId) {
  const [rows] = await pool.query(
    `SELECT f.id, f.title, f.school_year, f.period_start, f.period_end, f.published_at, ${TOTALS}
     FROM financial_reports f
     WHERE f.status = 'published' AND f.org_id = ?
     ORDER BY f.period_end DESC, f.id DESC`,
    [orgId]
  );
  return rows;
}

async function findPublishedById(id) {
  const [rows] = await pool.query(
    `SELECT f.id, f.org_id, f.created_by, f.title, f.school_year, f.period_start, f.period_end, f.notes, f.published_at,
            o.acronym AS org_acronym, o.name AS org_name, ${TOTALS}
     FROM financial_reports f
     JOIN organizations o ON o.id = f.org_id
     WHERE f.id = ? AND f.status = 'published' AND o.status IN (?)`,
    [id, PUBLIC_STATUSES]
  );
  return rows[0] || null;
}

// What one organization's published reports of one school year spent and earned (annual budget)
async function yearTotals(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT
       (SELECT COALESCE(SUM(x.amount), 0)
        FROM financial_report_expenses x JOIN financial_reports f ON f.id = x.report_id
        WHERE f.org_id = ? AND f.school_year = ? AND f.status = 'published') AS spent,
       (SELECT COALESCE(SUM(s.quantity * s.unit_price), 0)
        FROM financial_report_sales s JOIN financial_reports f ON f.id = s.report_id
        WHERE f.org_id = ? AND f.school_year = ? AND f.status = 'published') AS sales`,
    [orgId, schoolYear, orgId, schoolYear]
  );
  return rows[0];
}

// ---------- Officers (always inside one organization) ----------
async function listForManage(orgId, status) {
  const params = [orgId];
  let where = 'WHERE f.org_id = ?';
  if (status) {
    where += ' AND f.status = ?';
    params.push(status);
  }
  const [rows] = await pool.query(
    `SELECT f.id, f.title, f.school_year, f.period_start, f.period_end, f.status, f.updated_at, ${TOTALS}
     FROM financial_reports f
     ${where}
     ORDER BY f.updated_at DESC`,
    params
  );
  return rows;
}

async function findById(orgId, id) {
  const [rows] = await pool.query(
    `SELECT f.id, f.org_id, f.created_by, f.title, f.school_year, f.period_start, f.period_end, f.notes, f.status,
            f.review_remarks, f.published_at, f.updated_at, ${TOTALS},
            f.audited_at, f.audit_remarks,
            CONCAT(u.first_name, ' ', u.last_name) AS author_name,
            CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name,
            CONCAT(au.first_name, ' ', au.last_name) AS auditor_name
     FROM financial_reports f
     JOIN users u ON u.id = f.created_by
     LEFT JOIN users r ON r.id = f.reviewed_by
     LEFT JOIN users au ON au.id = f.audited_by
     WHERE f.id = ? AND f.org_id = ?`,
    [id, orgId]
  );
  return rows[0] || null;
}

// Saves the whole report sheet in ONE transaction: the details, the receipts and the sales.
//   id = null: a new draft of organization orgId is created by userId
//   id = 5:    report 5 of organization orgId is locked and must still be a draft,
//              otherwise nothing changes
// expenses / sales: { removeIds, updates, inserts } from the route (already validated).
// Returns { result: 'ok', id } or { result: 'locked' }.
async function saveSheet(orgId, id, report, userId, expenses, sales) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    let reportId = id;
    if (reportId === null) {
      const [result] = await conn.query(
        `INSERT INTO financial_reports (org_id, title, school_year, period_start, period_end, notes, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)`,
        [orgId, report.title, report.schoolYear, report.periodStart, report.periodEnd, report.notes, userId]
      );
      reportId = result.insertId;
    } else {
      const [rows] = await conn.query(
        `SELECT id FROM financial_reports WHERE id = ? AND org_id = ? AND status = 'draft' AND ${notClosed('financial_reports')} FOR UPDATE`,
        [reportId, orgId]
      );
      if (rows.length === 0) {
        await conn.rollback();
        return { result: 'locked' };
      }
      await conn.query(
        `UPDATE financial_reports
         SET title = ?, school_year = ?, period_start = ?, period_end = ?, notes = ?
         WHERE id = ? AND org_id = ?`,
        [report.title, report.schoolYear, report.periodStart, report.periodEnd, report.notes, reportId, orgId]
      );
    }
    await financialExpenseModel.applyPlan(conn, reportId, expenses);
    await financialSaleModel.applyPlan(conn, reportId, sales);
    await conn.commit();
    return { result: 'ok', id: reportId };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Its expense and sales lines are deleted with it (ON DELETE CASCADE)
async function deleteDraft(orgId, id) {
  const [result] = await pool.query(
    `DELETE FROM financial_reports WHERE id = ? AND org_id = ? AND status = 'draft' AND ${notClosed('financial_reports')}`,
    [id, orgId]
  );
  return result.affectedRows;
}

// draft -> pending
async function submit(orgId, id) {
  const [result] = await pool.query(
    `UPDATE financial_reports SET status = 'pending', audited_by = NULL, audited_at = NULL, audit_remarks = NULL
     WHERE id = ? AND org_id = ? AND status = 'draft' AND ${notClosed('financial_reports')}`,
    [id, orgId]
  );
  return result.affectedRows;
}

// pending -> saso_review (President): sent to SASO, which acknowledges it = published (C30c)
// C69: if the organization has an active Auditor this school year, the report must be audited first.
async function sendToSaso(orgId, id, reviewerId, schoolYear) {
  const [result] = await pool.query(
    `UPDATE financial_reports
     SET status = 'saso_review', reviewed_by = ?, review_remarks = NULL, saso_endorsed_by = NULL
     WHERE id = ? AND org_id = ? AND status = 'pending' AND ${notClosed('financial_reports')}
       AND (audited_at IS NOT NULL OR NOT EXISTS (
         SELECT 1 FROM org_members m WHERE m.org_id = financial_reports.org_id AND m.school_year = ?
           AND m.position = 'auditor' AND m.status = 'active'))`,
    [reviewerId, id, orgId, schoolYear]
  );
  return result.affectedRows;
}

// C69: the Auditor marks a report waiting for the President as audited (once; remarks optional)
async function markAudited(orgId, id, auditorId, remarks) {
  const [result] = await pool.query(
    `UPDATE financial_reports SET audited_by = ?, audited_at = NOW(), audit_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending' AND audited_at IS NULL AND ${notClosed('financial_reports')}`,
    [auditorId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// C69: does the organization have an active Auditor this school year?
async function hasAuditor(orgId, schoolYear) {
  const [rows] = await pool.query(
    "SELECT 1 FROM org_members WHERE org_id = ? AND school_year = ? AND position = 'auditor' AND status = 'active' LIMIT 1",
    [orgId, schoolYear]
  );
  return rows.length > 0;
}

// pending -> draft with remarks (President)
async function returnToDraft(orgId, id, reviewerId, remarks) {
  const [result] = await pool.query(
    `UPDATE financial_reports SET status = 'draft', reviewed_by = ?, review_remarks = ?
     WHERE id = ? AND org_id = ? AND status = 'pending' AND ${notClosed('financial_reports')}`,
    [reviewerId, remarks, id, orgId]
  );
  return result.affectedRows;
}

// published -> draft (President). Published content is unpublished, never deleted.
async function unpublish(orgId, id, reviewerId) {
  const [result] = await pool.query(
    `UPDATE financial_reports SET status = 'draft', reviewed_by = ?, published_at = NULL
     WHERE id = ? AND org_id = ? AND status = 'published' AND ${notClosed('financial_reports')}`,
    [reviewerId, id, orgId]
  );
  return result.affectedRows;
}

module.exports = {
  listPublished, findPublishedById, yearTotals, listForManage, findById, saveSheet,
  deleteDraft, submit, sendToSaso, returnToDraft, unpublish, markAudited, hasAuditor
};
