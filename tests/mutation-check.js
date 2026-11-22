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
  ['models/sasoReviewModel.js', "AND status = 'saso_review' AND saso_endorsed_by IS NOT NULL ${closedGuard(kind)}", "AND status = 'saso_review' ${closedGuard(kind)}",
    'SASO: the head can approve without a moderator\'s endorsement'],
  ['models/accreditationModel.js', 'AND NOT EXISTS (SELECT 1 FROM accreditation_items i WHERE i.accreditation_id = a.id AND i.is_received = 0)`', '`',
    'accreditation: approved with documents missing'],
  ['models/orgMemberModel.js', "AND position <> 'president' AND ? <> 'president'`", "AND position <> 'president' AND ? <> 'nobody'`",
    'positions: a President can give the "president" position'],
  ['models/orgMemberModel.js', 'date.getMonth() >= 5', 'date.getMonth() >= 6',
    'school year: starts in July instead of June'],
  ['models/userModel.js', 'AS c) > 1)`', 'AS c) > 0)`',
    'accounts: the last superadmin can be locked'],
  ['models/organizationModel.js', "const PUBLIC_STATUSES = ['active', 'probation'];", "const PUBLIC_STATUSES = ['active', 'probation', 'pending'];",
    'public pages: organizations not yet accredited become visible'],
  ['models/eventModel.js', "COALESCE(?, ADDTIME(?, '02:00:00'))", "COALESCE(?, ADDTIME(?, '00:00:00'))",
    'venues: an event without an end time takes no time, so it never clashes'],
  ['routes/manageEvents.js', 'if (!/^\\d{1,5}$/.test(oldReport.attendance)) {', 'if (false) {',
    'post-activity report: an event can be completed without the attendance count']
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
