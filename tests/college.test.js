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
    expect((await memberRow('CCS-CSC', other.email)).status).toBe('pending');   // C105: its Governor confirms
  });
  it('valid: the details are saved', async () => {
    expect((await post(await visitor(), '/register', student())).status).toBe(303);
    const row = await one("SELECT college, program, year_level, section FROM users WHERE email = 'ana.villareal@my.cspc.edu.ph'");
    expect(row).toEqual({ college: 'CCS', program: 'BSIT', year_level: 1, section: '1A' });
    expect((await memberRow('CCS-CSC', 'ana.villareal@my.cspc.edu.ph')).status).toBe('pending');   // C105: the Governor confirms
    expect(await memberRow('SSC', 'ana.villareal@my.cspc.edu.ph')).toBeUndefined();
  });
});

describe('college organizations take only their own students (C75)', () => {
  it('a CTHBM student sees how CCS-CSC takes members (no join form), and a typed POST is 404 (C105)', async () => {
    const rj = await login('sscTreasurer');   // CTHBM in the seed
    const page = (await rj.get(`/orgs/${await orgId('CCS-CSC')}`)).text;
    expect(page).toContain('CCS students join when they sign up');
    expect(page).not.toContain('Ask to join');
    expect((await post(rj, `/orgs/${await orgId('CCS-CSC')}/join`, { joinAs: 'member' })).status).toBe(404);
    expect(await memberRow('CCS-CSC', 'rjsernal@my.cspc.edu.ph')).toBeUndefined();
  });
  it('an invitation by the CCS President skips a student of another college', async () => {
    const res = await post(await login('ccsPresident'), '/manage/members/invite', { studentNos: '2024-10005' });
    expect(res.status).toBe(303);
    expect(await memberRow('CCS-CSC', 'rjsernal@my.cspc.edu.ph')).toBeUndefined();
    expect(await one("SELECT i.id FROM org_invitations i JOIN users u ON u.id = i.user_id WHERE u.email = 'rjsernal@my.cspc.edu.ph'")).toBeUndefined();
  });
});

describe('Settings (C75, C106): a student changes only their name', () => {
  const settings = (extra) => ({ firstName: 'Rj Patrick', lastName: 'Sernal', college: 'CCS', program: 'BSIT', yearLevel: '4', section: '4Z', ...extra });
  it('the page shows the school details as text, with no fields to change them', async () => {
    const text = (await (await login('sscTreasurer')).get('/settings')).text;
    expect(text).toContain('Ask the SASO office to correct it');
    expect(text).not.toContain('name="college"');
    expect(text).not.toContain('name="program"');
  });
  it('the name is saved; school details sent anyway are ignored', async () => {
    const before = await one("SELECT college, program, year_level, section FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'");
    expect((await post(await login('sscTreasurer'), '/settings', settings({ firstName: 'Rj' }))).status).toBe(303);
    expect((await one("SELECT first_name FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).first_name).toBe('Rj');
    expect(await one("SELECT college, program, year_level, section FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).toEqual(before);
  });
  it('an empty name is 422', async () => {
    expect((await post(await login('sscTreasurer'), '/settings', settings({ firstName: '' }))).status).toBe(422);
  });
  it('an office account cannot save (403); not logged in goes to /login', async () => {
    expect((await post(await login('sasoAdmin'), '/settings', settings())).status).toBe(403);
    const res = await (await visitor()).get('/settings');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
  });
});

describe('SASO (head or staff) and the superadmin correct school details (C106)', () => {
  const rjId = async () => (await one("SELECT id FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).id;
  it('SASO staff find the student; a student is refused (403); an office account is 404', async () => {
    const staff = await login('sasoModerator');
    expect((await staff.get('/saso/students?q=Sernal')).text).toContain(`/saso/students/${await rjId()}`);
    expect((await staff.get(`/saso/students/${await rjId()}`)).status).toBe(200);
    expect((await (await login('student')).get('/saso/students')).status).toBe(403);
    const office = await one('SELECT id FROM users WHERE email = ?', ['saso.staff.demo@cspc.edu.ph']);
    expect((await staff.get(`/saso/students/${office.id}`)).status).toBe(404);
  });
  it('a program of another college is 422', async () => {
    const res = await post(await login('sasoModerator'), `/saso/students/${await rjId()}`, { college: 'CTHBM', program: 'BSIT', yearLevel: '3', section: '3A' });
    expect(res.status).toBe(422);
  });
  it('a new department moves the council membership: the old one ends, the new council waits for its Governor', async () => {
    await pool.query(
      "INSERT IGNORE INTO org_members (org_id, user_id, school_year, status) VALUES (?, ?, ?, 'pending')",
      [await orgId('CTHBM-CSC'), await rjId(), app.locals.schoolYearOf()]);
    const res = await post(await login('sasoModerator'), `/saso/students/${await rjId()}`, { college: 'CCS', program: 'BSIT', yearLevel: '3', section: '3a' });
    expect(res.status).toBe(303);
    expect(await one('SELECT college, program, year_level, section FROM users WHERE id = ?', [await rjId()])).toEqual({ college: 'CCS', program: 'BSIT', year_level: 3, section: '3A' });
    expect(await memberRow('CTHBM-CSC', 'rjsernal@my.cspc.edu.ph')).toBeUndefined();
    expect((await memberRow('CCS-CSC', 'rjsernal@my.cspc.edu.ph')).status).toBe('pending');
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [await rjId()]);
    expect(note.message).toContain('Your school details were updated by SASO');
  });
  it('refused while the student is an officer of an organization of the old college', async () => {
    const rafael = await one("SELECT id FROM users WHERE email = 'rafael.odicta@my.cspc.edu.ph'");   // CCS-CSC treasurer
    const res = await post(await login('sasoAdmin'), `/saso/students/${rafael.id}`, { college: 'CAS', program: 'BSMath', yearLevel: '2', section: '2A' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('officer of CCS-CSC');
    expect((await one('SELECT college FROM users WHERE id = ?', [rafael.id])).college).toBe('CCS');
  });
  it('the superadmin changes them on Edit account', async () => {
    const id = await rjId();
    const u = await one('SELECT first_name, last_name, email, student_no FROM users WHERE id = ?', [id]);
    const res = await post(await login('superadmin'), `/admin/accounts/${id}`, {
      firstName: u.first_name, lastName: u.last_name, email: u.email, studentNo: u.student_no,
      college: 'CCS', program: 'BSIT', yearLevel: '4', section: '4B'
    });
    expect(res.status).toBe(303);
    expect(await one('SELECT year_level, section FROM users WHERE id = ?', [id])).toEqual({ year_level: 4, section: '4B' });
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

