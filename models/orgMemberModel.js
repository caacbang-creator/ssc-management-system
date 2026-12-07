// All SQL for org_members: who belongs to which organization, with which position, per school year (C28).
const pool = require('../db');
const { SSC_ORG_ID } = require('./organizationModel');

// Positions an organization President may give. 'president' is assigned only by the SASO admin
// (FR-OR-06); 'property_custodian' exists only where items are lent: the SSC and the student councils (C19, C111).
// auditor (C69): checks financial reports before the President sends them to SASO
const OFFICER_POSITIONS = ['president', 'vp_internal', 'pro', 'treasurer', 'secretary', 'property_custodian', 'auditor'];
const POSITIONS = ['member', ...OFFICER_POSITIONS];

// C74: the officer positions a student may ASK for in this organization, and that its President may
// give. Never 'president' (the SASO head assigns it); 'property_custodian' only in an organization that
// lends items (C19; C111: the SSC and every student council). category: the organization's category.
function requestablePositions(orgId, category) {
  const lends = orgId === SSC_ORG_ID || category === 'student_government';
  return OFFICER_POSITIONS.filter((p) => p !== 'president' && (p !== 'property_custodian' || lends));
}

// C81: the school year the SASO head started (models/schoolYearModel.js keeps this up to date on every
// request). null = not set: the year then changes by itself on June 1.
let activeSchoolYear = null;
function setActiveSchoolYear(schoolYear) {
  activeSchoolYear = schoolYear || null;
}

// The current school year, e.g. '2026-2027': the one the SASO head started (C81), otherwise the one
// today falls in. With a date: the school year that date falls in. A school year runs June to May,
// so July 2026 -> '2026-2027' and March 2027 -> '2026-2027'.
function schoolYearOf(date) {
  if (!date && activeSchoolYear) return activeSchoolYear;
  const d = date || new Date();
  const start = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

// The year after a school year: '2026-2027' -> '2027-2028'
function nextSchoolYear(schoolYear) {
  const start = Number(schoolYear.slice(0, 4)) + 1;
  return `${start}-${start + 1}`;
}

// Every membership of one user this school year (any status), with the organization.
// Organizations SASO made inactive are left out, so their officers lose their tools.
async function listForUser(userId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.id, m.org_id, m.position, m.requested_position, m.status, o.name AS org_name, o.acronym AS org_acronym,
            o.status AS org_status, o.status_reason AS org_status_reason, o.category AS org_category
     FROM org_members m
     JOIN organizations o ON o.id = m.org_id
     WHERE m.user_id = ? AND m.school_year = ? AND o.status <> 'inactive'
     ORDER BY m.org_id = ? DESC, o.name`,
    [userId, schoolYear, SSC_ORG_ID]
  );
  return rows;
}

// C105: signing up places the student in their college council as PENDING: its President (Governor) confirms
// they really are from that department (decide). Confirming also makes them an SSC member (alsoJoinSsc in decide).
// Officer positions are never asked for: they come only by invitation (models/invitationModel.js).
async function joinAtSignUp(orgId, userId, schoolYear) {
  await pool.query(
    `INSERT INTO org_members (org_id, user_id, school_year, position, status)
     VALUES (?, ?, ?, 'member', 'pending')`,
    [orgId, userId, schoolYear]
  );
}

// C93e: every active member of a student council (each college council and the Buhi Campus council) is
// also a member of the SSC. Called wherever a council membership becomes active; db is the pool or a
// connection inside a transaction. A row they already have in the SSC this year becomes active and keeps
// its position (UNIQUE (org_id, user_id, school_year) + ON DUPLICATE KEY UPDATE).
async function alsoJoinSsc(db, orgId, userIds, schoolYear, deciderId) {
  if (orgId === SSC_ORG_ID || userIds.length === 0) return;
  const [[org]] = await db.query('SELECT category FROM organizations WHERE id = ?', [orgId]);
  if (!org || org.category !== 'student_government') return;
  await db.query(
    `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
     SELECT ?, u.id, ?, 'member', 'active', ?, NOW() FROM users u WHERE u.id IN (?) AND u.role = 'student'
     ON DUPLICATE KEY UPDATE status = 'active'`,
    [SSC_ORG_ID, schoolYear, deciderId, userIds]
  );
}

// The organization President's member list. Every query below has org_id in its WHERE,
// so a member id from another organization matches nothing (404).
async function listForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.id, m.user_id, m.position, m.requested_position, m.status, m.created_at, m.decided_at,
            u.student_no, u.first_name, u.last_name, u.college, u.program, u.year_level, u.section
     FROM org_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.school_year = ?
     ORDER BY FIELD(m.status, 'pending', 'active', 'rejected'),
              FIELD(m.position, 'president', 'vp_internal', 'secretary', 'treasurer', 'auditor', 'pro',
                    'property_custodian', 'member'),
              u.last_name, u.first_name`,
    [orgId, schoolYear]
  );
  return rows;
}

async function findInOrg(orgId, memberId) {
  const [rows] = await pool.query(
    `SELECT m.id, m.user_id, m.position, m.status, m.school_year, u.first_name, u.last_name
     FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.id = ? AND m.org_id = ?`,
    [memberId, orgId]
  );
  return rows[0] || null;
}

// pending -> active / rejected. The current status is in the WHERE: deciding twice changes nothing.
// On approval the President's chosen position is set (C74); never 'president' (checked in the SQL too).
async function decide(orgId, memberId, status, deciderId, position = 'member') {
  const [result] = await pool.query(
    `UPDATE org_members SET status = ?, position = ?, decided_by = ?, decided_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'pending' AND ? <> 'president'`,
    [status, position, deciderId, memberId, orgId, position]
  );
  if (result.affectedRows === 1 && status === 'active') {
    const [[row]] = await pool.query('SELECT user_id, school_year FROM org_members WHERE id = ?', [memberId]);
    await alsoJoinSsc(pool, orgId, [row.user_id], row.school_year, deciderId);
  }
  return result.affectedRows;
}

// Changes an ACTIVE member's position. Neither the old nor the new position may be
// 'president' (that is the SASO admin's job), so a President cannot demote themselves by mistake.
async function setPosition(orgId, memberId, position) {
  const [result] = await pool.query(
    `UPDATE org_members SET position = ?, requested_position = NULL
     WHERE id = ? AND org_id = ? AND status = 'active' AND position <> 'president' AND ? <> 'president'`,
    [position, memberId, orgId, position]
  );
  return result.affectedRows;
}

// Removes a member from this year's roster (never the President). Earlier years are kept.
async function remove(orgId, memberId) {
  const [result] = await pool.query(
    `DELETE FROM org_members WHERE id = ? AND org_id = ? AND position <> 'president'`,
    [memberId, orgId]
  );
  return result.affectedRows;
}

// The current President of each given organization (to tell them a memo arrived, FR-MEM-01)
async function listPresidents(orgIds, schoolYear) {
  if (orgIds.length === 0) return [];
  const [rows] = await pool.query(
    `SELECT org_id, user_id FROM org_members
     WHERE org_id IN (?) AND school_year = ? AND position = 'president' AND status = 'active'`,
    [orgIds, schoolYear]
  );
  return rows;
}

// ---------- Officer terms (FR-TRM-01) ----------
// The school year before, e.g. '2026-2027' -> '2025-2026'
function previousSchoolYear(schoolYear) {
  const start = Number(schoolYear.slice(0, 4)) - 1;
  return `${start}-${start + 1}`;
}

// The school years this organization has members in (newest first), for the year selector
async function listYears(orgId) {
  const [rows] = await pool.query(
    'SELECT DISTINCT school_year FROM org_members WHERE org_id = ? ORDER BY school_year DESC',
    [orgId]
  );
  return rows.map((r) => r.school_year);
}

// A new school year: last year's ACTIVE members join this year as plain members, so the President
// gives positions again (an officer may have graduated). Earlier years are never changed.
// INSERT IGNORE + UNIQUE (org_id, user_id, school_year): someone already in this year is skipped,
// and a second click adds nobody. Locked accounts are not carried over.
async function carryOver(orgId, fromYear, toYear, deciderId) {
  const [result] = await pool.query(
    `INSERT IGNORE INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
     SELECT m.org_id, m.user_id, ?, 'member', 'active', ?, NOW()
     FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active' AND u.is_active = 1`,
    [toYear, deciderId, orgId, fromYear]
  );
  const [rows] = await pool.query("SELECT user_id FROM org_members WHERE org_id = ? AND school_year = ? AND status = 'active'", [orgId, toYear]);
  await alsoJoinSsc(pool, orgId, rows.map((r) => r.user_id), toYear, deciderId);
  return result.affectedRows;
}

// C106: SASO (head or staff) or the superadmin changes a student's school details, in ONE transaction.
// When the DEPARTMENT changes, the college rule (C75) follows: this year's plain memberships and open invitations
// of organizations tied to another college end, and the student waits (pending) in the new department's council
// for its Governor. Refused while they hold an officer position in such an organization (replace them first).
// Returns { ok: true, council } (the new council's acronym, or null) or { refusal }.
async function changeSchoolDetails(userId, d, schoolYear) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[user]] = await conn.query("SELECT college FROM users WHERE id = ? AND role = 'student' FOR UPDATE", [userId]);
    if (!user) {
      await conn.rollback();
      return null;
    }
    let council = null;
    if (user.college !== d.college) {
      const [[officer]] = await conn.query(
        `SELECT o.acronym FROM org_members m JOIN organizations o ON o.id = m.org_id
         WHERE m.user_id = ? AND m.school_year = ? AND m.status = 'active' AND m.position <> 'member'
           AND o.college IS NOT NULL AND o.college <> ? LIMIT 1`,
        [userId, schoolYear, d.college]
      );
      if (officer) {
        await conn.rollback();
        return { refusal: `This student is an officer of ${officer.acronym} this school year. Replace them there before changing their department.` };
      }
      await conn.query(
        `DELETE m FROM org_members m JOIN organizations o ON o.id = m.org_id
         WHERE m.user_id = ? AND m.school_year = ? AND m.status IN ('pending', 'active')
           AND o.college IS NOT NULL AND o.college <> ?`,
        [userId, schoolYear, d.college]
      );
      await conn.query(
        `UPDATE org_invitations i JOIN organizations o ON o.id = i.org_id
         SET i.status = 'cancelled', i.decided_at = NOW()
         WHERE i.user_id = ? AND i.status = 'pending' AND o.college IS NOT NULL AND o.college <> ?`,
        [userId, d.college]
      );
      const [[row]] = await conn.query(
        `SELECT id, acronym FROM organizations
         WHERE category = 'student_government' AND college = ? AND status IN ('active', 'probation') ORDER BY id LIMIT 1`,
        [d.college]
      );
      if (row) {
        // INSERT IGNORE: a row they already have there this year stays as it is
        await conn.query(
          "INSERT IGNORE INTO org_members (org_id, user_id, school_year, position, status) VALUES (?, ?, ?, 'member', 'pending')",
          [row.id, userId, schoolYear]
        );
        council = row.acronym;
      }
    }
    await conn.query(
      "UPDATE users SET college = ?, program = ?, year_level = ?, section = ? WHERE id = ? AND role = 'student'",
      [d.college, d.program, d.yearLevel, d.section, userId]
    );
    await conn.commit();
    return { ok: true, council };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// C80: the "New school year" checklist. For every organization that is not inactive, for ONE school
// year: its President / Governor (if any), its active members, and its accreditation status.
async function listYearOverview(schoolYear) {
  const [rows] = await pool.query(
    `SELECT o.id, o.name, o.acronym, o.category, o.college, o.status,
            u.first_name AS head_first_name, u.last_name AS head_last_name, u.student_no AS head_student_no,
            (SELECT COUNT(*) FROM org_members x
             WHERE x.org_id = o.id AND x.school_year = ? AND x.status = 'active') AS member_count,
            (SELECT a.status FROM accreditations a
             WHERE a.org_id = o.id AND a.school_year = ?) AS accreditation_status
     FROM organizations o
     LEFT JOIN org_members m ON m.org_id = o.id AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'
     LEFT JOIN users u ON u.id = m.user_id
     WHERE o.status <> 'inactive'
     ORDER BY o.id = ? DESC, o.acronym`,
    [schoolYear, schoolYear, schoolYear, SSC_ORG_ID]
  );
  return rows;
}

// SASO admin assigns or replaces an organization's President for a school year (FR-OR-06).
// In one transaction: the current President becomes a member, then the chosen student becomes
// the active President (a new row, or their existing row of that year is updated).
async function assignPresident(orgId, userId, schoolYear, deciderId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await setPresident(conn, orgId, userId, schoolYear, deciderId);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// The two statements of assignPresident, on a connection that is already in a transaction
// (also used by an approved handover, C51, so both changes are saved together or not at all)
async function setPresident(conn, orgId, userId, schoolYear, deciderId) {
  await conn.query(
    `UPDATE org_members SET position = 'member'
     WHERE org_id = ? AND school_year = ? AND position = 'president' AND user_id <> ?`,
    [orgId, schoolYear, userId]
  );
  await conn.query(
    `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
     VALUES (?, ?, ?, 'president', 'active', ?, NOW())
     ON DUPLICATE KEY UPDATE position = 'president', status = 'active', decided_by = VALUES(decided_by), decided_at = NOW()`,
    [orgId, userId, schoolYear, deciderId]
  );
  await alsoJoinSsc(conn, orgId, [userId], schoolYear, deciderId);
}

// C81: SASO enters an organization's newly elected officers for one school year, all in ONE
// transaction. officers = [{ position, userId }], positions already allow-listed by the route.
// Each position has one holder: whoever held it that year becomes a member. The President goes first,
// so an old President named to another position keeps that new position.
async function setOfficers(orgId, schoolYear, officers, deciderId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await writeOfficers(conn, orgId, schoolYear, officers, deciderId);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// The writes of setOfficers on a connection that is already in a transaction. C93: proclaiming an
// election uses it, so the winners and the election's new status are saved together or not at all.
async function writeOfficers(conn, orgId, schoolYear, officers, deciderId) {
  const ordered = [...officers].sort((a, b) => (a.position === 'president' ? -1 : 0) - (b.position === 'president' ? -1 : 0));
  for (const { position, userId } of ordered) {
    if (position === 'president') {
      await setPresident(conn, orgId, userId, schoolYear, deciderId);
      continue;
    }
    await conn.query(
      `UPDATE org_members SET position = 'member'
       WHERE org_id = ? AND school_year = ? AND position = ? AND user_id <> ?`,
      [orgId, schoolYear, position, userId]
    );
    await conn.query(
      `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
       VALUES (?, ?, ?, ?, 'active', ?, NOW())
       ON DUPLICATE KEY UPDATE position = VALUES(position), status = 'active', decided_by = VALUES(decided_by), decided_at = NOW()`,
      [orgId, userId, schoolYear, position, deciderId]
    );
  }
}

// C81: the officers (not plain members) of one organization in one school year, by position
async function listOfficersForYear(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.position, u.student_no, u.first_name, u.last_name
     FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active' AND m.position <> 'member'`,
    [orgId, schoolYear]
  );
  return rows;
}

// C81: every organization's officers in one school year (the archive page), grouped by the route
async function listAllOfficersForYear(schoolYear) {
  const [rows] = await pool.query(
    `SELECT o.id AS org_id, o.acronym, o.name AS org_name, o.category, o.college, m.position,
            u.first_name, u.last_name
     FROM org_members m
     JOIN organizations o ON o.id = m.org_id
     JOIN users u ON u.id = m.user_id
     WHERE m.school_year = ? AND m.status = 'active' AND m.position <> 'member'
     ORDER BY o.id = ? DESC, o.acronym,
              FIELD(m.position, 'president', 'vp_internal', 'secretary', 'treasurer', 'auditor', 'pro', 'property_custodian')`,
    [schoolYear, SSC_ORG_ID]
  );
  return rows;
}

// ---------- SSC officers (office duty C25, appointments C26) ----------
// A user's current SSC officer position, as a column of a query that has the users row as "u".
// SSC_ORG_ID is a number written in our own code, never user input, so it is safe in the SQL text.
const SSC_POSITION_SQL = `(SELECT sm.position FROM org_members sm
  WHERE sm.user_id = u.id AND sm.org_id = ${SSC_ORG_ID} AND sm.status = 'active' AND sm.position <> 'member'
  ORDER BY sm.school_year DESC LIMIT 1)`;

// Active SSC officers this school year, with their directory photo and title.
const SSC_OFFICER_SQL = `
  SELECT u.id, u.first_name, u.last_name, m.position AS org_position, o.photo_path, o.position
  FROM org_members m
  JOIN users u ON u.id = m.user_id
  LEFT JOIN officers o ON o.user_id = u.id AND o.org_id = m.org_id
  WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active' AND m.position <> 'member'`;

async function listSscOfficers() {
  const [rows] = await pool.query(
    `${SSC_OFFICER_SQL} ORDER BY COALESCE(o.sort_order, 999), u.first_name`,
    [SSC_ORG_ID, schoolYearOf()]
  );
  return rows;
}

async function findSscOfficer(userId) {
  const [rows] = await pool.query(`${SSC_OFFICER_SQL} AND u.id = ?`, [SSC_ORG_ID, schoolYearOf(), userId]);
  return rows[0] || null;
}

// C111: may this user borrow this organization's items? The SSC lends to every student; a student council
// only to its ACTIVE members this school year. Membership of a college council means the Governor confirmed
// the student is from that college (C105); BUHI-SC's members are Buhi Campus students, so Nabua students
// cannot borrow there.
async function canBorrowFrom(orgId, userId, schoolYear = schoolYearOf()) {
  if (orgId === SSC_ORG_ID) return true;
  const [rows] = await pool.query(
    `SELECT 1 FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = ? AND status = 'active' LIMIT 1`,
    [orgId, userId, schoolYear]
  );
  return rows.length > 0;
}

module.exports = {
  canBorrowFrom,
  joinAtSignUp,
  changeSchoolDetails,
  alsoJoinSsc,
  writeOfficers,
  setPresident,
  setOfficers,
  listOfficersForYear,
  listAllOfficersForYear,
  listYearOverview,
  SSC_POSITION_SQL,
  OFFICER_POSITIONS,
  requestablePositions,
  POSITIONS,
  schoolYearOf,
  listForUser,
  listForOrg,
  findInOrg,
  decide,
  setPosition,
  remove,
  assignPresident,
  previousSchoolYear,
  nextSchoolYear,
  setActiveSchoolYear,
  listYears,
  carryOver,
  listPresidents,
  listSscOfficers,
  findSscOfficer
};
