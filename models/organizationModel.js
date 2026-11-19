// All SQL for the organizations table (C28).
const pool = require('../db');

// The SSC runs the campus services (concerns, requests, items, office duty) for everyone (C29).
// The seed always creates it first, so its id is 1 (database/seed.js checks this).
const SSC_ORG_ID = 1;

const CATEGORIES = ['student_government', 'academic', 'non_academic'];
const STATUSES = ['pending', 'active', 'probation', 'inactive'];
// Only these are shown to the public; pending (not yet accredited) and inactive are hidden.
const PUBLIC_STATUSES = ['active', 'probation'];

const COLUMNS = `o.id, o.name, o.acronym, o.category, o.status, o.description,
  o.adviser_name, o.adviser_email, o.logo_path, o.created_at, o.updated_at`;

// Public directory, with an optional category (already allow-listed) and name search
async function listPublic(category = '', search = '') {
  const params = [PUBLIC_STATUSES];
  let where = 'WHERE o.status IN (?)';
  if (category) {
    where += ' AND o.category = ?';
    params.push(category);
  }
  if (search) {
    // The search text is a VALUE in a placeholder, never part of the SQL
    where += ' AND (o.name LIKE ? OR o.acronym LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM organizations o ${where} ORDER BY o.id = ? DESC, o.name`,
    [...params, SSC_ORG_ID]   // the SSC first, then A-Z
  );
  return rows;
}

// One organization the public may see, or null (pending and inactive ones are hidden: 404)
async function findPublicById(id) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM organizations o WHERE o.id = ? AND o.status IN (?)`,
    [id, PUBLIC_STATUSES]
  );
  return rows[0] || null;
}

// Any status (SASO pages and the organization's own officers)
async function findById(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM organizations o WHERE o.id = ?`, [id]);
  return rows[0] || null;
}

// The short list used in drop-downs and filters
async function listPublicNames() {
  const [rows] = await pool.query(
    'SELECT id, name, acronym FROM organizations WHERE status IN (?) ORDER BY name',
    [PUBLIC_STATUSES]
  );
  return rows;
}

module.exports = {
  SSC_ORG_ID,
  CATEGORIES,
  STATUSES,
  PUBLIC_STATUSES,
  listPublic,
  findPublicById,
  findById,
  listPublicNames
};
