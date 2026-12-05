// C100 / C102: the superadmin edits any account's details and deletes accounts (removed if unused, erased if it has records).
const { pool, login, visitor, post, one, resetDatabase, ACCOUNTS, PASSWORD } = require('./helpers');
const userModel = require('../models/userModel');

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

  it('C102: an account WITH records is erased: no login, no personal data, records kept as "Deleted account"', async () => {
    const user = await one('SELECT id, student_no FROM users WHERE email = ?', [ACCOUNTS.sscPresident]);
    const [[before]] = await pool.query('SELECT COUNT(*) AS n FROM org_members WHERE user_id = ?', [user.id]);
    const recordsBefore = (await userModel.deleteBlockers(user.id)).filter((b) => b.table !== 'org_members');
    expect(recordsBefore.length).toBeGreaterThan(0);
    const admin = await login('superadmin');
    const page = await admin.get(`/admin/accounts/${user.id}/edit`);
    expect(page.text).toContain('erases the person');
    expect(page.text).toContain('Yes, delete');
    const res = await post(admin, `/admin/accounts/${user.id}/delete`);
    expect(res.status).toBe(303);

    const row = await one('SELECT first_name, last_name, email, student_no, is_active, college, deleted_at FROM users WHERE id = ?', [user.id]);
    expect(row).toMatchObject({ first_name: 'Deleted', last_name: 'account', email: `deleted-${user.id}@deleted.invalid`, student_no: null, is_active: 0, college: null });
    expect(row.deleted_at).not.toBeNull();
    // the records stay, pointing to the erased row
    const recordsAfter = (await userModel.deleteBlockers(user.id)).filter((b) => b.table !== 'org_members');
    expect(recordsAfter).toEqual(recordsBefore);
    // this year's memberships end; earlier years stay as history
    const [[after]] = await pool.query('SELECT COUNT(*) AS n FROM org_members WHERE user_id = ?', [user.id]);
    expect(after.n).toBeLessThan(before.n);
    // the old login no longer works, and the account is gone from the superadmin's pages
    const v = await visitor();
    const attempt = await v.post('/login').type('form').send({ email: ACCOUNTS.sscPresident, password: PASSWORD, _csrf: v.csrf });
    expect(attempt.headers.location || '').not.toBe('/dashboard');
    expect((await admin.get(`/admin/accounts/${user.id}/edit`)).status).toBe(404);
    expect((await post(admin, `/admin/accounts/${user.id}/unlock`)).status).toBe(404);
    expect((await admin.get(`/admin/accounts?q=${user.student_no}`)).text).not.toContain(`/admin/accounts/${user.id}/edit`);
    const log = await one("SELECT details FROM audit_log WHERE action = 'account.delete' AND target_id = ?", [user.id]);
    expect(log.details).toContain('(records kept)');
  });

  it('C102a: every row of the Accounts list has a Delete button (with a confirm), except your own', async () => {
    const admin = await login('superadmin');
    const me = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.superadmin]);
    const staffId = (await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.sasoModerator])).id;
    const page = (await admin.get('/admin/accounts')).text;
    expect(page).toContain(`action="/admin/accounts/${staffId}/delete"`);
    expect(page).not.toContain(`action="/admin/accounts/${me.id}/delete"`);
    const id = await freshStudent('del3');
    const res = await post(admin, `/admin/accounts/${id}/delete`, { q: 'test.unused' });
    expect(res.headers.location).toBe('/admin/accounts?q=test.unused');
    expect(await one('SELECT id FROM users WHERE id = ?', [id])).toBeUndefined();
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
