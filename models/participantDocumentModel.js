// C87 / C87b: what each student hands in before registering for an off-campus, overnight, outreach or
// field-trip activity (CSPC Student Handbook ch. 6, 3f and Appendix IV):
//   parent_permit         the parent's or guardian's signed written permit
//   medical_certificate   a medical certificate (team decision C87b: every off-campus kind)
// Each one is either for ONE activity (event_id set) or for the whole term (event_id NULL, "semestral").
// Registration is refused until both are on file. All SQL for participant_documents is here.
const pool = require('../db');

// Allow-list: URL name -> database value and label
const KINDS = {
  parent_permit: { slug: 'parent-permit', label: "Parent's permit", hint: "Signed by your parent or guardian" },
  medical_certificate: { slug: 'medical-certificate', label: 'Medical certificate', hint: 'From a physician or the CSPC clinic' }
};
const KIND_KEYS = Object.keys(KINDS);
const KIND_BY_SLUG = Object.fromEntries(KIND_KEYS.map((k) => [KINDS[k].slug, k]));

const SEMESTER_LABELS = { first: 'First semester', second: 'Second semester', summer: 'Midyear term' };

// The term of a date 'YYYY-MM-DD': Aug-Dec = first semester, Jan-May = second, Jun-Jul = midyear,
// all three belonging to the school year that started in August.
function termOf(dateText) {
  const year = Number(String(dateText).slice(0, 4));
  const month = Number(String(dateText).slice(5, 7));
  if (month >= 8) return { schoolYear: `${year}-${year + 1}`, semester: 'first' };
  const schoolYear = `${year - 1}-${year}`;
  return { schoolYear, semester: month <= 5 ? 'second' : 'summer' };
}

function termLabel(term) {
  return `${SEMESTER_LABELS[term.semester]}, S.Y. ${term.schoolYear}`;
}

// Does this document cover this activity? Its own, or a semestral one of the activity's term.
function covers(doc, eventId, dateText) {
  if (!doc) return false;
  if (doc.event_id !== null) return doc.event_id === eventId;
  const term = termOf(dateText);
  return doc.school_year === term.schoolYear && doc.semester === term.semester;
}

// The student's documents for this activity: { parent_permit: row|null, medical_certificate: row|null }
// (the activity's own first, then the semestral one)
async function findCovering(userId, eventId, dateText) {
  const term = termOf(dateText);
  const [rows] = await pool.query(
    `SELECT id, doc_kind, event_id, school_year, semester, file_name, file_type, uploaded_at
     FROM participant_documents
     WHERE user_id = ? AND (event_id = ? OR (event_id IS NULL AND school_year = ? AND semester = ?))
     ORDER BY event_id IS NULL, uploaded_at DESC`,
    [userId, eventId, term.schoolYear, term.semester]
  );
  const found = {};
  for (const kind of KIND_KEYS) found[kind] = rows.find((r) => r.doc_kind === kind) || null;
  return found;
}

// Saves a document; a newer one replaces the old one of the same kind and scope.
// Returns the old file name (or null) so the route can delete the old file.
async function save(userId, kind, eventId, dateText, perActivity, fileName, fileType) {
  const term = termOf(dateText);
  const scopeSql = perActivity ? 'event_id = ?' : 'event_id IS NULL AND school_year = ? AND semester = ?';
  const scopeValues = perActivity ? [eventId] : [term.schoolYear, term.semester];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [old] = await conn.query(
      `SELECT id, file_name FROM participant_documents WHERE user_id = ? AND doc_kind = ? AND ${scopeSql} FOR UPDATE`,
      [userId, kind, ...scopeValues]
    );
    if (old.length > 0) await conn.query('DELETE FROM participant_documents WHERE id = ?', [old[0].id]);
    await conn.query(
      `INSERT INTO participant_documents (user_id, doc_kind, event_id, school_year, semester, file_name, file_type)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, kind, perActivity ? eventId : null, term.schoolYear, term.semester, fileName, fileType]
    );
    await conn.commit();
    return old.length > 0 ? old[0].file_name : null;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Every registrant of an activity with the ids of the documents that cover them (NULL = missing).
// Callers have already checked that the activity belongs to them (org-scoped) or that they are SASO.
async function listForRegistrants(eventId, dateText) {
  const term = termOf(dateText);
  const covering = `(SELECT d.id FROM participant_documents d
             WHERE d.user_id = r.user_id AND d.doc_kind = ?
               AND (d.event_id = r.event_id OR (d.event_id IS NULL AND d.school_year = ? AND d.semester = ?))
             ORDER BY d.event_id IS NULL, d.uploaded_at DESC LIMIT 1)`;
  const [rows] = await pool.query(
    `SELECT r.user_id, u.first_name, u.last_name, u.student_no,
            ${covering} AS parent_permit,
            ${covering} AS medical_certificate
     FROM event_registrations r
     JOIN users u ON u.id = r.user_id
     WHERE r.event_id = ?
     ORDER BY u.last_name, u.first_name`,
    ['parent_permit', term.schoolYear, term.semester, 'medical_certificate', term.schoolYear, term.semester, eventId]
  );
  return rows;
}

// One document, only when its owner is registered for this activity and it covers the activity;
// anything else is null (the route answers 404).
async function findForRegistrant(eventId, docId) {
  const [rows] = await pool.query(
    `SELECT d.id, d.doc_kind, d.user_id, d.event_id, d.school_year, d.semester, d.file_name, d.file_type, e.event_date
     FROM participant_documents d
     JOIN event_registrations r ON r.user_id = d.user_id AND r.event_id = ?
     JOIN events e ON e.id = r.event_id
     WHERE d.id = ?`,
    [eventId, docId]
  );
  const doc = rows[0];
  return doc && covers(doc, eventId, doc.event_date) ? doc : null;
}

module.exports = {
  KINDS, KIND_KEYS, KIND_BY_SLUG, SEMESTER_LABELS, termOf, termLabel, covers, findCovering, save, listForRegistrants, findForRegistrant
};
