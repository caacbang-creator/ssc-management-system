// C101: the superadmin's system tools: System health, sign out everywhere, the site-wide notice, and audit log
// filters with a CSV download. None of them reads or changes organization records (C32).
const { pool, request, app, login, post, one, resetDatabase, ACCOUNTS } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('C101: System health', () => {
  it('shows the database, e-mail, DAGI, sign-ins, storage, accounts and server', async () => {
    const res = await (await login('superadmin')).get('/admin/system');
    expect(res.status).toBe(200);
    for (const part of ['Database', 'E-mail', 'DAGI, the help assistant', 'Signed in now', 'File storage', 'Server', 'Notice on every page']) {
      expect(res.text).toContain(part);
    }
    expect(res.text).toContain('Working');      // the database answered
    expect(res.text).toContain('Not set up');   // the tests run without a mail server
  });

  it('the test e-mail says plainly that nothing was sent when e-mail is not set up', async () => {
    const admin = await login('superadmin');
    const res = await post(admin, '/admin/system/test-email');
    expect(res.status).toBe(303);
    expect((await admin.get('/admin/system')).text).toContain('nothing was sent');
  });

  it('only the superadmin: the SASO head and a student get 403; a visitor goes to /login', async () => {
    expect((await (await login('sasoAdmin')).get('/admin/system')).status).toBe(403);
    expect((await (await login('student')).get('/admin/system')).status).toBe(403);
    expect((await request(app).get('/admin/system')).headers.location).toBe('/login');
  });
});

describe('C101: sign out everywhere', () => {
  it('signs a person out of every device without locking the account', async () => {
    const student = await login('student');
    expect((await student.get('/dashboard')).status).toBe(200);
    const target = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.student]);
    const admin = await login('superadmin');
    expect((await admin.get(`/admin/accounts?q=${encodeURIComponent(ACCOUNTS.student)}`)).text).toMatch(/signed in on \d+ device/);
    const res = await post(admin, `/admin/accounts/${target.id}/sign-out`);
    expect(res.status).toBe(303);
    const after = await student.get('/dashboard');
    expect(after.status).toBe(303);
    expect(after.headers.location).toBe('/login');
    const row = await one('SELECT is_active FROM users WHERE id = ?', [target.id]);
    expect(row.is_active).toBe(1);   // not locked: they can sign in again
    const log = await one("SELECT details FROM audit_log WHERE action = 'account.sign_out' AND target_id = ? ORDER BY id DESC LIMIT 1", [target.id]);
    expect(log.details).toMatch(/^[1-9]\d* device/);
  });

  it('a student cannot use it (403)', async () => {
    expect((await post(await login('student'), '/admin/accounts/1/sign-out')).status).toBe(403);
  });
});

describe('C101: the site-wide notice', () => {
  it('shows on every page for everyone until it ends, then can be removed', async () => {
    const admin = await login('superadmin');
    const ends = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const endsAt = `${ends.getFullYear()}-${pad(ends.getMonth() + 1)}-${pad(ends.getDate())}T${pad(ends.getHours())}:${pad(ends.getMinutes())}`;
    const res = await post(admin, '/admin/system/notice', { message: 'Maintenance on Saturday, 8 to 10 PM.', level: 'warning', endsAt });
    expect(res.status).toBe(303);
    const page = (await request(app).get('/orgs')).text;
    expect(page).toContain('Important:');
    expect(page).toContain('Maintenance on Saturday, 8 to 10 PM.');
    expect((await (await login('student')).get('/dashboard')).text).toContain('Maintenance on Saturday');

    await post(admin, '/admin/system/notice/clear');
    expect((await request(app).get('/orgs')).text).not.toContain('Maintenance on Saturday');
  });

  it('refuses an empty message, an unknown kind and an end in the past (422)', async () => {
    const res = await post(await login('superadmin'), '/admin/system/notice', { message: '', level: 'party', endsAt: '2020-01-01T10:00' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Write the notice');
    expect(res.text).toContain('Choose Information or Warning.');
    expect(res.text).toContain('The end must be later than now.');
  });

  it('a notice is plain text: HTML in it is shown, never run', async () => {
    const admin = await login('superadmin');
    const ends = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const endsAt = `${ends.getFullYear()}-${pad(ends.getMonth() + 1)}-${pad(ends.getDate())}T${pad(ends.getHours())}:${pad(ends.getMinutes())}`;
    await post(admin, '/admin/system/notice', { message: '<script>alert(1)</script>', level: 'info', endsAt });
    const page = (await request(app).get('/orgs')).text;
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).not.toContain('<script>alert(1)</script>');
    await post(admin, '/admin/system/notice/clear');
  });
});

describe('C101: audit log filters and CSV', () => {
  it('filters by action and keeps the filters in the page', async () => {
    const res = await (await login('superadmin')).get('/admin/audit?action=account.');
    expect(res.status).toBe(200);
    expect(res.text).toContain('value="account."');
    const actions = [...res.text.matchAll(/<td><code>([^<]+)<\/code><\/td>/g)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.every((a) => a.startsWith('account.'))).toBe(true);
  });

  it('a wrong date or action is refused (422), never put into the SQL', async () => {
    const res = await (await login('superadmin')).get("/admin/audit?from=2026-02-30&action=x' OR 1=1");
    expect(res.status).toBe(422);
    expect(res.text).toContain('From&#34; is not a valid date.');
    expect(res.text).toContain('Action: letters, dots and underscores only');
  });

  it('downloads the filtered rows as CSV; a cell that looks like a formula is made harmless', async () => {
    await pool.query("INSERT INTO audit_log (action, details) VALUES ('test.csv_check', '=HYPERLINK(\"http://x\")')");
    const admin = await login('superadmin');
    const res = await admin.get('/admin/audit.csv?action=test.csv_check');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="audit-log-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(res.text).toContain('"When","Who","E-mail"');
    expect(res.text).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(res.text).not.toContain('auth.login');   // only the filtered rows
    expect(await one("SELECT id FROM audit_log WHERE action = 'system.audit_export' ORDER BY id DESC LIMIT 1")).toBeTruthy();
  });

  it('the SASO head cannot download the full log (403)', async () => {
    expect((await (await login('sasoAdmin')).get('/admin/audit.csv')).status).toBe(403);
  });
});
