// All SQL for event_partners (C59): the organizations (and outside groups) that co-host an event.
// The event's own org_id is the LEAD organization. Only the lead adds or removes partners; only the
// invited organization answers its invitation. Every query names the organization it acts for.
const pool = require('../db');

const TYPES = ['co-host', 'partner'];

// Partners can be changed while the lead is still preparing the event (not once it is with SASO)
const OPEN_STATUSES = ['draft', 'pending'];

// A partner COUNTS (public pages, the permit, registrations) only when the invited organization
// accepted AND SASO verified it (C61). Written once here and used in every such query.
const COUNTS = "status = 'accepted' AND saso_status = 'verified'";

// For public lists: the accepted partners' acronyms (or outside names), e.g. 'CEA-SC x Rotaract Nabua'.
// Used as a column in eventModel's SELECTs, where the event is "e".
const PARTNER_LABEL_SQL = `(SELECT GROUP_CONCAT(COALESCE(po.acronym, p.partner_name) ORDER BY p.id SEPARATOR ' x ')
   FROM event_partners p LEFT JOIN organizations po ON po.id = p.org_id
   WHERE p.event_id = e.id AND p.${COUNTS}) AS partner_label`;

// "This event belongs to organization ? or ? accepted to co-host it (and SASO verified that, C61)" (for one organization's public pages)
const HOSTED_BY_SQL = `(e.org_id = ? OR EXISTS (SELECT 1 FROM event_partners hp
   WHERE hp.event_id = e.id AND hp.org_id = ? AND hp.status = 'accepted' AND hp.saso_status = 'verified'))`;

// Every partner of one event, for the lead's event page
async function listForEvent(eventId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.org_id, p.partner_name, p.partner_type, p.status, p.responded_at,
            p.saso_status, p.saso_remarks, p.saso_verified_at,
            o.acronym AS org_acronym, o.name AS org_name
     FROM event_partners p LEFT JOIN organizations o ON o.id = p.org_id
     WHERE p.event_id = ?
     ORDER BY p.id`,
    [eventId]
  );
  return rows;
}

// The lead invites another organization. UNIQUE (event_id, org_id) refuses a second invitation:
// the route catches ER_DUP_ENTRY. The route has already checked that the event is the lead's own.
async function inviteOrg(eventId, orgId, type, userId) {
  const [result] = await pool.query(
    `INSERT INTO event_partners (event_id, org_id, partner_type, status, invited_by)
     VALUES (?, ?, ?, 'invited', ?)`,
    [eventId, orgId, type, userId]
  );
  return result.insertId;
}

// An outside group (not in the system): text only, nobody to ask, so it is accepted at once
async function addOutside(eventId, name, type, userId) {
  const [result] = await pool.query(
    `INSERT INTO event_partners (event_id, partner_name, partner_type, status, invited_by)
     VALUES (?, ?, ?, 'accepted', ?)`,
    [eventId, name, type, userId]
  );
  return result.insertId;
}

// The lead removes a partner. The JOIN puts the lead organization and the event's status in the
// WHERE: another organization's event, or an event already with SASO, changes nothing.
async function remove(leadOrgId, eventId, partnerId) {
  const [result] = await pool.query(
    `DELETE p FROM event_partners p JOIN events e ON e.id = p.event_id
     WHERE p.id = ? AND p.event_id = ? AND e.org_id = ? AND e.status IN (?)`,
    [partnerId, eventId, leadOrgId, OPEN_STATUSES]
  );
  return result.affectedRows;
}

// How many invitations of this event are not answered yet (SASO waits for all of them)
async function countUnanswered(eventId) {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS n FROM event_partners WHERE event_id = ? AND status = 'invited'",
    [eventId]
  );
  return Number(rows[0].n);
}

// The invitations TO one organization, with the event and the lead organization
async function listForPartnerOrg(orgId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.event_id, p.partner_type, p.status, p.responded_at, p.created_at,
            p.saso_status, p.saso_remarks, e.title, e.event_date, e.start_time, e.venue, e.status AS event_status,
            lo.acronym AS lead_acronym,
            (SELECT COUNT(*) FROM event_registrations r WHERE r.event_id = e.id) AS registered_count
     FROM event_partners p
     JOIN events e ON e.id = p.event_id
     JOIN organizations lo ON lo.id = e.org_id
     WHERE p.org_id = ?
     ORDER BY p.status = 'invited' DESC, e.event_date DESC`,
    [orgId]
  );
  return rows;
}

// The invited organization answers. org_id and status = 'invited' are in the WHERE: another
// organization's invitation, or answering twice, changes nothing (the route answers 404 / a message).
async function respond(orgId, partnerId, status, userId) {
  const [result] = await pool.query(
    `UPDATE event_partners SET status = ?, responded_by = ?, responded_at = NOW()
     WHERE id = ? AND org_id = ? AND status = 'invited'`,
    [status, userId, partnerId, orgId]
  );
  return result.affectedRows;
}

async function findForPartnerOrg(orgId, partnerId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.event_id, p.status, p.partner_type, e.title, e.created_by, e.org_id AS lead_org_id,
            o.acronym AS partner_acronym
     FROM event_partners p JOIN events e ON e.id = p.event_id JOIN organizations o ON o.id = p.org_id
     WHERE p.id = ? AND p.org_id = ?`,
    [partnerId, orgId]
  );
  return rows[0] || null;
}

// True when this organization accepted to co-host (or partner) this event AND SASO verified it
async function isAcceptedPartner(orgId, eventId) {
  const [rows] = await pool.query(
    `SELECT 1 FROM event_partners WHERE event_id = ? AND org_id = ? AND ${COUNTS}`,
    [eventId, orgId]
  );
  return rows.length > 0;
}

// True when ANY of these organizations accepted to co-host or partner this event (activity permit, C60)
async function isAcceptedPartnerOfAny(eventId, orgIds) {
  if (!orgIds || orgIds.length === 0) return false;
  const [rows] = await pool.query(
    `SELECT 1 FROM event_partners WHERE event_id = ? AND org_id IN (?) AND ${COUNTS} LIMIT 1`,
    [eventId, orgIds]
  );
  return rows.length > 0;
}

// ---------- SASO verification (C61) ----------
// Accepted partners SASO has not verified or rejected yet (SASO cannot approve the event until 0)
async function countUnverified(eventId) {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS n FROM event_partners WHERE event_id = ? AND status = 'accepted' AND saso_status = 'pending'",
    [eventId]
  );
  return Number(rows[0].n);
}

// One partner of one event, for SASO. Both ids are in the WHERE: a partner id of another event is a 404.
async function findForSaso(eventId, partnerId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.event_id, p.org_id, p.partner_name, p.partner_type, p.status, p.saso_status,
            o.acronym AS org_acronym, e.title, e.created_by, e.org_id AS lead_org_id
     FROM event_partners p JOIN events e ON e.id = p.event_id LEFT JOIN organizations o ON o.id = p.org_id
     WHERE p.id = ? AND p.event_id = ?`,
    [partnerId, eventId]
  );
  return rows[0] || null;
}

// verified / rejected. Only an ACCEPTED partner still pending, of an event still waiting for SASO:
// deciding twice, or after the event left SASO's review, changes nothing.
async function sasoDecide(eventId, partnerId, sasoStatus, userId, remarks) {
  const [result] = await pool.query(
    `UPDATE event_partners p JOIN events e ON e.id = p.event_id
     SET p.saso_status = ?, p.saso_verified_by = ?, p.saso_verified_at = NOW(), p.saso_remarks = ?
     WHERE p.id = ? AND p.event_id = ? AND p.status = 'accepted' AND p.saso_status = 'pending'
       AND e.status = 'saso_review'`,
    [sasoStatus, userId, remarks, partnerId, eventId]
  );
  return result.affectedRows;
}

// The officers who answer for an organization: its active President and VP for Internal Affairs
async function listAnswerers(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT user_id FROM org_members
     WHERE org_id = ? AND school_year = ? AND status = 'active' AND position IN ('president', 'vp_internal')`,
    [orgId, schoolYear]
  );
  return rows.map((r) => r.user_id);
}

module.exports = {
  TYPES, OPEN_STATUSES, PARTNER_LABEL_SQL, HOSTED_BY_SQL,
  listForEvent, inviteOrg, addOutside, remove, countUnanswered,
  listForPartnerOrg, respond, findForPartnerOrg, isAcceptedPartner, isAcceptedPartnerOfAny, listAnswerers,
  countUnverified, findForSaso, sasoDecide
};
