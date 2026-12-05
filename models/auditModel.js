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
// C92: prefix may also be a list, e.g. ['auth.', 'security.'] for the "Sign-in and security" filter.
async function list(prefix, page, pageSize) {
  const prefixes = (Array.isArray(prefix) ? prefix : [prefix]).filter(Boolean);
  const params = prefixes.map((p) => `${p}%`);
  const where = prefixes.length ? `WHERE (${prefixes.map(() => 'a.action LIKE ?').join(' OR ')})` : '';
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

// C92 item 7: the superadmin's last-24-hours view of sign-in trouble. counts: how many of each kind;
// accounts: the accounts with 3 or more wrong passwords or codes (someone may be guessing).
const WARNING_ACTIONS = ['auth.login_failed', 'auth.code_failed', 'auth.login_blocked', 'security.rate_limited'];
async function securitySummary() {
  const [rows] = await pool.query(
    `SELECT action, COUNT(*) AS n FROM audit_log
     WHERE action IN (?) AND created_at >= NOW() - INTERVAL 1 DAY GROUP BY action`,
    [WARNING_ACTIONS]
  );
  const counts = Object.fromEntries(WARNING_ACTIONS.map((a) => [a, 0]));
  rows.forEach((r) => { counts[r.action] = r.n; });
  const [accounts] = await pool.query(
    `SELECT u.id, u.first_name, u.last_name, u.email, COUNT(*) AS failures, MAX(a.created_at) AS last_at
     FROM audit_log a JOIN users u ON u.id = a.target_id
     WHERE a.target_type = 'user' AND a.action IN ('auth.login_failed', 'auth.code_failed')
       AND a.created_at >= NOW() - INTERVAL 1 DAY
     GROUP BY u.id, u.first_name, u.last_name, u.email HAVING COUNT(*) >= 3
     ORDER BY failures DESC LIMIT 10`
  );
  return { counts, accounts };
}

module.exports = { record, list, securitySummary };
