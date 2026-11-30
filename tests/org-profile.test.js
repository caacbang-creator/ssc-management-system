// An organization's own profile and logo (CLAUDE.md §4a, FR-DIR-01).
const path = require('path');
const fs = require('fs');
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(async () => {
  for (const o of (await pool.query('SELECT logo_path FROM organizations WHERE logo_path IS NOT NULL'))[0]) {
    if (o.logo_path.startsWith('/uploads/')) fs.rmSync(path.join(__dirname, '..', 'public', o.logo_path), { force: true });
  }
  await pool.end();
});

// The smallest real PNG (1x1 pixel)
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8ff1f0003030200ef9a9b8c0000000049454e44ae426082', 'hex');

describe('organization profile', () => {
  it('the President edits the description and adviser; it shows on the public page', async () => {
    const mika = await login('ccsPresident');
    const res = await post(mika, '/manage/org-profile', {
      description: 'Computing students building useful things together.', adviserName: 'Sample Adviser', adviserEmail: 'adviser.ccs.demo@cspc.edu.ph'
    });
    expect(res.status).toBe(303);
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    expect((await request(app).get(`/orgs/${ccs.id}`)).text).toContain('Computing students building useful things together.');
  });
  it('a bad adviser e-mail is 422 and keeps what was typed', async () => {
    const res = await post(await login('ccsPresident'), '/manage/org-profile', { description: 'Kept text', adviserName: '', adviserEmail: 'not-an-email' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Kept text');
  });
  it('only the President, of their own organization: the name and acronym are never changed here', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/org-profile')).status).toBe(403);
    await post(await login('ccsPresident'), '/manage/org-profile', { description: 'x', name: 'Hacked Name', acronym: 'HACK', org_id: '1' });
    const ccs = await one("SELECT name, acronym FROM organizations WHERE acronym = 'CCS-CSC'");
    expect(ccs.name).toBe('College of Computer Studies - College Student Council');
    const ssc = await one('SELECT description FROM organizations WHERE id = 1');
    expect(ssc.description).not.toBe('x');
  });
});

describe('logo', () => {
  it('a real image becomes the logo and shows in the directory', async () => {
    const mika = await login('ccsPresident');
    const res = await mika.post('/manage/org-profile/logo').field('_csrf', mika.csrf)
      .attach('photo', PNG, { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(303);
    const ccs = await one("SELECT logo_path FROM organizations WHERE acronym = 'CCS-CSC'");
    expect(ccs.logo_path).toMatch(/^\/uploads\/logos\/\d+-[0-9a-f]{12}\.png$/);
    expect((await request(app).get('/orgs')).text).toContain(ccs.logo_path);
  });
  it('a file that only pretends to be an image is refused (422)', async () => {
    const mika = await login('ccsPresident');
    const res = await mika.post('/manage/org-profile/logo').field('_csrf', mika.csrf)
      .attach('photo', Buffer.from('<?php echo 1; ?>'), { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(422);
  });
  it('a forged upload without the CSRF token is refused (403)', async () => {
    const mika = await login('ccsPresident');
    const res = await mika.post('/manage/org-profile/logo').attach('photo', PNG, { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });
  it('a member cannot upload: refused before the file is read (403)', async () => {
    const paolo = await login('member');
    const res = await paolo.post('/manage/org-profile/logo').field('_csrf', paolo.csrf)
      .attach('photo', PNG, { filename: 'logo.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
  });
  it('removing the logo shows the acronym again and deletes the file', async () => {
    const before = (await one("SELECT logo_path FROM organizations WHERE acronym = 'CCS-CSC'")).logo_path;
    await post(await login('ccsPresident'), '/manage/org-profile/logo/remove');
    expect((await one("SELECT logo_path FROM organizations WHERE acronym = 'CCS-CSC'")).logo_path).toBeNull();
    await new Promise((ok) => setTimeout(ok, 200));
    expect(fs.existsSync(path.join(__dirname, '..', 'public', before))).toBe(false);
  });
});
