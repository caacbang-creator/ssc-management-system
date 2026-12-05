// C100: the superadmin edits any account's details, and deletes an account only while it is unused.
const { pool, login, post, one, resetDatabase, ACCOUNTS } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

// A fresh student account that has done nothing yet (as if made by mistake)
async function freshStudent(tag) {
  const [result] = await pool.query(
    `INSERT INTO users (student_no, first_name, last_name, email, password_hash, role, privacy_consent_at)
     VALUES (?, 'Test', 'Unused', ?, 'x', 'student', NOW())`,
    [`TEST-${tag}`, `test.unused.${tag}@my.cspc.edu.ph`]
  );
  return result.insertId;
}

describe('C100: edit an account', () => {
  it('the superadmin corrects a student\'s name, e-mail and student number; the new e-mail is "not confirmed yet"', async () => {
    const id = await freshStudent('edit1');
    await pool.query('UPDATE users SET email_verified_at = NOW() WHERE id = ?', [id]);
    const admin = await login('superadmin');
    expect((await admin.get(`/admin/accounts/${id}/edit`)).status).toBe(200);
    const res = await post(admin, `/admin/accounts/${id}`, {
      firstName: 'Tessa', lastName: 'Corrected', email: 'tessa.corrected@my.cspc.edu.ph', studentNo: 'TEST-EDIT2'
    });
    expect(res.status).toBe(303);
    const row = await one('SELECT first_name, last_name, email, student_no, email_verified_at FROM users WHERE id = ?', [id]);
    expect(row).toMatchObject({ first_name: 'Tessa', last_name: 'Corrected', email: 'tessa.corrected@my.cspc.edu.ph', student_no: 'TEST-EDIT2' });
    expect(row.email_verified_at).toBeNull();
    const log = await one("SELECT details FROM audit_log WHERE action = 'account.edit' AND target_id = ? ORDER BY id DESC LIMIT 1", [id]);
    expect(log.details).toBe('name, e-mail, student number');   // which fields, never their values
  });

  it('an office account may use either CSPC domain; it never gets a student number', async () => {
    const staff = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.sasoModerator]);
    const admin = await login('superadmin');
    const res = await post(admin, `/admin/accounts/${staff.id}`, {
      firstName: 'Sasha', lastName: 'Staff', email: 'sasha.staff@my.cspc.edu.ph', studentNo: 'SNEAKY-1'
    });
    expect(res.status).toBe(303);
    const row = await one('SELECT email, student_no FROM users WHERE id = ?', [staff.id]);
    expect(row).toEqual({ email: 'sasha.staff@my.cspc.edu.ph', student_no: null });
    await pool.query('UPDATE users SET email = ?, first_name = ?, last_name = ? WHERE id = ?', [ACCOUNTS.sasoModerator, 'Saso', 'Staff', staff.id]);
  });

  it('invalid input is refused with 422 and the typed values; a student keeps the student domain', async () => {
    const id = await freshStudent('edit3');
    const admin = await login('superadmin');
    const res = await post(admin, `/admin/accounts/${id}`, { firstName: '', lastName: 'X', email: 'someone@gmail.com', studentNo: '!' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('First name is required');
    expect(res.text).toContain('ending in @my.cspc.edu.ph');
    expect(res.text).toContain('value="someone@gmail.com"');
  });

  it('another account\'s e-mail or student number is refused (422)', async () => {
    const id = await freshStudent('edit4');
    const other = await one('SELECT student_no FROM users WHERE email = ?', [ACCOUNTS.student]);
    const admin = await login('superadmin');
    const res = await post(admin, `/admin/accounts/${id}`, { firstName: 'A', lastName: 'B', email: ACCOUNTS.student, studentNo: other.student_no });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Another account already uses this e-mail.');
    expect(res.text).toContain('Another account already uses this student number.');
  });

  it('only the superadmin: SASO head 403, a student 403; an unknown account 404', async () => {
    expect((await (await login('sasoAdmin')).get('/admin/accounts/1/edit')).status).toBe(403);
    expect((await post(await login('student'), '/admin/accounts/1', { firstName: 'X' })).status).toBe(403);
    expect((await (await login('superadmin')).get('/admin/accounts/999999/edit')).status).toBe(404);
  });
});

describe('C100: delete an account (only while unused)', () => {
  it('an unused account is deleted, signed out, and the log keeps who it was', async () => {
    const id = await freshStudent('del1');
    // a plain council membership from registration (C93e) does not count as "use"
    await pool.query("INSERT INTO org_members (org_id, user_id, school_year, position, status) VALUES (1, ?, '2026-2027', 'member', 'active')", [id]);
    const admin = await login('superadmin');
    expect((await admin.get(`/admin/accounts/${id}/edit`)).text).toContain('Delete account');
    const res = await post(admin, `/admin/accounts/${id}/delete`);
    expect(res.status).toBe(303);
    expect(await one('SELECT id FROM users WHERE id = ?', [id])).toBeUndefined();
    const log = await one("SELECT details FROM audit_log WHERE action = 'account.delete' AND target_id = ?", [id]);
    expect(log.details).toBe('student: Test Unused');
  });

  it('an account with records is kept; the page lists why and offers Lock instead', async () => {
    const student = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.sscPresident]);
    const admin = await login('superadmin');
    const page = await admin.get(`/admin/accounts/${student.id}/edit`);
    expect(page.text).toContain('Lock it instead');
    expect(page.text).not.toContain('Yes, delete');
    const res = await post(admin, `/admin/accounts/${student.id}/delete`);
    expect(res.status).toBe(303);
    expect(await one('SELECT id FROM users WHERE id = ?', [student.id])).toBeTruthy();
  });

  it('the superadmin cannot delete their own account', async () => {
    const me = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.superadmin]);
    const res = await post(await login('superadmin'), `/admin/accounts/${me.id}/delete`);
    expect(res.status).toBe(303);
    expect(await one('SELECT id FROM users WHERE id = ?', [me.id])).toBeTruthy();
  });

  it('a delete without the CSRF token is refused', async () => {
    const id = await freshStudent('del2');
    const admin = await login('superadmin');
    const res = await admin.post(`/admin/accounts/${id}/delete`).type('form').send({});
    expect(res.status).toBe(403);
    expect(await one('SELECT id FROM users WHERE id = ?', [id])).toBeTruthy();
  });
});
