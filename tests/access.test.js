// Access control: login, system roles, positions per organization, and records of another organization.
// Read-only checks. The database is rebuilt first, so another test file's changes never matter.
const { pool, visitor, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('not logged in', () => {
  it.each(['/dashboard', '/manage/members', '/manage/financial-reports', '/saso', '/admin/accounts'])(
    '%s sends the visitor to /login',
    async (url) => {
      const res = await (await visitor()).get(url);
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe('/login');
    }
  );
  it.each(['/', '/orgs', '/orgs/1', '/about?org=1', '/about?org=2', '/events?org=1', '/announcements?org=1', '/documents?org=1', '/officers?org=1', '/calendar', '/forms', '/privacy'])(
    'public page %s is open (200)',
    async (url) => {
      // a returning visitor: a browser's very first visit to / opens the DAGITAB story instead (C98b)
      expect((await (await visitor()).get(url).set('Cookie', 'dagitab.welcomed=1')).status).toBe(200);
    }
  );
  it('published financial reports need a login; resolutions stay public (C62)', async () => {
    const report = await one("SELECT id, title FROM financial_reports WHERE status = 'published' AND org_id = 1 LIMIT 1");
    expect(report).toBeTruthy();
    const guest = await visitor();
    const detail = await guest.get(`/documents/financial-reports/${report.id}`);
    expect(detail.status).toBe(303);
    expect(detail.headers.location).toBe('/login');
    const list = await guest.get('/documents?org=1');
    expect(list.status).toBe(200);
    expect(list.text).not.toContain(report.title);   // no figures or titles in the page source
    expect(list.text).toContain('Log in to see them');
    const student = await login('student');
    expect((await student.get(`/documents/financial-reports/${report.id}`)).status).toBe(200);
    expect((await student.get('/documents?org=1')).text).toContain(report.title);
  });
  it('a pending organization is hidden from the public (404)', async () => {
    const [result] = await pool.query(
      "INSERT INTO organizations (name, acronym, category, status) VALUES ('Test Pending Organization', 'TEST-PEND', 'academic', 'pending')"
    );
    expect((await (await visitor()).get(`/orgs/${result.insertId}`)).status).toBe(404);
  });
  it('?org= that is not a number is a 404', async () => {
    expect((await (await visitor()).get('/about?org=1%20OR%201')).status).toBe(404);
  });
});

describe('positions inside an organization (wrong position -> 403)', () => {
  it('an ordinary member cannot open officer pages', async () => {
    const agent = await login('member');
    for (const url of ['/manage/events', '/manage/members', '/manage/financial-reports']) {
      expect((await agent.get(url)).status).toBe(403);
    }
  });
  it('a treasurer may open financial reports but not announcements or members', async () => {
    const agent = await login('ccsTreasurer');
    expect((await agent.get('/manage/financial-reports')).status).toBe(200);
    expect((await agent.get('/manage/announcements')).status).toBe(403);
    expect((await agent.get('/manage/members')).status).toBe(403);
  });
  it('SSC office duty needs an SSC position: a CCS-CSC officer is refused (concerns are per council, C52)', async () => {
    const agent = await login('ccsPresident');
    for (const url of ['/manage/duty', '/office/check-in']) {
      expect((await agent.get(url)).status).toBe(403);
    }
    // C111: borrowing is no longer SSC-only: the CCS-CSC President reaches CCS-CSC's own items and requests
    for (const url of ['/manage/transactions', '/manage/items']) {
      const res = await agent.get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain('CCS-CSC &middot;');
    }
  });
  it('the SSC President reaches the SSC services', async () => {
    const agent = await login('sscPresident');
    for (const url of ['/manage/members', '/manage/concerns', '/manage/transactions', '/manage/duty']) {
      expect((await agent.get(url)).status).toBe(200);
    }
  });
});

describe('another organization\'s record -> 404 (C28, C34)', () => {
  it('a CCS-CSC treasurer cannot open or delete an SSC financial report', async () => {
    const report = await one('SELECT id FROM financial_reports WHERE org_id = 1 ORDER BY id LIMIT 1');
    const agent = await login('ccsTreasurer');
    expect((await agent.get(`/manage/financial-reports/${report.id}`)).status).toBe(404);
    expect((await post(agent, `/manage/financial-reports/${report.id}/delete`)).status).toBe(404);
    expect(await one('SELECT id FROM financial_reports WHERE id = ?', [report.id])).toBeTruthy();
  });
  it('a CCS-CSC President cannot open SSC announcements or events', async () => {
    const announcement = await one('SELECT id FROM announcements WHERE org_id = 1 LIMIT 1');
    const event = await one('SELECT id FROM events WHERE org_id = 1 LIMIT 1');
    const agent = await login('ccsPresident');
    expect((await agent.get(`/manage/announcements/${announcement.id}`)).status).toBe(404);
    expect((await agent.get(`/manage/events/${event.id}`)).status).toBe(404);
  });
  it('a CCS-CSC President does not see SSC members, and cannot approve an SSC request', async () => {
    const sscRequest = await one("SELECT id FROM org_members WHERE org_id = 1 AND status = 'pending' LIMIT 1");
    const agent = await login('ccsPresident');
    expect((await agent.get('/manage/members')).text).not.toContain('Sumpay');
    expect((await post(agent, `/manage/members/${sscRequest.id}/approve`)).status).toBe(404);
    expect((await one('SELECT status FROM org_members WHERE id = ?', [sscRequest.id])).status).toBe('pending');
  });
  it('the organization switcher refuses an organization where the user is not an officer', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const agent = await login('sscPresident');
    expect((await post(agent, '/preferences/organization', { orgId: String(ccs.id) })).status).toBe(403);
  });
  it('an ordinary member of two organizations is an officer of neither (switcher refused)', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const agent = await login('member');   // Paolo: member of the SSC and of CCS-CSC
    expect((await post(agent, '/preferences/organization', { orgId: '1' })).status).toBe(403);
    expect((await post(agent, '/preferences/organization', { orgId: String(ccs.id) })).status).toBe(403);
  });
  it('an org_id sent in the form body is ignored (the active organization comes from the session)', async () => {
    const agent = await login('ccsTreasurer');
    const report = await one('SELECT id FROM financial_reports WHERE org_id = 1 ORDER BY id LIMIT 1');
    expect((await agent.get(`/manage/financial-reports/${report.id}?org_id=1`)).status).toBe(404);
  });
});

describe('system roles and separation of duties (C32)', () => {
  it('students and organization officers cannot open the SASO office', async () => {
    expect((await (await login('student')).get('/saso')).status).toBe(403);
    expect((await (await login('ccsPresident')).get('/saso')).status).toBe(403);
  });
  it('the superadmin manages accounts but never reviews organization records', async () => {
    const agent = await login('superadmin');
    expect((await agent.get('/admin/accounts')).status).toBe(200);
    expect((await agent.get('/saso')).status).toBe(403);
    expect((await agent.get('/saso/reviews/events')).status).toBe(403);
    expect((await agent.get('/manage/financial-reports')).status).toBe(403);
  });
  it('SASO staff cannot manage accounts', async () => {
    expect((await (await login('sasoAdmin')).get('/admin/accounts')).status).toBe(403);
  });
  it('only the SASO head sees the decisions log', async () => {
    expect((await (await login('sasoModerator')).get('/saso/audit')).status).toBe(403);
    expect((await (await login('sasoAdmin')).get('/saso/audit')).status).toBe(200);
  });
});
