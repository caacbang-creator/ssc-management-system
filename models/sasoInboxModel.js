// The SASO inbox (C58): every item waiting for the SASO office, from every organization, in ONE list.
// Each SELECT below gives the same columns, so UNION ALL can put them together:
//   kind, id, org_id, org_acronym, title, stage, sent_at
// The route builds each item's link from kind + id (never from the database text).
const pool = require('../db');

// The kinds of item, with the label shown in the list. Also the allow-list for the ?type= filter.
const KINDS = {
  accreditation: 'Accreditation',
  event: 'Activity proposal',
  financial_report: 'Financial report',
  organization: 'New organization',
  nomination: 'Presidency handover'
};

// The ?sort= choices: each maps to a fixed ORDER BY written here, so nothing typed reaches the SQL text
const SORTS = {
  oldest: 'sent_at ASC, kind, id',
  newest: 'sent_at DESC, kind, id',
  organization: 'org_acronym, sent_at ASC',
  type: 'kind, sent_at ASC'
};

const MAX_ROWS = 200;

const INBOX_SQL = `
  SELECT 'accreditation' AS kind, a.id, a.org_id, o.acronym AS org_acronym,
         CONCAT('Accreditation ', a.school_year) AS title,
         IF(a.status = 'submitted', 'To take for review', 'Under review') AS stage,
         COALESCE(a.submitted_at, a.updated_at) AS sent_at
  FROM accreditations a JOIN organizations o ON o.id = a.org_id
  WHERE a.status IN ('submitted', 'under_review')
  UNION ALL
  SELECT 'event', e.id, e.org_id, o.acronym, e.title,
         IF(e.saso_endorsed_by IS NULL, 'To check', 'Endorsed, for the SASO head'),
         e.updated_at
  FROM events e JOIN organizations o ON o.id = e.org_id
  WHERE e.status = 'saso_review'
  UNION ALL
  SELECT 'financial_report', f.id, f.org_id, o.acronym, f.title,
         IF(f.saso_endorsed_by IS NULL, 'To check', 'Endorsed, for the SASO head'),
         f.updated_at
  FROM financial_reports f JOIN organizations o ON o.id = f.org_id
  WHERE f.status = 'saso_review'
  UNION ALL
  SELECT 'organization', o.id, o.id, o.acronym, o.name, 'Not yet accredited', o.created_at
  FROM organizations o
  WHERE o.status = 'pending'
  UNION ALL
  SELECT 'nomination', n.id, n.org_id, o.acronym,
         CONCAT('Handover to ', u.first_name, ' ', u.last_name), 'For the SASO head', n.created_at
  FROM president_nominations n
  JOIN organizations o ON o.id = n.org_id
  JOIN users u ON u.id = n.nominee_id
  WHERE n.status = 'pending'`;

// filters: { kind, orgId, q, sort } - already checked against the allow-lists by the route.
// days_waiting is counted by the database clock.
async function list({ kind = '', orgId = null, q = '', sort = 'oldest' } = {}) {
  const where = [];
  const params = [];
  if (kind) {
    where.push('kind = ?');
    params.push(kind);
  }
  if (orgId) {
    where.push('org_id = ?');
    params.push(orgId);
  }
  if (q) {
    where.push('(title LIKE ? OR org_acronym LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const [rows] = await pool.query(
    `SELECT kind, id, org_id, org_acronym, title, stage, sent_at,
            DATEDIFF(NOW(), sent_at) AS days_waiting
     FROM (${INBOX_SQL}) AS inbox
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY ${SORTS[sort] || SORTS.oldest}
     LIMIT ${MAX_ROWS}`,
    params
  );
  return rows;
}

// Every organization, for the organization filter (and its allow-list)
async function listOrganizations() {
  const [rows] = await pool.query('SELECT id, acronym FROM organizations ORDER BY acronym');
  return rows;
}

module.exports = { KINDS, SORTS, MAX_ROWS, list, listOrganizations };
