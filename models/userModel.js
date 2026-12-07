// All SQL for the users table.
// users.role is the SYSTEM role only (student, saso_moderator, saso_admin, superadmin, C32).
// Officer positions are per organization: see orgMemberModel.js.
const pool = require('../db');

const SYSTEM_ROLES = ['student', 'saso_moderator', 'saso_admin', 'superadmin'];
const SASO_ROLES = ['saso_moderator', 'saso_admin'];

// What the login steps need (C92). Never shown on a page; the hash is only compared with bcrypt.
const LOGIN_COLUMNS = `id, email, first_name, student_no, password_hash, is_active, email_verified_at,
  (login_bypass_until IS NOT NULL AND login_bypass_until > NOW()) AS can_skip_code, two_factor`;

// Used on every request to load the logged-in user (never returns the password hash).
// A locked or deactivated account (is_active = 0) is not loaded, so it is logged out at once.
async function findById(id) {
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, role, college, program, year_level, section, two_factor,
            photo_path, created_at
     FROM users WHERE id = ? AND is_active = 1`,
    [id]
  );
  return rows[0] || null;
}

// C98: marks the DAGITAB story page as shown. True only the first time (the UPDATE changes one row), so a
// first login is detected and recorded in one step, even if two logins happen at once.
async function markWelcomed(id) {
  const [result] = await pool.query('UPDATE users SET welcome_seen_at = NOW() WHERE id = ? AND welcome_seen_at IS NULL', [id]);
  return result.affectedRows === 1;
}

// Used by login: this is the only query that reads password_hash
async function findByEmailForLogin(email) {
  const [rows] = await pool.query(
    `SELECT ${LOGIN_COLUMNS} FROM users WHERE email = ?`,
    [email]
  );
  return rows[0] || null;
}

// C92: the same, by id (the code page and registration already know who it is)
async function findForLogin(id) {
  const [rows] = await pool.query(`SELECT ${LOGIN_COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0] || null;
}

// C92 item 1: the first code entered proves the mailbox is theirs (only set once)
async function markEmailVerified(id) {
  await pool.query('UPDATE users SET email_verified_at = NOW() WHERE id = ? AND email_verified_at IS NULL', [id]);
}

// C92: the superadmin lets one account sign in without the e-mailed code for a while (e-mail failing)
async function allowLoginWithoutCode(id, minutes) {
  const [result] = await pool.query(
    'UPDATE users SET login_bypass_until = NOW() + INTERVAL ? MINUTE WHERE id = ? AND is_active = 1',
    [minutes, id]
  );
  return result.affectedRows;
}

// C92a: turn ON the e-mailed code for one's own account (there is no way to turn it off)
async function enableTwoFactor(id) {
  const [result] = await pool.query('UPDATE users SET two_factor = 1 WHERE id = ? AND two_factor = 0', [id]);
  return result.affectedRows;
}

// C107: the system administrator turns two-step off (e.g. the person lost access to their mailbox).
// Any unused "sign in once without a code" allowance goes too, since it no longer means anything.
async function disableTwoFactor(id) {
  const [result] = await pool.query(
    'UPDATE users SET two_factor = 0, login_bypass_until = NULL WHERE id = ? AND two_factor = 1 AND deleted_at IS NULL',
    [id]
  );
  return result.affectedRows;
}

// Used once: 1 when the allowance was still valid (and is now cleared), 0 otherwise
async function useLoginBypass(id) {
  const [result] = await pool.query(
    'UPDATE users SET login_bypass_until = NULL WHERE id = ? AND login_bypass_until > NOW()',
    [id]
  );
  return result.affectedRows;
}

// Used by registration to give a clear "already registered" message
async function findDuplicate(studentNo, email) {
  const [rows] = await pool.query(
    'SELECT student_no, email FROM users WHERE student_no = ? OR email = ?',
    [studentNo, email]
  );
  return rows;
}

// Students register themselves (C10). privacy_consent_at records when they accepted the notice.
async function create(user) {
  const [result] = await pool.query(
    `INSERT INTO users (student_no, first_name, last_name, email, password_hash, college, program, year_level, section, privacy_consent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [user.studentNo, user.firstName, user.lastName, user.email, user.passwordHash,
      user.college, user.program, user.yearLevel, user.section]
  );
  return result.insertId;
}

// Settings (C75, C106): a student changes their own NAME only. Only id = ? (their own row). School details are
// set at sign-up and changed only by SASO or the superadmin (orgMemberModel.changeSchoolDetails).
async function updateName(userId, firstName, lastName) {
  const [result] = await pool.query(
    "UPDATE users SET first_name = ?, last_name = ? WHERE id = ? AND role = 'student'",
    [firstName, lastName, userId]
  );
  return result.affectedRows;
}

// C112: the profile picture ('/uploads/avatars/...') or NULL to go back to initials. Returns the old path,
// so the route can delete the old file.
async function setPhoto(userId, photoPath) {
  const [rows] = await pool.query('SELECT photo_path FROM users WHERE id = ?', [userId]);
  if (rows.length === 0) return undefined;
  await pool.query('UPDATE users SET photo_path = ? WHERE id = ?', [photoPath, userId]);
  return rows[0].photo_path;
}

// C112: when the superadmin deletes a held profile picture, the account goes back to initials
async function clearPhotoByPath(photoPath) {
  await pool.query('UPDATE users SET photo_path = NULL WHERE photo_path = ?', [photoPath]);
}

// C112: who is told when an upload is held or reported
async function listActiveSuperadmins() {
  const [rows] = await pool.query("SELECT id FROM users WHERE role = 'superadmin' AND is_active = 1 AND deleted_at IS NULL");
  return rows;
}

// C106: one student account for SASO's Students page (only students, never office accounts or erased ones)
async function findStudentForSaso(id) {
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, college, program, year_level, section, is_active
     FROM users WHERE id = ? AND role = 'student' AND deleted_at IS NULL`,
    [id]
  );
  return rows[0] || null;
}

// C106: SASO's Students page search: by student number or name (up to 20)
async function searchStudents(text) {
  const like = `%${text}%`;
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, college, program, year_level, section
     FROM users WHERE role = 'student' AND deleted_at IS NULL
       AND (student_no LIKE ? OR CONCAT(first_name, ' ', last_name) LIKE ?)
     ORDER BY last_name, first_name LIMIT 20`,
    [like, like]
  );
  return rows;
}

// Walk-in loans: the custodian finds the borrower by student number (C19)
async function findByStudentNo(studentNo) {
  const [rows] = await pool.query(
    'SELECT id, student_no, first_name, last_name, college FROM users WHERE student_no = ? AND is_active = 1',
    [studentNo]
  );
  return rows[0] || null;
}

// Office Time In asks for the password again. Like findByEmailForLogin, this reads the hash
// only to compare it with bcrypt; the hash never leaves the route.
async function findPasswordHash(id) {
  const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [id]);
  return rows[0] ? rows[0].password_hash : null;
}

// "My data" (FR-PRV-02, RA 10173 right of access): everything stored about ONE user, read only by
// user_id = ?. Never the password hash. Anonymous concerns have user_id NULL, so they are not
// linked to anyone and are not included.
async function exportOwnData(userId) {
  const q = async (sql) => (await pool.query(sql, [userId]))[0];
  const [profile] = await q(
    `SELECT student_no, first_name, last_name, email, role, college, program, year_level, section, privacy_consent_at,
            email_verified_at, created_at
     FROM users WHERE id = ?`
  );
  return {
    exported_at: new Date().toISOString(),
    profile,
    memberships: await q(
      `SELECT o.name AS organization, m.school_year, m.position, m.status, m.created_at, m.decided_at
       FROM org_members m JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = ? ORDER BY m.school_year DESC, o.name`
    ),
    event_registrations: await q(
      `SELECT e.title AS event, e.event_date, r.registered_at
       FROM event_registrations r JOIN events e ON e.id = r.event_id
       WHERE r.user_id = ? ORDER BY e.event_date DESC`
    ),
    concerns: await q(
      `SELECT reference_no, category, subject, message, status, response, responded_at, created_at
       FROM concerns WHERE user_id = ? ORDER BY created_at DESC`
    ),
    service_requests: await q(
      `SELECT reference_no, type, purpose, preferred_date, preferred_time, quantity, return_date,
              status, remarks, created_at
       FROM transactions WHERE user_id = ? ORDER BY created_at DESC`
    ),
    item_loans: await q(
      `SELECT i.name AS item, l.quantity, l.released_at, l.due_date, l.returned_at, l.return_condition
       FROM item_loans l JOIN items i ON i.id = l.item_id
       WHERE l.borrower_id = ? ORDER BY l.released_at DESC`
    ),
    // C92: the browsers this account signed in with (only a label; the cookie id is stored as a hash)
    sign_in_devices: await q(
      'SELECT label, first_seen_at, last_seen_at FROM user_devices WHERE user_id = ? ORDER BY last_seen_at DESC'
    ),
    office_duty_logs: await q(
      `SELECT log_type, log_date, time_in, time_out, is_late
       FROM office_logs WHERE user_id = ? ORDER BY log_date DESC`
    )
  };
}

// Change password (FR-ACC-01): the route has already checked the current password with bcrypt
async function setPassword(id, passwordHash) {
  const [result] = await pool.query('UPDATE users SET password_hash = ? WHERE id = ? AND is_active = 1', [passwordHash, id]);
  return result.affectedRows;
}

// Name and e-mail for a notification (C37). Locked accounts get no mail.
async function findContact(id) {
  const [rows] = await pool.query('SELECT first_name, email FROM users WHERE id = ? AND is_active = 1', [id]);
  return rows[0] || null;
}

// ---------- Superadmin: account management (C32, FR-SU-01..05) ----------
// Office accounts (SASO staff and system administrators), locked ones too
async function listStaff() {
  const [rows] = await pool.query(
    `SELECT id, first_name, last_name, email, role, is_active, created_at, email_verified_at, two_factor,
            (login_bypass_until IS NOT NULL AND login_bypass_until > NOW()) AS can_skip_code
     FROM users WHERE role <> 'student' AND deleted_at IS NULL
     ORDER BY FIELD(role, 'superadmin', 'saso_admin', 'saso_moderator'), last_name, first_name`
  );
  return rows;
}

// Find any account by name, e-mail or student number (to lock or unlock it). The search text is a
// placeholder value, never part of the SQL.
async function search(text) {
  const like = `%${text}%`;
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, role, is_active, email_verified_at, two_factor,
            (login_bypass_until IS NOT NULL AND login_bypass_until > NOW()) AS can_skip_code
     FROM users
     WHERE (CONCAT(first_name, ' ', last_name) LIKE ? OR email LIKE ? OR student_no LIKE ?) AND deleted_at IS NULL
     ORDER BY last_name, first_name LIMIT 50`,
    [like, like, like]
  );
  return rows;
}

// Any account, locked ones too (findById above skips locked accounts)
async function findAnyById(id) {
  const [rows] = await pool.query(
    'SELECT id, student_no, first_name, last_name, email, role, is_active, deleted_at FROM users WHERE id = ?',
    [id]
  );
  return rows[0] || null;
}

// An office account has no student number; the superadmin sets the first password
async function createStaff(user) {
  const [result] = await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, privacy_consent_at)
     VALUES (?, ?, ?, ?, ?, NOW())`,
    [user.firstName, user.lastName, user.email, user.passwordHash, user.role]
  );
  return result.insertId;
}

async function emailExists(email) {
  const [rows] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  return rows.length > 0;
}

// The last active superadmin can never be locked or lose the role: the system would have no administrator.
// Both updates below check this INSIDE the SQL, so two administrators acting at once cannot both succeed.
const NOT_LAST_SUPERADMIN = `(role <> 'superadmin' OR
  (SELECT n FROM (SELECT COUNT(*) AS n FROM users WHERE role = 'superadmin' AND is_active = 1) AS c) > 1)`;

// Only office roles can be changed here; a student account stays a student (positions are per organization)
async function setStaffRole(id, role) {
  const [result] = await pool.query(
    `UPDATE users SET role = ? WHERE id = ? AND role <> 'student' AND (? = 'superadmin' OR ${NOT_LAST_SUPERADMIN})`,
    [role, id, role]
  );
  return result.affectedRows;
}

// C79: the superadmin's student list (newest first), so a student can be locked without searching
async function listStudents(limit) {
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, role, is_active, college, email_verified_at, two_factor,
            (login_bypass_until IS NOT NULL AND login_bypass_until > NOW()) AS can_skip_code
     FROM users WHERE role = 'student' AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?`,
    [limit]
  );
  return rows;
}

async function setActive(id, active) {
  const [result] = await pool.query(
    `UPDATE users SET is_active = ? WHERE id = ? AND deleted_at IS NULL AND (? = 1 OR ${NOT_LAST_SUPERADMIN})`,
    [active ? 1 : 0, id, active ? 1 : 0]
  );
  return result.affectedRows;
}

// C89a: every active SASO staff account (moderators and the head), to tell them about an incident
async function listSasoStaffIds() {
  const [rows] = await pool.query('SELECT id FROM users WHERE role IN (?) AND is_active = 1', [SASO_ROLES]);
  return rows.map((r) => r.id);
}

// C100: the superadmin corrects an account's name, e-mail and (students only) student number.
// MySQL runs the SET list left to right, so email_verified_at is checked BEFORE the e-mail changes:
// a new address shows "e-mail not confirmed yet" until the person's next sign-in code confirms it.
async function updateAccount(id, account) {
  const [result] = await pool.query(
    `UPDATE users
     SET email_verified_at = IF(email = ?, email_verified_at, NULL),
         first_name = ?, last_name = ?, email = ?, student_no = ?
     WHERE id = ?`,
    [account.email, account.firstName, account.lastName, account.email, account.studentNo, id]
  );
  return result.affectedRows;
}

// Is this e-mail or student number already used by ANOTHER account?
async function findOtherWith(id, email, studentNo) {
  const [rows] = await pool.query(
    'SELECT id, email, student_no FROM users WHERE id <> ? AND (email = ? OR (student_no IS NOT NULL AND student_no = ?))',
    [id, email, studentNo]
  );
  return rows;
}

// C100: an account may be deleted only while it is UNUSED. These rows are the person's own housekeeping
// and go with the account (CASCADE, or SET NULL for the audit log's actor): nothing anyone else relies on.
const DELETE_WITH_ACCOUNT = ['user_devices', 'notifications', 'password_resets', 'reminder_log', 'audit_log'];

// Every other table that points to users.id is read from MySQL's own catalogue (information_schema), so a
// table added later is checked too. DEFENSE NOTE: the table and column names come from the database
// catalogue, never from the user; the user's id is still a ? placeholder.
async function deleteBlockers(id, conn = pool) {
  const [refs] = await conn.query(
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
     WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'users' AND REFERENCED_COLUMN_NAME = 'id'
     ORDER BY TABLE_NAME, COLUMN_NAME`
  );
  const blockers = [];
  for (const { t, c } of refs) {
    if (DELETE_WITH_ACCOUNT.includes(t)) continue;
    // C105: being INVITED is not use (the rows go with the account: ON DELETE CASCADE); sending one is
    if (t === 'org_invitations' && c === 'user_id') continue;
    let sql = `SELECT COUNT(*) AS n FROM \`${t}\` WHERE \`${c}\` = ?`;
    // Every student is placed in their councils at registration (C93e): a plain membership is not "use"
    if (t === 'org_members' && c === 'user_id') sql += " AND NOT (position = 'member' AND requested_position IS NULL)";
    const [[row]] = await conn.query(sql, [id]);
    if (row.n > 0) blockers.push({ table: t, count: Number(row.n) });
  }
  return blockers;
}

// C100 / C102: delete an account, in one transaction. Locking the user's row first (FOR UPDATE) stops
// anyone adding a record that points to it between the check and the change.
//  - UNUSED (no records): the row is removed for good ('deleted').
//  - WITH RECORDS: the account is ERASED ('erased'). A real DELETE would have to remove other people's
//    history too (concerns and transactions are never deleted; authors and approvers are RESTRICT), so the row
//    stays only as an anchor for those records: the login and every personal detail are wiped, it is shown as
//    "Deleted account", it can never sign in, be unlocked or be edited again. Its personal leftovers go
//    (notifications, devices, password resets, reminders) and its memberships of THIS school year end, so no
//    organization keeps a ghost officer; earlier years stay as history.
// unusableHash: a bcrypt hash of random bytes nobody knows (made in the route). schoolYear: e.g. '2026-2027'.
// Returns 'deleted', 'erased', 'not_found' or 'last_superadmin'.
async function deleteAccount(id, { unusableHash, schoolYear }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[user]] = await conn.query('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!user) {
      await conn.rollback();
      return 'not_found';
    }
    const unused = (await deleteBlockers(id, conn)).length === 0;
    const [result] = unused
      ? await conn.query(`DELETE FROM users WHERE id = ? AND ${NOT_LAST_SUPERADMIN}`, [id])
      : await conn.query(
        `UPDATE users
         SET first_name = 'Deleted', last_name = 'account', email = CONCAT('deleted-', id, '@deleted.invalid'),
             student_no = NULL, password_hash = ?, is_active = 0, privacy_consent_at = NULL,
             college = NULL, program = NULL, year_level = NULL, section = NULL, photo_path = NULL,
             email_verified_at = NULL, login_bypass_until = NULL, welcome_seen_at = NULL, deleted_at = NOW()
         WHERE id = ? AND ${NOT_LAST_SUPERADMIN}`,
        [unusableHash, id]
      );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return 'last_superadmin';
    }
    if (!unused) {
      for (const table of ['notifications', 'user_devices', 'password_resets', 'reminder_log']) {
        await conn.query(`DELETE FROM ${table} WHERE user_id = ?`, [id]);
      }
      await conn.query("DELETE FROM org_members WHERE user_id = ? AND school_year = ? AND status IN ('pending', 'active')", [id, schoolYear]);
      await conn.query("UPDATE org_invitations SET status = 'cancelled', decided_at = NOW() WHERE user_id = ? AND status = 'pending'", [id]);
    }
    await conn.commit();
    return unused ? 'deleted' : 'erased';
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  setPhoto,
  clearPhotoByPath,
  listActiveSuperadmins,
  updateAccount,
  findOtherWith,
  deleteBlockers,
  deleteAccount,
  markWelcomed,
  listSasoStaffIds,
  updateName,
  findStudentForSaso,
  searchStudents,
  listStudents,
  SYSTEM_ROLES,
  SASO_ROLES,
  listStaff,
  search,
  findAnyById,
  createStaff,
  emailExists,
  setStaffRole,
  setActive,
  findById,
  findContact,
  setPassword,
  exportOwnData,
  findByStudentNo,
  findPasswordHash,
  findByEmailForLogin,
  findForLogin,
  markEmailVerified,
  allowLoginWithoutCode,
  useLoginBypass,
  enableTwoFactor,
  disableTwoFactor,
  findDuplicate,
  create
};
