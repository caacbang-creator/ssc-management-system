// Slice 2 (C66): the Suspended status, the cover photo and the history field.
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

let ccs;
beforeAll(async () => {
  ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
});

describe('suspending an organization (C66)', () => {
  it('only the SASO head changes the status (403 for a moderator)', async () => {
    const res = await post(await login('sasoModerator'), `/saso/organizations/${ccs.id}/status`, { status: 'suspended', reason: 'x' });
    expect(res.status).toBe(403);
  });
  it('a suspension without a reason is refused; nothing changes', async () => {
    await post(await login('sasoAdmin'), `/saso/organizations/${ccs.id}/status`, { status: 'suspended', reason: '' });
    expect((await one('SELECT status FROM organizations WHERE id = ?', [ccs.id])).status).toBe('active');
  });
  it('with a reason it is suspended, and the President is told', async () => {
    const res = await post(await login('sasoAdmin'), `/saso/organizations/${ccs.id}/status`, { status: 'suspended', reason: 'Unliquidated funds from the last activity.' });
    expect(res.status).toBe(303);
    const org = await one('SELECT status, status_reason FROM organizations WHERE id = ?', [ccs.id]);
    expect(org).toMatchObject({ status: 'suspended', status_reason: 'Unliquidated funds from the last activity.' });
    const mika = await one('SELECT id FROM users WHERE email = ?', ['mika.delapena@my.cspc.edu.ph']);
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'SASO suspended CCS-CSC%'", [mika.id]);
    expect(Number(n.n)).toBe(1);
  });
  it('the public page stays, says it is suspended, and offers no Join button', async () => {
    const res = await request(app).get(`/orgs/${ccs.id}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Suspended by SASO');
    expect(res.text).not.toContain('Log in to join');
  });
  it('a student cannot join while it is suspended', async () => {
    // Liza has no CCS-CSC membership in the demo data, so any new row would come from this request
    const liza = await one('SELECT id FROM users WHERE email = ?', ['liza.ramos@my.cspc.edu.ph']);
    const count = async () => Number((await one('SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND user_id = ?', [ccs.id, liza.id])).n);
    const before = await count();
    expect(before).toBe(0);
    const res = await post(await login('liza'), `/orgs/${ccs.id}/join`);
    expect(res.status).toBe(404);   // C105: there is no join request any more
    expect(await count()).toBe(before);
  });
  it('its officers can look but not create or send (403 with the reason)', async () => {
    const president = await login('ccsPresident');
    expect((await president.get('/manage/announcements')).status).toBe(200);
    const res = await post(president, '/manage/announcements', { title: 'x', body: 'y', category: 'general' });
    expect(res.status).toBe(403);
    expect(res.text).toContain('Unliquidated funds');
    expect((await post(president, '/manage/events', { title: 'x' })).status).toBe(403);
    expect((await post(await login('ccsTreasurer'), '/manage/financial-reports', { title: 'x' })).status).toBe(403);
  });
  it('finishing a past event is still allowed (not refused for the suspension)', async () => {
    const res = await post(await login('ccsPresident'), '/manage/events/999999/complete', { documentation: 'x' });
    expect(res.status).not.toBe(403);
  });
  it('other organizations are not affected', async () => {
    const res = await post(await login('sscPro'), '/manage/announcements', { title: '', body: '' });
    expect(res.status).toBe(422);   // a normal validation error, not a suspension
  });
  it('lifting the suspension clears the reason and tells the President', async () => {
    await post(await login('sasoAdmin'), `/saso/organizations/${ccs.id}/status`, { status: 'active' });
    const org = await one('SELECT status, status_reason FROM organizations WHERE id = ?', [ccs.id]);
    expect(org).toMatchObject({ status: 'active', status_reason: null });
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE 'SASO lifted the suspension of CCS-CSC%'");
    expect(Number(n.n)).toBe(1);
    expect((await post(await login('ccsPresident'), '/manage/announcements', { title: '', body: '' })).status).toBe(422);
  });
});

describe('cover photo (C66)', () => {
  it('a fake image is refused (422)', async () => {
    const president = await login('sscPresident');
    const res = await president.post('/manage/org-profile/cover').field('_csrf', president.csrf)
      .attach('photo', Buffer.from('not an image'), { filename: 'cover.png', contentType: 'image/png' });
    expect(res.status).toBe(422);
  });
  it('a real image is saved and shown on the organization page', async () => {
    const president = await login('sscPresident');
    const res = await president.post('/manage/org-profile/cover').field('_csrf', president.csrf)
      .attach('photo', PNG, { filename: 'cover.png', contentType: 'image/png' });
    expect(res.status).toBe(303);
    const org = await one("SELECT cover_path FROM organizations WHERE acronym = 'SSC'");
    expect(org.cover_path).toMatch(/^\/uploads\/covers\/\d+-[0-9a-f]+\.png$/);
    expect((await request(app).get('/orgs/1')).text).toContain(org.cover_path);
  });
  it('only the President changes it (403)', async () => {
    const pro = await login('sscPro');
    const res = await pro.post('/manage/org-profile/cover').field('_csrf', pro.csrf)
      .attach('photo', PNG, { filename: 'cover.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });
});

describe('history and background (C66)', () => {
  it('is saved and shown on the About page; too long is 422', async () => {
    const president = await login('sscPresident');
    const about = await one('SELECT overview, mission, vision, goals FROM org_about WHERE org_id = 1');
    expect((await post(president, '/manage/about', { ...about, history: 'x'.repeat(5001) })).status).toBe(422);
    const history = 'Founded in the 1980s as the student body of the college.\n\nRenamed the Supreme Student Council later.';
    expect((await post(president, '/manage/about', { ...about, history })).status).toBe(303);
    const page = await request(app).get('/about?org=1');
    expect(page.text).toContain('History and background');
    expect(page.text).toContain('Renamed the Supreme Student Council later.');
  });
});
