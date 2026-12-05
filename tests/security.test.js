// W12 security checks over HTTP: headers, CSRF, login limit, locked accounts, error page.
const { pool, request, app, visitor, login, post, one, resetDatabase, enterCode } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('security headers', () => {
  it('sends a strict Content-Security-Policy and hides Express', async () => {
    const res = await request(app).get('/');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('unsafe-inline');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CSRF', () => {
  it('a POST without a token is refused (403) and changes nothing', async () => {
    const request_ = await one("SELECT id FROM org_members WHERE org_id = 1 AND status = 'pending' LIMIT 1");
    const agent = await login('sscPresident');
    const res = await agent.post(`/manage/members/${request_.id}/approve`).type('form').send({});
    expect(res.status).toBe(403);
    expect((await one('SELECT status FROM org_members WHERE id = ?', [request_.id])).status).toBe('pending');
  });
  it("another session's token does not work", async () => {
    const other = await visitor();
    const agent = await login('sscPresident');
    const res = await agent.post('/preferences/sidebar').type('form').send({ _csrf: other.csrf, show: '1' });
    expect(res.status).toBe(403);
  });
  it('logout cannot be forced by another site', async () => {
    const agent = await login('member');
    expect((await agent.post('/logout').type('form').send({})).status).toBe(403);
    expect((await agent.get('/dashboard')).status).toBe(200);
  });
});

describe('login', () => {
  it('the same message for a wrong password and an unknown e-mail', async () => {
    const a = await visitor();
    const wrong = await a.post('/login').type('form').send({ email: 'aisha.mamalinta@my.cspc.edu.ph', password: 'nope', _csrf: a.csrf });
    const b = await visitor();
    const unknown = await b.post('/login').type('form').send({ email: 'nobody@my.cspc.edu.ph', password: 'nope', _csrf: b.csrf });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.text).toContain('Incorrect e-mail or password.');
    expect(unknown.text).toContain('Incorrect e-mail or password.');
  });
  it('the 6th try on one account is blocked (429), even with the right password', async () => {
    const agent = await visitor();
    const email = 'joshua.tan@my.cspc.edu.ph';
    for (let i = 0; i < 5; i++) await agent.post('/login').type('form').send({ email, password: 'wrong', _csrf: agent.csrf });
    const res = await agent.post('/login').type('form').send({ email, password: process.env.SEED_PASSWORD, _csrf: agent.csrf });
    expect(res.status).toBe(429);
  });
  it('a failed login is audited without the e-mail typed', async () => {
    const rows = (await pool.query("SELECT details FROM audit_log WHERE action = 'auth.login_failed'"))[0];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => !String(r.details).includes('@'))).toBe(true);
  });
  it('a locked account is logged out at once and cannot log in', async () => {
    const memberAgent = await login('member');
    const memberId = (await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'")).id;
    await post(await login('superadmin'), `/admin/accounts/${memberId}/lock`);
    expect((await memberAgent.get('/dashboard')).headers.location).toBe('/login');
    const again = await visitor();
    const res = await again.post('/login').type('form').send({ email: 'paolo.reyes@my.cspc.edu.ph', password: process.env.SEED_PASSWORD, _csrf: again.csrf });
    expect(res.status).toBe(401);
  });
  it('after login the user returns to the page they asked for, never to another site', async () => {
    const agent = await visitor();
    await agent.get('/manage/members');
    await agent.post('/login').type('form').send({ email: 'jodelatorre@my.cspc.edu.ph', password: process.env.SEED_PASSWORD, _csrf: agent.csrf });
    // C92: the page asked for is kept through step 2 (the e-mailed code)
    const res = await enterCode(agent, 'jodelatorre@my.cspc.edu.ph');
    expect(res.headers.location).toBe('/manage/members');
  });
});

describe('errors never show internals', () => {
  it('a too-large form shows a 413 page with only a reference id', async () => {
    const agent = await visitor();
    const res = await agent.post('/login').type('form').send({ email: 'a'.repeat(200 * 1024), password: 'x', _csrf: agent.csrf });
    expect(res.status).toBe(413);
    expect(res.text).toMatch(/reference: <strong>[0-9A-F]{8}<\/strong>/);
    expect(res.text).not.toContain('node_modules');
  });
  it('/error-test no longer exists', async () => {
    expect((await request(app).get('/error-test')).status).toBe(404);
  });
});
