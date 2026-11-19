// All SQL for the users table.
// users.role is the SYSTEM role only (student, saso_moderator, saso_admin, superadmin, C32).
// Officer positions are per organization: see orgMemberModel.js.
const pool = require('../db');

const SYSTEM_ROLES = ['student', 'saso_moderator', 'saso_admin', 'superadmin'];
const SASO_ROLES = ['saso_moderator', 'saso_admin'];

// Used on every request to load the logged-in user (never returns the password hash).
// A locked or deactivated account (is_active = 0) is not loaded, so it is logged out at once.
async function findById(id) {
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, role, created_at
     FROM users WHERE id = ? AND is_active = 1`,
    [id]
  );
  return rows[0] || null;
}

// Used by login: this is the only query that reads password_hash
async function findByEmailForLogin(email) {
  const [rows] = await pool.query(
    'SELECT id, password_hash, is_active FROM users WHERE email = ?',
    [email]
  );
  return rows[0] || null;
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
    `INSERT INTO users (student_no, first_name, last_name, email, password_hash, privacy_consent_at)
     VALUES (?, ?, ?, ?, ?, NOW())`,
    [user.studentNo, user.firstName, user.lastName, user.email, user.passwordHash]
  );
  return result.insertId;
}

// Walk-in loans: the custodian finds the borrower by student number (C19)
async function findByStudentNo(studentNo) {
  const [rows] = await pool.query(
    'SELECT id, student_no, first_name, last_name FROM users WHERE student_no = ? AND is_active = 1',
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

// Name and e-mail for a notification (C37). Locked accounts get no mail.
async function findContact(id) {
  const [rows] = await pool.query('SELECT first_name, email FROM users WHERE id = ? AND is_active = 1', [id]);
  return rows[0] || null;
}

// ---------- Superadmin: account management (C32, FR-SU-01..05) ----------
// Office accounts (SASO staff and system administrators), locked ones too
async function listStaff() {
  const [rows] = await pool.query(
    `SELECT id, first_name, last_name, email, role, is_active, created_at
     FROM users WHERE role <> 'student'
     ORDER BY FIELD(role, 'superadmin', 'saso_admin', 'saso_moderator'), last_name, first_name`
  );
  return rows;
}

// Find any account by name, e-mail or student number (to lock or unlock it). The search text is a
// placeholder value, never part of the SQL.
async function search(text) {
  const like = `%${text}%`;
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, email, role, is_active
     FROM users
     WHERE CONCAT(first_name, ' ', last_name) LIKE ? OR email LIKE ? OR student_no LIKE ?
     ORDER BY last_name, first_name LIMIT 50`,
    [like, like, like]
  );
  return rows;
}

// Any account, locked ones too (findById above skips locked accounts)
async function findAnyById(id) {
  const [rows] = await pool.query(
    'SELECT id, student_no, first_name, last_name, email, role, is_active FROM users WHERE id = ?',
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

async function setActive(id, active) {
  const [result] = await pool.query(
    `UPDATE users SET is_active = ? WHERE id = ? AND (? = 1 OR ${NOT_LAST_SUPERADMIN})`,
    [active ? 1 : 0, id, active ? 1 : 0]
  );
  return result.affectedRows;
}

module.exports = {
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
  findByStudentNo,
  findPasswordHash,
  findByEmailForLogin,
  findDuplicate,
  create
};
