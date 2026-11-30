// SASO statistics and the organization ranking (C70). Read-only; counts only, never personal data.
// One row per public organization for one school year (June 1 to May 31).
const pool = require('../db');
const { PUBLIC_STATUSES } = require('./organizationModel');
const { REPORT_DUE_DAYS } = require('./eventModel');

// 'YYYY-YYYY' -> the first and last day of that school year
function schoolYearRange(schoolYear) {
  const [first, second] = schoolYear.split('-');
  return { from: `${first}-06-01`, to: `${second}-05-31` };
}

async function perOrganization(schoolYear) {
  const { from, to } = schoolYearRange(schoolYear);
  const [rows] = await pool.query(
    `SELECT o.id, o.name, o.acronym, o.status,
       (SELECT COUNT(*) FROM org_members m WHERE m.org_id = o.id AND m.school_year = ? AND m.status = 'active') AS members,
       (SELECT COUNT(*) FROM org_members m WHERE m.org_id = o.id AND m.school_year = ? AND m.status = 'active' AND m.position <> 'member') AS officers,
       (SELECT COUNT(*) FROM org_members m WHERE m.org_id = o.id AND m.school_year = ? AND m.status = 'pending') AS pending_members,
       (SELECT COUNT(*) FROM events e WHERE e.org_id = o.id AND e.status IN ('published', 'completed') AND e.event_date BETWEEN ? AND ?) AS events_approved,
       (SELECT COUNT(*) FROM events e WHERE e.org_id = o.id AND e.status = 'completed' AND e.event_date BETWEEN ? AND ?) AS events_completed,
       (SELECT COUNT(*) FROM event_registrations r JOIN events e ON e.id = r.event_id
        WHERE e.org_id = o.id AND e.event_date BETWEEN ? AND ? AND e.event_date <= CURDATE()) AS registrations,
       (SELECT COUNT(*) FROM event_attendance a JOIN events e ON e.id = a.event_id
        WHERE e.org_id = o.id AND e.event_date BETWEEN ? AND ?) AS checked_in,
       (SELECT COALESCE(SUM(e.actual_attendance), 0) FROM events e
        WHERE e.org_id = o.id AND e.status = 'completed' AND e.event_date BETWEEN ? AND ?) AS reported_attendance,
       (SELECT a.status FROM accreditations a WHERE a.org_id = o.id AND a.school_year = ?) AS accreditation_status,
       (SELECT COUNT(*) FROM financial_reports f WHERE f.org_id = o.id AND f.school_year = ? AND f.status IN ('saso_review', 'published')) AS reports_sent,
       (SELECT COUNT(*) FROM events e WHERE e.org_id = o.id AND e.status = 'published' AND e.event_date < CURDATE() - INTERVAL ? DAY) AS overdue_reports,
       (SELECT COUNT(*) FROM org_violations v WHERE v.org_id = o.id AND v.status = 'open' AND v.kind = 'warning') AS open_warnings,
       (SELECT COUNT(*) FROM org_violations v WHERE v.org_id = o.id AND v.status = 'open' AND v.kind <> 'warning') AS open_violations
     FROM organizations o
     WHERE o.status IN (?)
     ORDER BY o.name`,
    [schoolYear, schoolYear, schoolYear, from, to, from, to, from, to, from, to, from, to,
      schoolYear, schoolYear, REPORT_DUE_DAYS, PUBLIC_STATUSES]
  );
  // COUNT() comes back as a number, SUM() as a string: make every count a number
  return rows.map((r) => {
    const out = { ...r };
    for (const key of ['members', 'officers', 'pending_members', 'events_approved', 'events_completed', 'registrations',
      'checked_in', 'reported_attendance', 'reports_sent', 'overdue_reports', 'open_warnings', 'open_violations']) {
      out[key] = Number(r[key]);
    }
    // Share of online registrants who checked in with the attendance code (null when nobody registered)
    out.participation = out.registrations > 0 ? Math.min(1, out.checked_in / out.registrations) : null;
    return out;
  });
}

// ---------- The ranking formula (C70). Published on the page; no database here, so the unit
// tests and the mutation check call it directly. ----------
const MAX = { activities: 40, compliance: 40, participation: 20 };

function score(o) {
  const activities = Math.min(o.events_completed, 10) * 4;
  let compliance = (o.accreditation_status === 'approved' ? 20 : 0)
    + (o.reports_sent > 0 ? 10 : 0)
    + (o.overdue_reports === 0 ? 10 : 0)
    - 2 * o.open_warnings
    - 5 * o.open_violations;
  compliance = Math.max(0, Math.min(MAX.compliance, compliance));
  const participation = o.participation === null ? 0 : Math.round(o.participation * MAX.participation);
  return { activities, compliance, participation, total: activities + compliance + participation };
}

// Highest total first; equal totals share a rank (1, 2, 2, 4) and are listed A-Z
function rank(rows) {
  const scored = rows.map((o) => ({ ...o, score: score(o) }))
    .sort((a, b) => b.score.total - a.score.total || a.name.localeCompare(b.name));
  scored.forEach((o, i) => {
    o.rank = i > 0 && o.score.total === scored[i - 1].score.total ? scored[i - 1].rank : i + 1;
  });
  return scored;
}

module.exports = { schoolYearRange, perOrganization, score, rank, MAX };
