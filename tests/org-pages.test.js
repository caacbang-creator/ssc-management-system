// Every organization's content stays inside that organization (C46).
const { pool, request, app, login, one, resetDatabase } = require('./helpers');

beforeAll(async () => {
  await resetDatabase();
  // A fake published CCS-CSC announcement, to check it never shows on the SSC's pages
  const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
  const author = await one("SELECT user_id FROM org_members WHERE org_id = ? AND position = 'president' LIMIT 1", [ccs.id]);
  await pool.query(
    `INSERT INTO announcements (org_id, title, category, body, news_date, status, created_by, published_at)
     VALUES (?, 'CCS sample hackathon news', 'general', 'Fake test text.', CURDATE(), 'published', ?, NOW())`,
    [ccs.id, author.user_id]
  );
});
afterAll(() => pool.end());

describe('one organization at a time', () => {
  it.each(['/announcements', '/events', '/about', '/officers', '/documents'])(
    '%s without ?org= sends the visitor to choose an organization', async (url) => {
      const res = await request(app).get(url);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/orgs');
    }
  );
  it('the SSC news page shows only SSC news', async () => {
    const res = await request(app).get('/announcements?org=1');
    expect(res.text).toContain('Enrollment advisory for the second semester');
    expect(res.text).not.toContain('CCS sample hackathon news');
  });
  it('the CCS-CSC news page shows only CCS-CSC news', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const res = await request(app).get(`/announcements?org=${ccs.id}`);
    expect(res.text).toContain('CCS sample hackathon news');
    expect(res.text).not.toContain('Enrollment advisory for the second semester');
  });
  it('a search stays inside the organization (hidden org field, pager keeps it)', async () => {
    const res = await request(app).get('/announcements?org=1');
    expect(res.text).toContain('<input type="hidden" name="org" value="1">');
    expect((await request(app).get('/announcements?org=1&q=hackathon')).text).not.toContain('CCS sample hackathon news');
  });
  it('an unknown or hidden organization is a 404', async () => {
    expect((await request(app).get('/announcements?org=99999')).status).toBe(404);
    expect((await request(app).get('/events?org=abc')).status).toBe(404);
  });
});

describe('menus', () => {
  it('the SASO menu no longer has one organization\'s News, Events or Documents', async () => {
    const res = await request(app).get('/').set('Cookie', 'dagitab.welcomed=1');   // a returning visitor (C98b)
    expect(res.text).not.toMatch(/href="\/(announcements|events|documents|transactions)"/);
    expect(res.text).toContain('href="/calendar"');
    expect(res.text).toContain('href="/concerns"');   // every council's concerns (C52)
    expect(res.text).not.toContain('Enrollment advisory for the second semester');   // no mixed news feed
  });
  it('an organization page shows its own bar; every bar sends concerns to that council; only the SSC has Services', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const ccsPage = (await request(app).get(`/orgs/${ccs.id}`)).text;
    expect(ccsPage).toContain(`href="/announcements?org=${ccs.id}"`);
    expect(ccsPage).toContain(`href="/concerns/new?org=${ccs.id}"`);
    expect(ccsPage).not.toContain('href="/transactions"');
    const sscPage = (await request(app).get('/orgs/1')).text;
    expect(sscPage).toContain('href="/concerns/new?org=1"');
    expect(sscPage).toContain('href="/transactions"');
  });
  it('one announcement shows the bar of its own organization, whatever the address says', async () => {
    const a = await one("SELECT id, org_id FROM announcements WHERE title = 'CCS sample hackathon news'");
    const res = await request(app).get(`/announcements/${a.id}?org=1`);
    expect(res.text).toContain(`href="/announcements?org=${a.org_id}"`);
    expect(res.text).not.toContain('href="/announcements?org=1"');
  });
  it('the SSC services pages show the SSC bar', async () => {
    const res = await (await login('student')).get('/transactions');
    expect(res.status).toBe(200);
    expect(res.text).toContain('href="/announcements?org=1"');
  });
});

// C109: the "Have a question?" box and the footer's contact column follow the organization of the page
describe('C109: questions and the footer go to the organization shown', () => {
  it("another council's announcement asks that council, and its footer is that council's", async () => {
    const a = await one("SELECT id, org_id FROM announcements WHERE title = 'CCS sample hackathon news'");
    const page = (await request(app).get(`/announcements/${a.id}`)).text;
    expect(page).toContain(`href="/concerns/new?org=${a.org_id}">Ask CCS-CSC`);
    expect(page).not.toContain('Ask the SSC');
    expect(page).toContain('Talk to CCS-CSC');
    expect(page).toContain(`href="/officers?org=${a.org_id}">Officers of CCS-CSC`);
    expect(page).not.toContain('sscservices@cspc.edu.ph');
  });

  it("an SSC announcement keeps the SSC's; pages of no organization talk to SASO (C110)", async () => {
    const ssc = await one("SELECT id FROM announcements WHERE org_id = 1 AND status = 'published' LIMIT 1");
    const page = (await request(app).get(`/announcements/${ssc.id}`)).text;
    expect(page).toContain('Ask the SSC');
    expect(page).toContain('Talk to the SSC');
    const privacy = (await request(app).get('/privacy')).text;
    expect(privacy).toContain('Talk to SASO');
    expect(privacy).toContain('href="/dagi">Ask DAGI');
    expect(privacy).not.toContain('sscservices@cspc.edu.ph');
    // C110: the footer shows the DAGITAB mark, not the SSC logo; no SSC-only quick link
    const footer = privacy.slice(privacy.indexOf('<footer'));
    expect(footer).toContain('/img/dagitab-logo.png');
    expect(footer).not.toContain('/img/SSC.png');
    expect(footer).not.toContain('SSC reports and resolutions');
  });

  it('membership is by invitation (C105), so the end of a council page explains how to join', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const page = (await request(app).get(`/officers?org=${ccs.id}`)).text;
    expect(page).toContain('How to join');
    expect(page).not.toContain('Ask to join');
  });
});
