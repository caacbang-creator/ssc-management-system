// C86: activity types and their required documents, from the CSPC Student Handbook 2024
// (chapter 6, "Policy Guidelines in Conducting Student Activities", and Appendices IV and V).
// All SQL for event_documents is here too.
//
//   TYPES[type].leadDays   how many days before the activity the request should be filed (ch. 6, 3e);
//                          the team chose to WARN, not block, when it is filed later (C86)
//   TYPES[type].docs       the documents SASO needs before it approves the activity
//   needsParticipantDocs   off-campus, overnight, outreach and field trips need each student's parent's permit
//                          and medical certificate (C87, C87b)
const pool = require('../db');

// Label and short help for every document an activity can need
const DOCUMENTS = {
  permission_to_conduct: ['Permission to Conduct form', 'The SASO form for this kind of activity, signed (CSPC-SASO-F-08 / F-05 / F-07)'],
  adviser_endorsement: ["Adviser's signed endorsement", "The adviser's signature approving this activity (advisers do not log in, so upload the signed page)"],
  proposal: ['Activity proposal', 'Goal, objectives, rationale and the working committees'],
  budget: ['Budget proposal / source of funds', 'The financial aspects of the activity'],
  participants: ['List of participants and guests', 'With college and year level'],
  program: ['Program of activities', 'The flow of the day'],
  house_rules: ['House rules', 'Guidelines for the safety and proper conduct of the activity'],
  responsibility_slip: ['Responsibility Acceptance Slip', 'Signed by the adviser and the officers'],
  cmo63: ['CMO No. 63 form', 'Accomplished form for local off-campus activities (CMO 63, s. 2017)'],
  syllabus: ['Syllabus of the faculty concerned', 'Shows how the activity is linked to the course']
};

// C89b: the adviser's signed endorsement (advisers do not log in, so the signed page is the record)
const COMMON = ['permission_to_conduct', 'adviser_endorsement', 'proposal', 'budget', 'participants', 'program', 'house_rules', 'responsibility_slip'];

const TYPES = {
  on_campus: { label: 'On-campus activity', leadDays: 5, docs: COMMON },
  off_campus: { label: 'Off-campus activity', leadDays: 10, docs: [...COMMON, 'cmo63'] },
  overnight: { label: 'Overnight activity', leadDays: 10, docs: [...COMMON, 'cmo63', 'syllabus'] },
  outreach: { label: 'Community service / outreach / immersion', leadDays: 15, docs: [...COMMON, 'cmo63', 'syllabus'] },
  field_trip: { label: 'Field trip / educational tour', leadDays: 15, docs: [...COMMON, 'cmo63', 'syllabus'] }   // C87b: medical certificates come from each student
};
const TYPE_KEYS = Object.keys(TYPES);

function needsParticipantDocs(type) {
  return type !== 'on_campus';
}

// Days between the filing date and the activity date (both 'YYYY-MM-DD'); negative = after
function daysBetween(fromDate, toDate) {
  return Math.round((new Date(`${toDate}T00:00:00Z`) - new Date(`${fromDate}T00:00:00Z`)) / 86400000);
}

// C86: the handbook's filing rule. Returns null when on time, otherwise a short warning.
function lateFilingWarning(type, eventDate, filedDate) {
  const t = TYPES[type];
  if (!t || !eventDate || !filedDate) return null;
  const days = daysBetween(filedDate, eventDate);
  if (days >= t.leadDays) return null;
  return `Filed ${days < 0 ? 'after the activity' : `${days} day${days === 1 ? '' : 's'} before it`}; the Student Handbook asks for at least ${t.leadDays} days (${t.label}).`;
}

// ---------- SQL ----------
async function listForEvent(eventId) {
  const [rows] = await pool.query(
    `SELECT d.doc_key, d.file_name, d.file_type, d.uploaded_at, CONCAT(u.first_name, ' ', u.last_name) AS uploaded_by_name
     FROM event_documents d LEFT JOIN users u ON u.id = d.uploaded_by
     WHERE d.event_id = ?`,
    [eventId]
  );
  return rows;
}

// The checklist for one event: every required document, uploaded or not
async function checklist(eventId, type) {
  const uploaded = new Map((await listForEvent(eventId)).map((d) => [d.doc_key, d]));
  const items = (TYPES[type] || TYPES.on_campus).docs.map((key) => ({
    key, label: DOCUMENTS[key][0], hint: DOCUMENTS[key][1], file: uploaded.get(key) || null
  }));
  return { items, missing: items.filter((i) => !i.file).length };
}

async function findFile(eventId, docKey) {
  const [rows] = await pool.query(
    'SELECT doc_key, file_name, file_type FROM event_documents WHERE event_id = ? AND doc_key = ?',
    [eventId, docKey]
  );
  return rows[0] || null;
}

// Saves (or replaces) one document. Returns the previous file name so the route can delete it.
async function save(eventId, docKey, fileName, fileType, userId) {
  const previous = await findFile(eventId, docKey);
  await pool.query(
    `INSERT INTO event_documents (event_id, doc_key, file_name, file_type, uploaded_by, uploaded_at)
     VALUES (?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE file_name = VALUES(file_name), file_type = VALUES(file_type),
       uploaded_by = VALUES(uploaded_by), uploaded_at = NOW()`,
    [eventId, docKey, fileName, fileType, userId]
  );
  return previous ? previous.file_name : null;
}

// How many required documents of this event are still missing (the SASO approve check)
async function countMissing(eventId, type) {
  return (await checklist(eventId, type)).missing;
}

module.exports = {
  DOCUMENTS, TYPES, TYPE_KEYS, needsParticipantDocs, daysBetween, lateFilingWarning,
  listForEvent, checklist, findFile, save, countMissing
};
