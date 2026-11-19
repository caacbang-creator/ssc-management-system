// All SQL for audit_log (C32, W12): who did what, and when.
// Only short facts are written: never a password, a session id or a whole form.
const pool = require('../db');

// record(req, 'saso.event.approve', { targetType: 'event', targetId: 5, orgId: 2, details: '...' })
// req gives the actor (req.user) and the IP address. details is cut to fit the column.
async function record(req, action, { targetType = null, targetId = null, orgId = null, details = null } = {}) {
  await pool.query(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, org_id, details, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      req.user ? req.user.id : null,
      action,
      targetType,
      targetId,
      orgId,
      details === null ? null : String(details).slice(0, 255),
      String(req.ip || '').slice(0, 45) || null
    ]
  );
}

// Newest first. prefix (already allow-listed by the route) limits the actions, e.g. 'saso.'
// for the SASO admin, who sees only SASO decisions; the superadmin passes '' to see everything.
async function list(prefix, page, pageSize) {
  const params = [];
  let where = '';
  if (prefix) {
    where = 'WHERE a.action LIKE ?';
    params.push(`${prefix}%`);
  }
  const [rows] = await pool.query(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.ip, a.created_at,
            CONCAT(u.first_name, ' ', u.last_name) AS actor_name, u.role AS actor_role,
            o.acronym AS org_acronym
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN organizations o ON o.id = a.org_id
     ${where}
     ORDER BY a.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize + 1, (page - 1) * pageSize]   // one extra row tells us if there is a next page
  );
  return { rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
}

module.exports = { record, list };
