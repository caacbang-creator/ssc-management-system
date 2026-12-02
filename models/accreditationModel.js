// All SQL for accreditations and accreditation_items (C30a).
//   organization President: draft -> submitted (and returned -> submitted)
//   SASO moderator:         submitted -> under_review, ticks documents received, under_review -> returned
//   SASO admin:             under_review -> approved / rejected
// Every status change has the CURRENT status in its WHERE clause, so an illegal move changes nothing.
const pool = require('../db');
// A closed school year's applications are read-only (FR-ARC-01): every change query below has this
const { notClosed } = require('./archiveModel');

// The documents SASO asks for (team-confirmed, C62). C65 added the last three, and the President
// now uploads each one (PDF, JPG or PNG) instead of bringing paper.
const ITEMS = [
  ['constitution', 'Constitution and by-laws'],
  ['officer_list', 'List of officers for the school year'],
  ['member_list', 'List of members'],
  ['adviser_letter', "Adviser's letter of acceptance"],
  ['action_plan', 'Plan of activities for the school year'],
  ['financial_statement', "Previous year's financial statement"],
  ['org_structure', 'Organizational structure (chart)'],
  ['assembly_minutes', 'Minutes of the last general assembly'],
  ['accomplishment_report', "Previous year's annual accomplishment report"]
];

// A document whose valid_until is within this many days shows "Expires soon" (C65)
const EXPIRING_DAYS = 30;
const ITEM_KEYS = ITEMS.map(([key]) => key);

const COLUMNS = `a.id, a.org_id, a.school_year, a.status, a.org_remarks, a.saso_remarks, a.submitted_at,
  a.decided_at, a.updated_at, o.name AS org_name, o.acronym AS org_acronym, o.status AS org_status,
  a.submitted_by, CONCAT(s.first_name, ' ', s.last_name) AS submitter_name,
  CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name,
  CONCAT(d.first_name, ' ', d.last_name) AS decider_name,
  (SELECT COUNT(*) FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 1) AS received_count`;
const FROM = `FROM accreditations a
  JOIN organizations o ON o.id = a.org_id
  LEFT JOIN users s ON s.id = a.submitted_by
  LEFT JOIN users r ON r.id = a.reviewed_by
  LEFT JOIN users d ON d.id = a.decided_by`;

// One line's state, in words for the pages (never colour alone):
//   missing (no file) / expired / accepted (SASO ticked it) / uploaded (waiting for SASO); plus expiresSoon
async function listItems(accreditationId) {
  const [rows] = await pool.query(
    `SELECT i.item_key, i.is_received, i.received_at, CONCAT(u.first_name, ' ', u.last_name) AS receiver_name,
            i.file_name, i.file_type, i.uploaded_at, DATE_FORMAT(i.valid_until, '%Y-%m-%d') AS valid_until,
            (i.valid_until IS NOT NULL AND i.valid_until < CURDATE()) AS is_expired,
            (i.valid_until IS NOT NULL AND i.valid_until >= CURDATE()
              AND i.valid_until <= CURDATE() + INTERVAL ? DAY) AS expires_soon
     FROM accreditation_items i LEFT JOIN users u ON u.id = i.received_by
     WHERE i.accreditation_id = ?`,
    [EXPIRING_DAYS, accreditationId]
  );
  // In the order of ITEMS, with the label
  return ITEMS.map(([key, label]) => {
    const row = rows.find((r) => r.item_key === key) || {};
    const hasFile = Boolean(row.file_name);
    const expired = Number(row.is_expired) === 1;
    let state = 'missing';
    if (hasFile) state = expired ? 'expired' : (row.is_received === 1 ? 'accepted' : 'uploaded');
    return {
      key, label, state, hasFile,
      is_received: row.is_received === 1,
      received_at: row.received_at || null,
      receiver_name: row.receiver_name || null,
      file_type: row.file_type || null,
      uploaded_at: row.uploaded_at || null,
      valid_until: row.valid_until || null,
      expiresSoon: Number(row.expires_soon) === 1
    };
  });
}

// An application made before C65 added items has no row for them: add the missing rows (empty)
async function ensureItems(accreditationId) {
  for (const key of ITEM_KEYS) {
    await pool.query('INSERT IGNORE INTO accreditation_items (accreditation_id, item_key) VALUES (?, ?)', [accreditationId, key]);
  }
}

// ---------- Uploaded documents (C65) ----------
// The President attaches (or replaces) one document, only while the application is a draft or was
// returned, and only for their own organization. Replacing a file clears SASO's tick on that line.
// Returns { changed, oldFile } so the route can delete the replaced file from disk.
async function attachFile(orgId, accreditationId, itemKey, file, userId) {
  const [old] = await pool.query(
    `SELECT i.file_name FROM accreditation_items i JOIN accreditations a ON a.id = i.accreditation_id
     WHERE i.accreditation_id = ? AND i.item_key = ? AND a.org_id = ?`,
    [accreditationId, itemKey, orgId]
  );
  const [result] = await pool.query(
    `UPDATE accreditation_items i JOIN accreditations a ON a.id = i.accreditation_id
     SET i.file_name = ?, i.file_type = ?, i.valid_until = ?, i.uploaded_by = ?, i.uploaded_at = NOW(),
         i.is_received = 0, i.received_by = NULL, i.received_at = NULL
     WHERE i.accreditation_id = ? AND i.item_key = ? AND a.org_id = ?
       AND a.status IN ('draft', 'returned') AND ${notClosed('a')}`,
    [file.fileName, file.fileType, file.validUntil, userId, accreditationId, itemKey, orgId]
  );
  return { changed: result.affectedRows, oldFile: old[0] ? old[0].file_name : null };
}

// The stored file of one line. orgId limits it to that organization (the President); null = SASO.
async function findFile(accreditationId, itemKey, orgId = null) {
  const params = [accreditationId, itemKey];
  let orgCheck = '';
  if (orgId !== null) {
    orgCheck = 'AND a.org_id = ?';
    params.push(orgId);
  }
  const [rows] = await pool.query(
    `SELECT i.file_name, i.file_type, o.acronym AS org_acronym, a.school_year, a.status
     FROM accreditation_items i JOIN accreditations a ON a.id = i.accreditation_id JOIN organizations o ON o.id = a.org_id
     WHERE i.accreditation_id = ? AND i.item_key = ? AND i.file_name IS NOT NULL ${orgCheck}`,
    params
  );
  return rows[0] || null;
}

// ---------- Deadline per school year (C65) ----------
async function findDeadline(schoolYear) {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date, DATEDIFF(due_date, CURDATE()) AS days_left
     FROM accreditation_deadlines WHERE school_year = ?`,
    [schoolYear]
  );
  return rows[0] || null;
}

async function setDeadline(schoolYear, dueDate, userId) {
  await pool.query(
    `INSERT INTO accreditation_deadlines (school_year, due_date, set_by) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE due_date = VALUES(due_date), set_by = VALUES(set_by)`,
    [schoolYear, dueDate, userId]
  );
}

// ---------- Accreditation tracker (C65): every public organization, this school year ----------
// Counts per organization; an organization without an application this year has all counts 0.
async function tracker(schoolYear, publicStatuses) {
  const [rows] = await pool.query(
    `SELECT o.id AS org_id, o.name, o.acronym, o.status AS org_status,
            a.id AS accreditation_id, a.status,
            COALESCE(SUM(i.file_name IS NOT NULL), 0) AS uploaded,
            COALESCE(SUM(i.is_received = 1), 0) AS accepted,
            COALESCE(SUM(i.valid_until < CURDATE()), 0) AS expired,
            COALESCE(SUM(i.valid_until >= CURDATE() AND i.valid_until <= CURDATE() + INTERVAL ? DAY), 0) AS expiring
     FROM organizations o
     LEFT JOIN accreditations a ON a.org_id = o.id AND a.school_year = ?
     LEFT JOIN accreditation_items i ON i.accreditation_id = a.id
     WHERE o.status IN (?)
     GROUP BY o.id, o.name, o.acronym, o.status, a.id, a.status
     ORDER BY o.name`,
    [EXPIRING_DAYS, schoolYear, publicStatuses]
  );
  return rows.map((r) => {
    const uploaded = Number(r.uploaded);
    const row = {
      ...r,
      uploaded, accepted: Number(r.accepted), expired: Number(r.expired), expiring: Number(r.expiring),
      // An approved application is complete (older ones were checked on paper): only expiry matters then
      missing: r.status === 'approved' ? 0 : ITEMS.length - uploaded,
      total: ITEMS.length
    };
    // How many things need attention; the page lists the worst first
    row.problems = (row.status === 'approved' ? 0 : 1) + (row.missing > 0 ? 1 : 0) + (row.expired > 0 ? 1 : 0) + (row.expiring > 0 ? 1 : 0);
    return row;
  }).sort((a, b) => b.problems - a.problems || a.name.localeCompare(b.name));
}

// The missing / expired / expiring lines of every application this school year (tracker details)
async function trackerItems(schoolYear) {
  const [rows] = await pool.query(
    `SELECT a.org_id, i.item_key, i.file_name IS NOT NULL AS has_file,
            DATE_FORMAT(i.valid_until, '%Y-%m-%d') AS valid_until,
            (i.valid_until < CURDATE()) AS is_expired
     FROM accreditation_items i JOIN accreditations a ON a.id = i.accreditation_id
     WHERE a.school_year = ?
       AND ((i.file_name IS NULL AND a.status <> 'approved') OR i.valid_until <= CURDATE() + INTERVAL ? DAY)`,
    [schoolYear, EXPIRING_DAYS]
  );
  const labels = Object.fromEntries(ITEMS);
  return rows.map((r) => ({
    org_id: r.org_id,
    label: labels[r.item_key] || r.item_key,
    state: !Number(r.has_file) ? 'missing' : (Number(r.is_expired) === 1 ? 'expired' : 'expiring'),
    valid_until: r.valid_until
  }));
}

// C79: every organization that has NOT sent this school year's application (none yet, or a draft),
// with its President / Governor if it has one, so SASO sees all organizations, not only the senders
async function listNotSent(schoolYear) {
  const [rows] = await pool.query(
    `SELECT o.id, o.acronym, o.name, o.category, o.status, a.status AS application_status,
            CONCAT(u.first_name, ' ', u.last_name) AS president_name
     FROM organizations o
     LEFT JOIN accreditations a ON a.org_id = o.id AND a.school_year = ?
     LEFT JOIN org_members m ON m.org_id = o.id AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'
     LEFT JOIN users u ON u.id = m.user_id
     WHERE o.status <> 'inactive' AND (a.id IS NULL OR a.status = 'draft')
     ORDER BY o.id = 1 DESC, o.acronym`,
    [schoolYear, schoolYear]
  );
  return rows;
}

// ---------- Reminders (C65, reminders.js) ----------
// Presidents of public organizations that have not sent this year's application yet
// (none, draft or returned)
async function listDeadlineTargets(schoolYear, publicStatuses) {
  const [rows] = await pool.query(
    `SELECT m.user_id, o.acronym
     FROM organizations o
     JOIN org_members m ON m.org_id = o.id AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'
     LEFT JOIN accreditations a ON a.org_id = o.id AND a.school_year = ?
     WHERE o.status IN (?) AND (a.id IS NULL OR a.status IN ('draft', 'returned'))`,
    [schoolYear, schoolYear, publicStatuses]
  );
  return rows;
}

// Uploaded documents that expire within the given number of days (not yet expired), with the
// President who should renew them
async function listExpiringFiles(days, schoolYear) {
  const [rows] = await pool.query(
    `SELECT i.id AS item_id, i.item_key, DATE_FORMAT(i.valid_until, '%Y-%m-%d') AS valid_until, m.user_id, o.acronym
     FROM accreditation_items i
     JOIN accreditations a ON a.id = i.accreditation_id
     JOIN organizations o ON o.id = a.org_id
     JOIN org_members m ON m.org_id = o.id AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'
     WHERE i.file_name IS NOT NULL AND i.valid_until >= CURDATE() AND i.valid_until <= CURDATE() + INTERVAL ? DAY`,
    [schoolYear, days]
  );
  const labels = Object.fromEntries(ITEMS);
  return rows.map((r) => ({ ...r, label: labels[r.item_key] || r.item_key }));
}

// Records that a reminder went out. Returns false when it was already sent (UNIQUE), so the
// caller sends nothing a second time.
async function logReminder(kind, ref, userId) {
  const [result] = await pool.query('INSERT IGNORE INTO reminder_log (kind, ref, user_id) VALUES (?, ?, ?)', [kind, ref, userId]);
  return result.affectedRows === 1;
}

// ---------- Organization President (always inside one organization) ----------
// C88a (Student Handbook: only accredited organizations hold activities): may this organization send
// activity proposals to SASO this school year? The SSC (id 1) is the student government, not an
// accredited club, so it always may (same rule as cancelApproval, C78).
async function isAccredited(orgId, schoolYear) {
  if (orgId === 1) return true;
  const [rows] = await pool.query(
    "SELECT id FROM accreditations WHERE org_id = ? AND school_year = ? AND status = 'approved'",
    [orgId, schoolYear]
  );
  return rows.length > 0;
}

async function findForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.org_id = ? AND a.school_year = ?`, [orgId, schoolYear]);
  return rows[0] || null;
}

// Earlier school years, for the history list
async function listForOrg(orgId) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.org_id = ? ORDER BY a.school_year DESC`, [orgId]);
  return rows;
}

// Creates this year's application with its checklist, in one transaction.
// UNIQUE (org_id, school_year): a second one is refused (the route catches ER_DUP_ENTRY).
async function create(orgId, schoolYear) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      "INSERT INTO accreditations (org_id, school_year, status) VALUES (?, ?, 'draft')",
      [orgId, schoolYear]
    );
    for (const key of ITEM_KEYS) {
      await conn.query('INSERT INTO accreditation_items (accreditation_id, item_key) VALUES (?, ?)', [result.insertId, key]);
    }
    await conn.commit();
    return result.insertId;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// draft / returned -> submitted. The remarks are what the organization tells SASO.
// C65: only when every document is uploaded and none has expired.
async function submit(orgId, id, userId, orgRemarks) {
  const [result] = await pool.query(
    `UPDATE accreditations
     SET status = 'submitted', org_remarks = ?, submitted_by = ?, submitted_at = NOW()
     WHERE id = ? AND org_id = ? AND status IN ('draft', 'returned') AND ${notClosed('accreditations')}
       AND NOT EXISTS (SELECT 1 FROM accreditation_items i WHERE i.accreditation_id = accreditations.id
                       AND (i.file_name IS NULL OR i.valid_until < CURDATE()))`,
    [orgRemarks, userId, id, orgId]
  );
  return result.affectedRows;
}

// C77: submitted -> draft. The organization takes its application back to add or change files, but
// only BEFORE a SASO moderator starts reviewing it (status 'submitted', checked in the WHERE).
async function withdraw(orgId, id) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'draft', submitted_by = NULL, submitted_at = NULL
     WHERE id = ? AND org_id = ? AND status = 'submitted' AND ${notClosed('accreditations')}`,
    [id, orgId]
  );
  return result.affectedRows;
}

// ---------- SASO (every organization) ----------
async function listForSaso(status) {
  const params = [];
  let where = '';
  if (status) {
    where = 'WHERE a.status = ?';
    params.push(status);
  } else {
    where = "WHERE a.status <> 'draft'";   // a draft is not sent yet: SASO does not see it
  }
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM} ${where}
     ORDER BY FIELD(a.status, 'submitted', 'under_review', 'returned', 'approved', 'rejected'), a.submitted_at`,
    params
  );
  return rows;
}

async function findForSaso(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE a.id = ? AND a.status <> 'draft'`, [id]);
  return rows[0] || null;
}

// submitted -> under_review (moderator)
async function startReview(id, moderatorId) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'under_review', reviewed_by = ? WHERE id = ? AND status = 'submitted' AND ${notClosed('accreditations')}`,
    [moderatorId, id]
  );
  return result.affectedRows;
}

// Tick or untick one checklist line, only while the application is under review.
// C65: "received" now means the uploaded file was checked and accepted, so a line without a file cannot be ticked.
// A line that is already in that state is not touched, so its "received on" date is kept.
async function setReceived(id, itemKey, received, moderatorId) {
  const [result] = await pool.query(
    `UPDATE accreditation_items i
     JOIN accreditations a ON a.id = i.accreditation_id
     SET i.is_received = ?, i.received_by = ?, i.received_at = IF(? = 1, NOW(), NULL)
     WHERE i.accreditation_id = ? AND i.item_key = ? AND a.status = 'under_review' AND i.is_received <> ? AND ${notClosed('a')}
       AND (? = 0 OR i.file_name IS NOT NULL)`,
    [received ? 1 : 0, received ? moderatorId : null, received ? 1 : 0, id, itemKey, received ? 1 : 0, received ? 1 : 0]
  );
  return result.affectedRows;
}

// under_review -> returned with remarks (moderator or admin)
async function returnToOrg(id, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'returned', saso_remarks = ?, reviewed_by = ?
     WHERE id = ? AND status = 'under_review' AND ${notClosed('accreditations')}`,
    [remarks, userId, id]
  );
  return result.affectedRows;
}

// under_review -> approved (admin), only when EVERY document was received and none has expired (C65).
// The organization becomes active in the same transaction (a pending or probation one too).
async function approve(id, adminId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `UPDATE accreditations a
       SET a.status = 'approved', a.decided_by = ?, a.decided_at = NOW(), a.saso_remarks = NULL
       WHERE a.id = ? AND a.status = 'under_review' AND ${notClosed('a')}
         AND NOT EXISTS (SELECT 1 FROM accreditation_items x WHERE x.accreditation_id = a.id AND x.valid_until < CURDATE())
         AND NOT EXISTS (SELECT 1 FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 0)`,
      [adminId, id]
    );
    if (result.affectedRows === 1) {
      await conn.query(
        "UPDATE organizations o JOIN accreditations a ON a.org_id = o.id SET o.status = 'active' WHERE a.id = ?",
        [id]
      );
    }
    await conn.commit();
    return result.affectedRows;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// under_review -> rejected with remarks (admin). The organization's status is not changed here:
// the SASO admin sets it on the registry page.
// C78: the SASO head cancels an APPROVED accreditation, with the reason. The application goes back
// to the organization as 'returned' (they fix it and send it again), and the organization is no longer
// accredited: 'pending' again, hidden from the public directory, until SASO approves again.
// The SSC (id 1) runs the campus services, so its own status never changes here (C29).
// One transaction: the two changes happen together or not at all.
async function cancelApproval(id, adminId, remarks) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `UPDATE accreditations SET status = 'returned', saso_remarks = ?, decided_by = ?, decided_at = NOW()
       WHERE id = ? AND status = 'approved' AND ${notClosed('accreditations')}`,
      [remarks, adminId, id]
    );
    if (result.affectedRows === 1) {
      await conn.query(
        `UPDATE organizations o JOIN accreditations a ON a.org_id = o.id
         SET o.status = 'pending', o.status_changed_at = NOW()
         WHERE a.id = ? AND o.id <> 1 AND o.status IN ('active', 'probation')`,
        [id]
      );
    }
    await conn.commit();
    return result.affectedRows;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function reject(id, adminId, remarks) {
  const [result] = await pool.query(
    `UPDATE accreditations SET status = 'rejected', decided_by = ?, decided_at = NOW(), saso_remarks = ?
     WHERE id = ? AND status = 'under_review' AND ${notClosed('accreditations')}`,
    [adminId, remarks, id]
  );
  return result.affectedRows;
}

module.exports = {
  isAccredited,
  ITEMS, ITEM_KEYS, EXPIRING_DAYS, listItems, ensureItems, findForOrg, listForOrg, create, submit,
  withdraw, cancelApproval, listNotSent,
  listForSaso, findForSaso, startReview, setReceived, returnToOrg, approve, reject,
  attachFile, findFile, findDeadline, setDeadline, tracker, trackerItems,
  listDeadlineTargets, listExpiringFiles, logReminder
};
