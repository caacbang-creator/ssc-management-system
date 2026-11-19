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

module.exports = {
  SYSTEM_ROLES,
  SASO_ROLES,
  findById,
  findByStudentNo,
  findPasswordHash,
  findByEmailForLogin,
  findDuplicate,
  create
};
