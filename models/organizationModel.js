// All SQL for the organizations table (C28).
const pool = require('../db');

// The SSC runs the campus services (concerns, requests, items, office duty) for everyone (C29).
// The seed always creates it first, so its id is 1 (database/seed.js checks this).
const SSC_ORG_ID = 1;

const CATEGORIES = ['student_government', 'academic', 'non_academic'];
const STATUSES = ['pending', 'active', 'probation', 'suspended', 'inactive'];
// Only these are shown to the public; pending (not yet accredited) and inactive are hidden.
// C66: a suspended organization stays visible, but it cannot send anything new or take members.
const PUBLIC_STATUSES = ['active', 'probation', 'suspended'];

const COLUMNS = `o.id, o.name, o.acronym, o.category, o.status, o.status_reason, o.status_changed_at, o.description,
  o.adviser_name, o.adviser_email, o.logo_path, o.cover_path, o.semester_dues, o.college, o.created_at, o.updated_at`;

// C119: the public sees an organization only when its accreditation for the CURRENT school year is
// approved. The SSC is always shown (student government, exempt from accreditation: C29, C78).
// Returns the SQL condition and its two values. Required here (not at the top) because
// orgMemberModel itself requires this file.
function accreditedNow() {
  const schoolYear = require('./orgMemberModel').schoolYearOf();
  return {
    sql: `(o.id = ? OR EXISTS (SELECT 1 FROM accreditations a
            WHERE a.org_id = o.id AND a.school_year = ? AND a.status = 'approved'))`,
    params: [SSC_ORG_ID, schoolYear]
  };
}

// Public directory, with an optional category (already allow-listed) and name search
async function listPublic(category = '', search = '') {
  const accredited = accreditedNow();
  const params = [PUBLIC_STATUSES, ...accredited.params];
  let where = `WHERE o.status IN (?) AND ${accredited.sql}`;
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

// One organization the public may see, or null (pending, inactive and not accredited this school year: 404)
async function findPublicById(id) {
  const accredited = accreditedNow();
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM organizations o WHERE o.id = ? AND o.status IN (?) AND ${accredited.sql}`,
    [id, PUBLIC_STATUSES, ...accredited.params]
  );
  return rows[0] || null;
}

// Any status (SASO pages and the organization's own officers)
async function findById(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM organizations o WHERE o.id = ?`, [id]);
  return rows[0] || null;
}

// Every organization (any status), for SASO's own drop-downs (C67)
async function listAllNames() {
  const [rows] = await pool.query('SELECT id, name, acronym, status FROM organizations ORDER BY acronym');
  return rows;
}

// The short list used in public drop-downs and filters (accredited this school year, C119)
async function listPublicNames() {
  const accredited = accreditedNow();
  const [rows] = await pool.query(
    `SELECT o.id, o.name, o.acronym FROM organizations o WHERE o.status IN (?) AND ${accredited.sql} ORDER BY o.name`,
    [PUBLIC_STATUSES, ...accredited.params]
  );
  return rows;
}

// SASO's own lists (memos, elections): every organization that is not pending or inactive,
// accredited or not, because SASO must still reach the ones that have not renewed (C119)
async function listActiveNames() {
  const [rows] = await pool.query(
    'SELECT id, name, acronym FROM organizations WHERE status IN (?) ORDER BY name',
    [PUBLIC_STATUSES]
  );
  return rows;
}

// C93: each college's student council (CCS -> CCS-CSC). Registering with a department sends the
// membership request to that council. A suspended council takes no requests.
async function listCollegeCouncils() {
  const [rows] = await pool.query(
    `SELECT id, name, acronym, category, college FROM organizations
     WHERE category = 'student_government' AND college IS NOT NULL AND status IN (?) AND status <> 'suspended'
     ORDER BY college, id`,
    [PUBLIC_STATUSES]
  );
  return rows;
}

// ---------- SASO registry (C30a) ----------
// Every organization with its President and member count this school year
async function listAll(status, schoolYear) {
  const params = [schoolYear, schoolYear];
  let where = '';
  if (status) {
    where = 'WHERE o.status = ?';
    params.push(status);
  }
  const [rows] = await pool.query(
    `SELECT ${COLUMNS},
            (SELECT CONCAT(u.first_name, ' ', u.last_name) FROM org_members m JOIN users u ON u.id = m.user_id
             WHERE m.org_id = o.id AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'
             LIMIT 1) AS president_name,
            (SELECT COUNT(*) FROM org_members m
             WHERE m.org_id = o.id AND m.school_year = ? AND m.status = 'active') AS member_count
     FROM organizations o ${where}
     ORDER BY FIELD(o.status, 'pending', 'probation', 'active', 'inactive'), o.name`,
    params
  );
  return rows;
}

async function nameOrAcronymTaken(name, acronym, excludeId) {
  const [rows] = await pool.query(
    'SELECT name, acronym FROM organizations WHERE (name = ? OR acronym = ?) AND id <> ?',
    [name, acronym, excludeId || 0]
  );
  return rows;
}

// A new organization starts as 'pending' until its accreditation is approved
async function create(org) {
  const [result] = await pool.query(
    `INSERT INTO organizations (name, acronym, category, status, description, adviser_name, adviser_email, college)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [org.name, org.acronym, org.category, org.description, org.adviserName, org.adviserEmail, org.college]
  );
  return result.insertId;
}

// C75: the SASO head ties an organization to a college (NULL = open to every student)
async function setCollege(id, college) {
  const [result] = await pool.query('UPDATE organizations SET college = ? WHERE id = ?', [college, id]);
  return result.affectedRows;
}

// ---------- The organization's own profile (its President, CLAUDE.md §4a) ----------
// Only the description and the adviser: the name, acronym, category and status are SASO's.
async function updateProfile(orgId, profile) {
  const [result] = await pool.query(
    'UPDATE organizations SET description = ?, adviser_name = ?, adviser_email = ? WHERE id = ?',
    [profile.description, profile.adviserName, profile.adviserEmail, orgId]
  );
  return result.affectedRows;
}

// The directory logo (FR-DIR-01). Returns the previous path, so the route can delete that file.
async function setLogo(orgId, logoPath) {
  const [rows] = await pool.query('SELECT logo_path FROM organizations WHERE id = ?', [orgId]);
  await pool.query('UPDATE organizations SET logo_path = ? WHERE id = ?', [logoPath, orgId]);
  return rows[0] ? rows[0].logo_path : null;
}

// The SSC runs the campus services for everyone (C29), so it can never be made inactive here
// C66: the reason is kept only for a suspension (any other status clears it)
async function setStatus(id, status, reason = null) {
  const [result] = await pool.query(
    `UPDATE organizations SET status = ?, status_reason = ?, status_changed_at = NOW()
     WHERE id = ? AND NOT (id = ? AND ? = 'inactive')`,
    [status, status === 'suspended' ? reason : null, id, SSC_ORG_ID, status]
  );
  return result.affectedRows;
}

// C66: the cover photo. Returns the previous path, so the route can delete that file.
async function setCover(id, coverPath) {
  const [rows] = await pool.query('SELECT cover_path FROM organizations WHERE id = ?', [id]);
  await pool.query('UPDATE organizations SET cover_path = ? WHERE id = ?', [coverPath, id]);
  return rows[0] ? rows[0].cover_path : null;
}

// C98c: three numbers for the home banner and the DAGITAB story page. Totals only, no names.
// C121: they follow the same rule as the Organizations page (C119), so the numbers match what a visitor can see:
// organizations shown publicly (active and accredited this school year, or the SSC), students who are active
// members of one of them THIS school year, and those organizations' activities that went public.
const SHOW_NUMBERS_FROM = 100;   // student members

async function storyNumbers() {
  const accredited = accreditedNow();
  const shown = `SELECT o.id FROM organizations o WHERE o.status IN (?) AND ${accredited.sql}`;
  const shownParams = [PUBLIC_STATUSES, ...accredited.params];
  const [[row]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM (${shown}) s) AS orgs,
            (SELECT COUNT(DISTINCT m.user_id) FROM org_members m
              WHERE m.status = 'active' AND m.school_year = ? AND m.org_id IN (${shown})) AS members,
            (SELECT COUNT(*) FROM events e
              WHERE e.status IN ('published', 'completed') AND e.org_id IN (${shown})) AS events`,
    [...shownParams, require('./orgMemberModel').schoolYearOf(), ...shownParams, ...shownParams]
  );
  // C122/C126: the totals are shown only once they look like a whole college; a near-empty count makes the
  // site look unused. One rule for the home banner and the story page.
  row.show = Number(row.members) >= SHOW_NUMBERS_FROM;
  return row;
}

module.exports = {
  storyNumbers,
  SHOW_NUMBERS_FROM,
  setCollege,
  listAll,
  nameOrAcronymTaken,
  create,
  setStatus,
  setCover,
  updateProfile,
  setLogo,
  SSC_ORG_ID,
  CATEGORIES,
  STATUSES,
  PUBLIC_STATUSES,
  listPublic,
  findPublicById,
  listCollegeCouncils,
  findById,
  listPublicNames,
  listActiveNames,
  listAllNames
};
