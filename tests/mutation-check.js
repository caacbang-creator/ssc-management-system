// Mutation check (W15): break ONE key line on purpose, run the tests, put the line back.
// If the tests still pass, that rule is not really tested ("survived") and a test is missing.
// Usage: npm run test:mutation   (takes a few minutes: the whole suite runs once per mutation)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');

// [file, exact text, broken text, what the break means]
const MUTATIONS = [
  ['models/financialReportModel.js', 'WHERE f.id = ? AND f.org_id = ?`', 'WHERE f.id = ? AND ? > 0`',
    'financial reports: drop the organization check (another org\'s report becomes visible)'],
  ['models/orgMemberModel.js', "WHERE id = ? AND org_id = ? AND status = 'pending'`", "WHERE id = ? AND ? > 0 AND status = 'pending'`",
    'membership decisions: drop the organization check'],
  ['middleware/auth.js', 'if (!req.org || !positions.includes(req.org.position)) return forbidden(res);', 'if (!req.org) return forbidden(res);',
    'requireOrgRole: any officer position may open any officer page'],
  ['middleware/auth.js', "const officerOrgs = active.filter((m) => m.position !== 'member');", 'const officerOrgs = active;',
    'loadUser: ordinary members are treated as officers'],
  ['middleware/security.js', 'return expected.length > 0 && expected.length === sent.length && crypto.timingSafeEqual(expected, sent);', 'return true;',
    'CSRF: every token is accepted'],
  ['middleware/security.js', 'if (entry && entry.count >= LIMITS[kind]) {', 'if (entry && entry.count >= 1000) {',
    'login limit: never blocks'],
  ['routes/auth.js', 'if (!user || !passwordOk || !user.is_active) {', 'if (!user || !passwordOk) {',
    'login: a locked account can still log in'],
  ['models/sasoReviewModel.js', "WHERE id = ? AND status = 'saso_review' ${closedGuard(kind)}", "WHERE id = ? ${closedGuard(kind)}",
    'SASO: the head can publish a record that is not waiting for SASO (a draft)'],
  ['middleware/attachment.js', "if (!type || !req.file.filename.endsWith(`.${type}`)) {", 'if (false) {',
    'C76: a text file named .pdf is kept as an attachment'],
  ['models/accreditationModel.js', "WHERE id = ? AND status = 'approved' AND ", "WHERE id = ? AND ",
    'C78: SASO can cancel an accreditation that was never approved'],
  ['routes/sasoTransition.js', 'if (![years.current, years.next].includes(year)) {', 'if (false) {',
    'C80: SASO can name officers for any school year, not only this one or the next'],
  ['routes/sasoTransition.js', "if (String(req.body.school_year ?? '') !== years.next) {", 'if (false) {',
    'C81: the SASO head can jump to any school year, skipping one'],
  ['models/collegeModel.js', 'if (user.college !== org.college) return', 'if (false) return',
    'C75: a student of another college can join a college organization'],
  ['models/orgMemberModel.js', "WHERE id = ? AND org_id = ? AND status = 'pending' AND ? <> 'president'", "WHERE id = ? AND org_id = ? AND status = 'pending'",
    'C74: an org President can approve a member straight in as President'],
  ['models/accreditationModel.js', 'AND NOT EXISTS (SELECT 1 FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 0)`', '`',
    'accreditation: approved with documents missing'],
  ['models/orgMemberModel.js', "AND position <> 'president' AND ? <> 'president'`", "AND position <> 'president' AND ? <> 'nobody'`",
    'positions: a President can give the "president" position'],
  ['models/orgMemberModel.js', 'date.getMonth() >= 5', 'date.getMonth() >= 6',
    'school year: starts in July instead of June'],
  ['models/userModel.js', 'AS c) > 1)`', 'AS c) > 0)`',
    'accounts: the last superadmin can be locked'],
  ['models/organizationModel.js', "const PUBLIC_STATUSES = ['active', 'probation', 'suspended'];", "const PUBLIC_STATUSES = ['active', 'probation', 'suspended', 'pending'];",
    'public pages: organizations not yet accredited become visible'],
  ['models/eventModel.js', "COALESCE(?, ADDTIME(?, '02:00:00'))", "COALESCE(?, ADDTIME(?, '00:00:00'))",
    'venues: an event without an end time takes no time, so it never clashes'],
  ['routes/manageEvents.js', 'if (!/^\\d{1,5}$/.test(oldReport.attendance)) {', 'if (false) {',
    'post-activity report: an event can be completed without the attendance count'],
  ["models/accreditationModel.js", "AND NOT EXISTS (SELECT 1 FROM accreditation_items x WHERE x.accreditation_id = a.id AND x.valid_until < CURDATE())", "AND 1 = 1",
    "accreditation: approved with an expired document (C65)"],
  ["middleware/auth.js", "if (req.method !== 'POST' || !req.org || req.org.status !== 'suspended') return next();", "if (req.method !== 'POST' || !req.org || req.org.status !== 'nobody') return next();",
    "suspension: a suspended organization can still send (C66)"],
  ["models/violationModel.js", "`SELECT ${COLUMNS} ${FROM} WHERE v.org_id = ? ORDER BY", "`SELECT ${COLUMNS} ${FROM} WHERE ? > 0 ORDER BY",
    "violations: a President sees other organizations' records (C67)"],
  ["models/eventModel.js", "AND (report_review IS NULL OR report_review <> 'verified')", "AND 1 = 1",
    "post-activity report: a verified report can still be changed (C68)"],
  ["models/financialReportModel.js", "AND (audited_at IS NOT NULL OR NOT EXISTS (", "AND (1 = 1 OR NOT EXISTS (",
    "auditor: an unaudited report can be sent to SASO (C69)"],
  ["models/annualBudgetModel.js", "return budget && budget.status === 'approved' ? budget : null;", "return budget || null;",
    "budget: a proposal is public before SASO approves it (C69)"],
  ["models/statisticsModel.js", "- 5 * o.open_violations;", "- 0 * o.open_violations;",
    "ranking: open violations do not lower the score (C70)"],
  ["models/venueModel.js", "if (!venue.open_days.includes(day)) {", "if (false) {",
    "venues: an event can be booked on a day the venue is closed (C64)"],
  ["middleware/recaptcha.js", "return result.success === true ? null :", "return true ? null :",
    "recaptcha: a failed robot check is accepted (C73)"]
];

function runTests() {
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run'], {
    cwd: root, encoding: 'utf8'
  });
  return result.status === 0;
}

console.log('Checking that the tests pass before any mutation...');
if (!runTests()) {
  console.error('The tests already fail without mutations. Fix them first.');
  process.exit(1);
}

const results = [];
for (const [file, find, replace, meaning] of MUTATIONS) {
  const full = path.join(root, file);
  const original = fs.readFileSync(full, 'utf8');
  if (original.split(find).length !== 2) {
    results.push([meaning, 'NOT FOUND (update this script)']);
    console.log(`${'NOT FOUND (update this script)'.padEnd(30)} ${meaning}`);
    continue;
  }
  try {
    fs.writeFileSync(full, original.replace(find, () => replace));
    const passed = runTests();
    results.push([meaning, passed ? 'SURVIVED (add a test)' : 'killed']);
  } finally {
    fs.writeFileSync(full, original);   // always put the real code back
  }
  console.log(`${results[results.length - 1][1].padEnd(30)} ${meaning}`);
}

const killed = results.filter(([, r]) => r === 'killed').length;
console.log(`\n${killed} of ${results.length} mutations killed.`);
process.exit(killed === results.length ? 0 : 1);
