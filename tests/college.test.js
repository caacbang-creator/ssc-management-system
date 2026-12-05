// C75: department, program, year level and section; Settings; an organization tied to a college takes
// only that college's students (councils and college clubs), the SSC stays open to everyone.
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;
const memberRow = async (acronym, email) => one(
  `SELECT m.status FROM org_members m JOIN users u ON u.id = m.user_id JOIN organizations o ON o.id = m.org_id
   WHERE o.acronym = ? AND u.email = ?`, [acronym, email]);
const student = (extra) => ({
  studentNo: '2026-88001', firstName: 'Ana', lastName: 'Villareal', email: 'ana.villareal@my.cspc.edu.ph',
  password: 'longpassword1', confirmPassword: 'longpassword1', consent: 'yes',
  college: 'CCS', program: 'BSIT', yearLevel: '1', section: '1A', ...extra
});
const noAccount = async () => expect(await one("SELECT id FROM users WHERE email = 'ana.villareal@my.cspc.edu.ph'")).toBeUndefined();

describe('registration asks for the school details (C75)', () => {
  it('the form lists departments, programs and year levels', async () => {
    const text = (await request(app).get('/register')).text;
    expect(text).toContain('College of Computer Studies');
    expect(text).toContain('value="BSHM"');
    expect(text).toContain('name="yearLevel"');
  });
  it('missing details, a program of another college, a bad year or section: 422, no account', async () => {
    expect((await post(await visitor(), '/register', student({ college: '' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', student({ program: 'BSHM' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', student({ yearLevel: '9' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', student({ section: '<b>' }))).status).toBe(422);
    await noAccount();
  });
  it('C93: an organization id typed into the form is ignored: the student joins the council of the department', async () => {
    const other = { studentNo: '2026-88009', firstName: 'Bert', lastName: 'Lagdameo', email: 'bert.lagdameo@my.cspc.edu.ph' };
    expect((await post(await visitor(), '/register', student({ ...other, orgId: String(await orgId('CTHBM-CSC')) }))).status).toBe(303);
    expect(await memberRow('CTHBM-CSC', other.email)).toBeUndefined();
    expect((await memberRow('CCS-CSC', other.email)).status).toBe('active');   // C93e: a member at once
  });
  it('valid: the details are saved', async () => {
    expect((await post(await visitor(), '/register', student())).status).toBe(303);
    const row = await one("SELECT college, program, year_level, section FROM users WHERE email = 'ana.villareal@my.cspc.edu.ph'");
    expect(row).toEqual({ college: 'CCS', program: 'BSIT', year_level: 1, section: '1A' });
    expect((await memberRow('CCS-CSC', 'ana.villareal@my.cspc.edu.ph')).status).toBe('active');   // C93e
    expect((await memberRow('SSC', 'ana.villareal@my.cspc.edu.ph')).status).toBe('active');
  });
});

describe('college organizations take only their own students (C75)', () => {
  it('a CTHBM student sees why on the CCS-CSC page, and a typed POST is refused', async () => {
    const rj = await login('sscTreasurer');   // CTHBM in the seed
    const page = (await rj.get(`/orgs/${await orgId('CCS-CSC')}`)).text;
    expect(page).toContain('takes only students of the College of Computer Studies');
    expect(page).not.toContain('Ask to join');
    await post(rj, `/orgs/${await orgId('CCS-CSC')}/join`, { joinAs: 'member' });
    expect(await memberRow('CCS-CSC', 'rjsernal@my.cspc.edu.ph')).toBeUndefined();
  });
  it('the same student can join their own college council and the SSC', async () => {
    const rj = await login('sscTreasurer');
    await post(rj, `/orgs/${await orgId('CTHBM-CSC')}/join`, { joinAs: 'member' });
    expect((await memberRow('CTHBM-CSC', 'rjsernal@my.cspc.edu.ph')).status).toBe('pending');
  });
  it('bulk add by the CCS President skips a student of another college', async () => {
    const res = await post(await login('ccsPresident'), '/manage/members/bulk', { studentNos: '2024-10005' });
    expect(res.status).toBe(303);
    expect(await memberRow('CCS-CSC', 'rjsernal@my.cspc.edu.ph')).toBeUndefined();
  });
});

describe('Settings (C75)', () => {
  const settings = (extra) => ({ firstName: 'Rj Patrick', lastName: 'Sernal', college: 'CTHBM', program: 'BSBA-FM', yearLevel: '3', section: '3A', ...extra });
  it('a student updates year level and section', async () => {
    const rj = await login('sscTreasurer');
    expect((await rj.get('/settings')).status).toBe(200);
    expect((await post(rj, '/settings', settings())).status).toBe(303);
    expect(await one("SELECT year_level, section FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).toEqual({ year_level: 3, section: '3A' });
  });
  it('a program of another college: 422', async () => {
    expect((await post(await login('sscTreasurer'), '/settings', settings({ program: 'BSIT' }))).status).toBe(422);
  });
  it('changing department while waiting to join CTHBM-CSC is refused (no going around the rule)', async () => {
    const res = await post(await login('sscTreasurer'), '/settings', settings({ college: 'CCS', program: 'BSIT' }));
    expect(res.status).toBe(422);
    expect((await one("SELECT college FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).college).toBe('CTHBM');
  });
  it('an office account cannot save school details (403); not logged in goes to /login', async () => {
    expect((await post(await login('sasoAdmin'), '/settings', settings())).status).toBe(403);
    const res = await (await visitor()).get('/settings');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
  });
});

describe('SASO sets an organization\'s college (C75)', () => {
  it('the head ties Buhi to CCS; the moderator cannot (403); the SSC stays open', async () => {
    const buhi = await orgId('BUHI-SC');
    expect((await post(await login('sasoModerator'), `/saso/organizations/${buhi}/college`, { college: 'CCS' })).status).toBe(403);
    expect((await post(await login('sasoAdmin'), `/saso/organizations/${buhi}/college`, { college: 'CCS' })).status).toBe(303);
    expect((await one('SELECT college FROM organizations WHERE id = ?', [buhi])).college).toBe('CCS');
    await post(await login('sasoAdmin'), '/saso/organizations/1/college', { college: 'CCS' });
    expect((await one('SELECT college FROM organizations WHERE id = 1')).college).toBeNull();
    await post(await login('sasoAdmin'), `/saso/organizations/${buhi}/college`, { college: 'XYZ' });
    expect((await one('SELECT college FROM organizations WHERE id = ?', [buhi])).college).toBe('CCS');
  });
});

describe('C93e: Settings is easy to find once logged in', () => {
  it('the header account menu and the dashboard link to My profile and Settings', async () => {
    const page = (await (await login('member')).get('/dashboard')).text;
    const menu = page.slice(page.indexOf('class="account-menu"'), page.indexOf('</details>', page.indexOf('class="account-menu"')));
    expect(menu).toContain('href="/profile"');
    expect(menu).toContain('href="/settings"');
    expect(menu).toContain('Log out');
    expect(page).toContain('<a class="btn btn-secondary" href="/settings">Settings</a>');
  });
  it('C93f: every logged-in student has the Menu button and its sidebar (Dashboard, Settings); no My dashboard pill', async () => {
    const agent = await login('member');
    const page = (await agent.get('/orgs')).text;
    expect(page).toContain('class="sidebar-toggle"');
    expect(page).toContain('href="/settings"');
    expect(page).not.toContain('class="nav-cta" href="/dashboard"');
    expect((await request(app).get('/orgs')).text).not.toContain('class="sidebar-toggle"');   // visitors: no menu
  });
});

