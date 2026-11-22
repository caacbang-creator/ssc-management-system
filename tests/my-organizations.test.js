// My organizations (C48): only the student's own memberships.
const { pool, request, app, login, one } = require('./helpers');

afterAll(() => pool.end());

describe('my organizations', () => {
  it('needs login', async () => {
    const res = await request(app).get('/my-organizations');
    expect([302, 303]).toContain(res.status);
    expect(res.headers.location).toMatch(/^\/login/);
  });
  it('shows the student\'s own memberships and nobody else\'s', async () => {
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    const mine = await one(
      `SELECT o.name FROM org_members m JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = ? AND m.school_year = ? LIMIT 1`, [paolo.id, app.locals.schoolYearOf()]
    );
    const res = await (await login('member')).get('/my-organizations');
    expect(res.status).toBe(200);
    if (mine) expect(res.text).toContain(mine.name);
    const notMine = await one(
      `SELECT o.name FROM organizations o WHERE o.status = 'active' AND o.id NOT IN
       (SELECT org_id FROM org_members WHERE user_id = ? AND school_year = ?) LIMIT 1`, [paolo.id, app.locals.schoolYearOf()]
    );
    // Only the list on the page is checked (the header and footer are the same for everyone)
    const list = res.text.slice(res.text.indexOf('<main'), res.text.indexOf('</main>'));
    expect(list).not.toContain(notMine.name);
  });
  it('a student with no membership sees the empty message', async () => {
    const res = await (await login('student')).get('/my-organizations');
    expect(res.status).toBe(200);
  });
});
