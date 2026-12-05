// F1 features: calendar (FR-CAL-01), notifications (FR-NOT-01/02), My data (FR-PRV-02),
// change password (FR-ACC-01). The test database is rebuilt first.
const { pool, request, app, visitor, login, post, one, resetDatabase, enterCode } = require('./helpers');
const { buildWeeks, readMonth } = require('../routes/calendar');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('calendar (FR-CAL-01)', () => {
  it('a month grid always has whole weeks, Sunday first', () => {
    const weeks = buildWeeks(2026, 10, []);   // November 2026 starts on a Sunday
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0].date).toBe('2026-11-01');
    expect(weeks.flat().filter((c) => c.inMonth).length).toBe(30);
  });
  it('a typed month that is not YYYY-MM falls back to this month', () => {
    const now = new Date();
    expect(readMonth("2026-13' OR 1=1")).toEqual({ year: now.getFullYear(), month: now.getMonth() });
    expect(readMonth('2026-02')).toEqual({ year: 2026, month: 1 });
  });
  it('is public and shows a published event of this month', async () => {
    const e = await one("SELECT id, title, DATE_FORMAT(event_date, '%Y-%m') AS m FROM events WHERE title = 'Leadership Training Seminar'");
    const res = await request(app).get(`/calendar?month=${e.m}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain(e.title);
  });
  it('never shows a draft or an event still waiting for SASO', async () => {
    const e = await one("SELECT title, DATE_FORMAT(event_date, '%Y-%m') AS m FROM events WHERE status = 'saso_review' LIMIT 1");
    const res = await request(app).get(`/calendar?month=${e.m}`);
    expect(res.text).not.toContain(e.title);
  });
  it('the organization filter shows only that organization; an unknown id is ignored', async () => {
    const e = await one("SELECT DATE_FORMAT(event_date, '%Y-%m') AS m FROM events WHERE title = 'Leadership Training Seminar'");
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    expect((await request(app).get(`/calendar?month=${e.m}&org=${ccs.id}`)).text).not.toContain('Leadership Training Seminar');
    expect((await request(app).get(`/calendar?month=${e.m}&org=99999`)).text).toContain('Leadership Training Seminar');
  });
});

describe('notifications (FR-NOT-01/02)', () => {
  it('approving a membership puts a notification in the student\'s inbox', async () => {
    const request_ = await one("SELECT m.id, m.user_id FROM org_members m WHERE m.org_id = 1 AND m.status = 'pending' LIMIT 1");
    await post(await login('sscPresident'), `/manage/members/${request_.id}/approve`);
    const n = await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', [request_.user_id]);
    expect(Number(n.n)).toBe(1);
  });
  it('a SASO return tells the event\'s author; the header shows the unread number', async () => {
    const demo = await one("SELECT id, created_by FROM events WHERE title = 'Web Development Workshop'");
    await post(await login('sasoModerator'), `/saso/reviews/events/${demo.id}/return`, { remarks: 'Add the program flow.' });
    const author = await login('ccsPresident');
    const page = await author.get('/notifications');
    expect(page.text).toContain('Web Development Workshop');
    expect((await author.get('/dashboard')).text).toMatch(/Notifications, \d+ unread/);
  });
  it('nobody is told about their own action', async () => {
    const before = await one("SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'jodelatorre@my.cspc.edu.ph'");
    const ann = await one("SELECT id FROM announcements WHERE org_id = 1 AND status = 'pending' LIMIT 1");
    if (ann) await post(await login('sscPresident'), `/manage/announcements/${ann.id}/approve`);
    const after = await one("SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'jodelatorre@my.cspc.edu.ph'");
    expect(Number(after.n)).toBe(Number(before.n));
  });
  it('"Mark all as read" is a POST and only marks the user\'s own', async () => {
    const author = await login('ccsPresident');
    const mika = await one("SELECT id FROM users WHERE email = 'mika.delapena@my.cspc.edu.ph'");
    const others = await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id <> ? AND is_read = 0', [mika.id]);
    expect((await post(author, '/notifications/read-all')).status).toBe(303);
    expect(Number((await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', [mika.id])).n)).toBe(0);
    expect(Number((await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id <> ? AND is_read = 0', [mika.id])).n)).toBe(Number(others.n));
  });
  it('the inbox needs a login', async () => {
    expect((await (await visitor()).get('/notifications')).headers.location).toBe('/login');
  });
});

describe('My data (FR-PRV-02)', () => {
  it('downloads the user\'s own data as a file, without the password hash', async () => {
    const res = await (await login('member')).get('/profile/data');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('my-data.json');
    expect(res.headers['cache-control']).toBe('no-store');
    const data = JSON.parse(res.text);
    expect(data.profile.email).toBe('paolo.reyes@my.cspc.edu.ph');
    expect(data.memberships.length).toBe(2);
    expect(res.text).not.toContain('password');
    expect(res.text).not.toContain('$2b$');
  });
  it('contains nobody else\'s concerns', async () => {
    const data = JSON.parse((await (await login('member')).get('/profile/data')).text);
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    const own = await one('SELECT COUNT(*) AS n FROM concerns WHERE user_id = ?', [paolo.id]);
    expect(data.concerns.length).toBe(Number(own.n));
  });
  it('needs a login', async () => {
    expect((await (await visitor()).get('/profile/data')).headers.location).toBe('/login');
  });
});

describe('change password (FR-ACC-01)', () => {
  it('a wrong current password is refused (422) and nothing changes', async () => {
    const agent = await login('student');
    const res = await post(agent, '/profile/password', { currentPassword: 'wrong', password: 'brand-new-pass', confirmPassword: 'brand-new-pass' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Your current password is not correct.');
    expect(res.text).not.toContain('brand-new-pass');   // passwords are never sent back
  });
  it('a short or mismatched new password is refused (422)', async () => {
    const agent = await login('student');
    const pw = process.env.SEED_PASSWORD;
    expect((await post(agent, '/profile/password', { currentPassword: pw, password: 'short', confirmPassword: 'short' })).status).toBe(422);
    expect((await post(agent, '/profile/password', { currentPassword: pw, password: 'long-enough-1', confirmPassword: 'long-enough-2' })).status).toBe(422);
  });
  it('a good change keeps this device logged in, logs out the others, and the new password works', async () => {
    const other = await login('student');
    const agent = await login('student');
    const res = await post(agent, '/profile/password', { currentPassword: process.env.SEED_PASSWORD, password: 'brand-new-pass', confirmPassword: 'brand-new-pass' });
    expect(res.status).toBe(303);
    expect((await agent.get('/dashboard')).status).toBe(200);
    expect((await other.get('/dashboard')).headers.location).toBe('/login');
    const fresh = await visitor();
    const relog = await fresh.post('/login').type('form').send({ email: 'aisha.mamalinta@my.cspc.edu.ph', password: 'brand-new-pass', _csrf: fresh.csrf });
    expect(relog.headers.location).toBe('/dashboard');   // C92a: a demo account, two-step off
  });
  it('the change is audited', async () => {
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.password_change'")).n)).toBe(1);
  });
});

describe('locking an account logs it out everywhere at once', () => {
  it('the locked user\'s sessions are deleted', async () => {
    await login('member');
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    await post(await login('superadmin'), `/admin/accounts/${paolo.id}/lock`);
    const left = await one("SELECT COUNT(*) AS n FROM sessions WHERE JSON_EXTRACT(data, '$.userId') = ?", [paolo.id]);
    expect(Number(left.n)).toBe(0);
  });
});
