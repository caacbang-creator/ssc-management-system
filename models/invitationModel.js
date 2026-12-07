// All SQL for org_invitations (C105). Membership and officer positions are given only by INVITATION:
// SASO (any position, usually the President) or the organization's own President (members and officers)
// invites a student, and nothing changes until the student accepts. Every read and change by the student has
// user_id = ? in the SQL; every change by a President has org_id = ?, so another organization's invitation is
// not found (404).
const pool = require('../db');
const orgMemberModel = require('./orgMemberModel');

// An active student account found by student number, with the department used by the college rule (C75)
async function findStudent(studentNo) {
  const [rows] = await pool.query(
    `SELECT id, student_no, first_name, last_name, college FROM users
     WHERE student_no = ? AND role = 'student' AND is_active = 1 AND deleted_at IS NULL`,
    [studentNo]
  );
  return rows[0] || null;
}

// A new invitation. Returns its id, or null when this student already has an open invitation from this
// organization this school year (UNIQUE uq_org_invitations_open).
async function create({ orgId, userId, schoolYear, position, invitedBy, fromSaso }) {
  try {
    const [result] = await pool.query(
      `INSERT INTO org_invitations (org_id, user_id, school_year, position, invited_by, from_saso)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orgId, userId, schoolYear, position, invitedBy, fromSaso ? 1 : 0]
    );
    return result.insertId;
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return null;
    throw err;
  }
}

const OPEN_SQL = `
  SELECT i.id, i.org_id, i.user_id, i.school_year, i.position, i.from_saso, i.invited_by, i.created_at,
         o.name AS org_name, o.acronym AS org_acronym, o.category AS org_category, o.college AS org_college,
         u.first_name, u.last_name, u.student_no,
         b.first_name AS by_first_name, b.last_name AS by_last_name
  FROM org_invitations i
  JOIN organizations o ON o.id = i.org_id
  JOIN users u ON u.id = i.user_id
  JOIN users b ON b.id = i.invited_by
  WHERE i.status = 'pending'`;

// The student's own open invitations for this school year (My organizations and the organization page)
async function listOpenForUser(userId, schoolYear) {
  const [rows] = await pool.query(`${OPEN_SQL} AND i.user_id = ? AND i.school_year = ? AND o.status <> 'inactive' ORDER BY i.created_at DESC`, [userId, schoolYear]);
  return rows;
}

// An organization's open invitations this school year (its President's Members page, SASO's organization page)
async function listOpenForOrg(orgId, schoolYear) {
  const [rows] = await pool.query(`${OPEN_SQL} AND i.org_id = ? AND i.school_year = ? ORDER BY i.created_at DESC`, [orgId, schoolYear]);
  return rows;
}

// The President takes back an invitation of THEIR organization (org_id in the WHERE)
async function cancel(orgId, id) {
  const [result] = await pool.query(
    "UPDATE org_invitations SET status = 'cancelled', decided_at = NOW() WHERE id = ? AND org_id = ? AND status = 'pending'",
    [id, orgId]
  );
  return result.affectedRows;
}

// The student declines. Returns the invitation (to tell whoever sent it), or null if it is not theirs / not open.
async function decline(id, userId) {
  const [rows] = await pool.query(`${OPEN_SQL} AND i.id = ? AND i.user_id = ?`, [id, userId]);
  if (!rows[0]) return null;
  const [result] = await pool.query(
    "UPDATE org_invitations SET status = 'declined', decided_at = NOW() WHERE id = ? AND user_id = ? AND status = 'pending'",
    [id, userId]
  );
  return result.affectedRows === 1 ? rows[0] : null;
}

// The student accepts, in ONE transaction: the invitation row is locked (FOR UPDATE), so a double click or two
// tabs accept it only once. Returns { invitation } on success, or { refusal } with a message, or null if the
// invitation is not this student's or no longer open (404).
//  - 'president': the organization's current President becomes a member (orgMemberModel.setPresident).
//  - another position or 'member': their row of that year becomes active with that position. A President who
//    is invited as a plain member keeps being President.
//  - a council membership also makes them an SSC member (alsoJoinSsc, inside the same transaction).
async function accept(id, userId, schoolYear) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT i.id, i.org_id, i.position, i.school_year, i.invited_by, i.from_saso,
              o.acronym AS org_acronym, o.name AS org_name, o.status AS org_status, o.college AS org_college,
              o.category AS org_category, u.college
       FROM org_invitations i
       JOIN organizations o ON o.id = i.org_id
       JOIN users u ON u.id = i.user_id
       WHERE i.id = ? AND i.user_id = ? AND i.status = 'pending'
       FOR UPDATE`,
      [id, userId]
    );
    const inv = rows[0];
    if (!inv) {
      await conn.rollback();
      return null;
    }
    // Checked again now, not only when it was sent: the year may have changed, or the organization been
    // suspended, or the student may have changed department in Settings
    let refusal = null;
    if (inv.school_year !== schoolYear) refusal = 'This invitation was for an earlier school year.';
    else if (inv.org_status === 'inactive' || inv.org_status === 'suspended') refusal = `${inv.org_acronym} is not taking new members right now.`;
    else if (inv.org_college && inv.college !== inv.org_college) refusal = `${inv.org_acronym} takes only ${inv.org_college} students. Check your department in Settings.`;
    if (refusal) {
      await conn.rollback();
      return { refusal };
    }

    if (inv.position === 'president') {
      await orgMemberModel.setPresident(conn, inv.org_id, userId, schoolYear, inv.invited_by);
    } else {
      await conn.query(
        `INSERT INTO org_members (org_id, user_id, school_year, position, status, decided_by, decided_at)
         VALUES (?, ?, ?, ?, 'active', ?, NOW())
         ON DUPLICATE KEY UPDATE status = 'active', requested_position = NULL,
           position = IF(position = 'president' OR VALUES(position) = 'member', position, VALUES(position)),
           decided_by = VALUES(decided_by), decided_at = NOW()`,
        [inv.org_id, userId, schoolYear, inv.position, inv.invited_by]
      );
      await orgMemberModel.alsoJoinSsc(conn, inv.org_id, [userId], schoolYear, inv.invited_by);
    }
    await conn.query("UPDATE org_invitations SET status = 'accepted', decided_at = NOW() WHERE id = ?", [id]);
    await conn.commit();
    return { invitation: inv };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { findStudent, create, listOpenForUser, listOpenForOrg, cancel, decline, accept };
