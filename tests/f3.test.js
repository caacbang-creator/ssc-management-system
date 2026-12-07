// F3 features (C44): session-expiry message, SASO notes, forms, dues, archive, PDF certificate.
const path = require('path');
const fs = require('fs');
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');
const { isPastYear } = require('../routes/sasoArchive');
const { toWinAnsi } = require('../pdf');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('session-expiry message (FR-SES-01)', () => {
  it('after a login, a missing session says "logged out after 2 hours"', async () => {
    // A browser that logged in before keeps the marker cookie; its session is gone
    const res = await request(app).get('/dashboard').set('Cookie', 'ssc.seen=1');
    expect(res.headers.location).toBe('/login');
    const cookie = res.headers['set-cookie'].join(';');
    const page = await request(app).get('/login').set('Cookie', cookie);
    expect(page.text).toContain('logged out after 2 hours without activity');
  });
  it('someone who never logged in just sees "Please log in"', async () => {
    const res = await request(app).get('/dashboard');
    const page = await request(app).get('/login').set('Cookie', res.headers['set-cookie'].join(';'));
    expect(page.text).toContain('Please log in to continue.');
  });
  it('logging out on purpose removes the marker', async () => {
    const agent = await login('member');
    const res = await post(agent, '/logout');
    expect((res.headers['set-cookie'] || []).join(';')).toMatch(/ssc\.seen=;/);
  });
});

describe('SASO notes (FR-NTE-01)', () => {
  it('SASO staff add a note; it shows on the SASO page', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const staff = await login('sasoModerator');
    expect((await post(staff, `/saso/organizations/${ccs.id}/notes`, { body: 'Second warning about the report.' })).status).toBe(303);
    expect((await staff.get(`/saso/organizations/${ccs.id}`)).text).toContain('Second warning about the report.');
  });
  it('nobody outside SASO can add or read notes', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    expect((await post(await login('ccsPresident'), `/saso/organizations/${ccs.id}/notes`, { body: 'x' })).status).toBe(403);
    expect((await (await login('superadmin')).get(`/saso/organizations/${ccs.id}`)).status).toBe(403);
    expect((await (await login('ccsPresident')).get(`/orgs/${ccs.id}`)).text).not.toContain('Reminded the President');
  });
  it('an empty note is refused', async () => {
    await post(await login('sasoModerator'), '/saso/organizations/1/notes', { body: '' });
    expect(Number((await one('SELECT COUNT(*) AS n FROM org_notes WHERE org_id = 1')).n)).toBe(0);
  });
});

describe('SASO forms (FR-FRM-01)', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
  it('the SASO head publishes a real PDF; it appears on the public Forms page', async () => {
    const head = await login('sasoAdmin');
    const res = await head.post('/saso/forms').field('_csrf', head.csrf).field('title', 'Activity Proposal Form')
      .attach('file', pdf, { filename: 'proposal.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(303);
    const page = (await request(app).get('/forms')).text;
    expect(page).toContain('Activity Proposal Form');
    // C104: a card with the file size, a Download button and a search box
    expect(page).toMatch(/PDF &middot; \d+ KB/);
    expect(page).toContain('Download<span class="visually-hidden"> Activity Proposal Form</span>');
    expect(page).toContain('data-live-filter="#form-list > li"');
  });
  it('a fake PDF (wrong first bytes) is refused and not kept', async () => {
    const head = await login('sasoAdmin');
    const before = fs.readdirSync(path.join(__dirname, '..', 'public', 'uploads', 'forms')).length;
    const res = await head.post('/saso/forms').field('_csrf', head.csrf).field('title', 'Fake')
      .attach('file', Buffer.from('MZ not a pdf'), { filename: 'virus.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(422);
    await new Promise((ok) => setTimeout(ok, 200));
    expect(fs.readdirSync(path.join(__dirname, '..', 'public', 'uploads', 'forms')).length).toBe(before);
  });
  it('only the SASO head can upload', async () => {
    const staff = await login('sasoModerator');
    const res = await staff.post('/saso/forms').field('_csrf', staff.csrf).field('title', 'x')
      .attach('file', pdf, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(403);
  });
  afterAll(async () => {
    // Remove the uploaded test files
    for (const f of (await pool.query('SELECT file_path FROM saso_forms'))[0]) {
      fs.rmSync(path.join(__dirname, '..', 'public', f.file_path), { force: true });
    }
  });
});

describe('membership dues (FR-DUE-01)', () => {
  it('the Treasurer records a payment; a member sees only their own', async () => {
    const aisha = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    const treasurer = await login('ccsTreasurer');
    expect((await post(treasurer, `/manage/dues/${paolo.id}`, { amount: '75.50', paid_on: '2026-11-01' })).status).toBe(303);
    const profile = await (await login('member')).get('/profile');
    expect(profile.text).toContain('₱75.50');
    // Aisha's request to CCS-CSC is still pending: she is not an active member, so nothing is recorded
    expect((await post(treasurer, `/manage/dues/${aisha.id}`, { amount: '50', paid_on: '2026-11-01' })).status).toBe(404);
  });
  it('bad amounts and future dates are 422', async () => {
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    const treasurer = await login('ccsTreasurer');
    expect((await post(treasurer, `/manage/dues/${paolo.id}`, { amount: '-5', paid_on: '2026-11-01' })).status).toBe(422);
    expect((await post(treasurer, `/manage/dues/${paolo.id}`, { amount: '50', paid_on: '2099-01-01' })).status).toBe(422);
  });
  it('another organization\'s member is not found (404); a member cannot open the page (403)', async () => {
    const liza = await one("SELECT id FROM users WHERE email = 'liza.ramos@my.cspc.edu.ph'");
    expect((await post(await login('ccsTreasurer'), `/manage/dues/${liza.id}`, { amount: '50', paid_on: '2026-11-01' })).status).toBe(404);
    expect((await (await login('member')).get('/manage/dues')).status).toBe(403);
  });
});

describe('archive (FR-ARC-01)', () => {
  it('only a year that has ended can be closed', () => {
    expect(isPastYear('2025-2026', '2026-2027')).toBe(true);
    expect(isPastYear('2026-2027', '2026-2027')).toBe(false);
    expect(isPastYear('2027-2028', '2026-2027')).toBe(false);
    expect(isPastYear('2025-2027', '2026-2027')).toBe(false);
  });
  it('closing a year makes its reports read-only, even inside the SQL', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const treasurer = await one("SELECT id FROM users WHERE email = 'rafael.odicta@my.cspc.edu.ph'");
    const [old] = await pool.query(
      "INSERT INTO financial_reports (org_id, title, school_year, period_start, period_end, status, created_by) VALUES (?, 'Last year draft', '2025-2026', '2026-03-01', '2026-03-31', 'draft', ?)",
      [ccs.id, treasurer.id]
    );
    const head = await login('sasoAdmin');
    expect((await post(head, '/saso/archive/close', { school_year: '2026-2027' })).status).toBe(303);
    expect(await one("SELECT school_year FROM closed_school_years WHERE school_year = '2026-2027'")).toBeUndefined();
    await post(head, '/saso/archive/close', { school_year: '2025-2026' });
    expect(await one("SELECT school_year FROM closed_school_years WHERE school_year = '2025-2026'")).toBeTruthy();
    // The draft of the closed year can no longer be sent or deleted
    const raf = await login('ccsTreasurer');
    await post(raf, `/manage/financial-reports/${old.insertId}/submit`);
    await post(raf, `/manage/financial-reports/${old.insertId}/delete`);
    expect((await one('SELECT status FROM financial_reports WHERE id = ?', [old.insertId])).status).toBe('draft');
  });
  it('a new report for a closed year is refused (422)', async () => {
    const res = await post(await login('ccsTreasurer'), '/manage/financial-reports', {
      title: 'Late report', school_year: '2025-2026', period_start: '2026-04-01', period_end: '2026-04-30', notes: ''
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('closed by SASO');
  });
  it('the archive page lists the closed year; staff can read it but not close', async () => {
    const staff = await login('sasoModerator');
    expect((await staff.get('/saso/archive/2025-2026')).text).toContain('Last year draft');
    expect((await post(staff, '/saso/archive/close', { school_year: '2024-2025' })).status).toBe(403);
    // C81: a year that ended but is not closed is readable too; a future year is not
    const open = await staff.get('/saso/archive/2024-2025');
    expect(open.status).toBe(200);
    expect(open.text).toContain('not closed yet');
    expect((await staff.get('/saso/archive/2099-2100')).status).toBe(404);
  });
});

describe('PDF certificate (FR-PDF-01)', () => {
  it('an attendee downloads a real PDF with their name', async () => {
    const assembly = await one("SELECT id FROM events WHERE title = 'Freshmen Welcome Assembly'");
    const res = await (await login('member')).get(`/events/${assembly.id}/certificate.pdf`).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    const text = res.body.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Paolo Reyes');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
  it('a non-attendee gets 404', async () => {
    const assembly = await one("SELECT id FROM events WHERE title = 'Freshmen Welcome Assembly'");
    expect((await (await login('ccsPresident')).get(`/events/${assembly.id}/certificate.pdf`)).status).toBe(404);
  });
  it('text is converted to the font\'s encoding; unknown characters become "?"', () => {
    expect(toWinAnsi('Dela Peña')).toBe('Dela Peña');
    expect(toWinAnsi('It’s')).toBe("It's");
    expect(toWinAnsi('日本')).toBe('??');
  });
});
