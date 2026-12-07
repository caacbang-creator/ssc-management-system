// C112, C113: profile pictures; reports (no AI check since C113); a file reported by 3 different people is held
// and not served; the superadmin's review page (release / delete).
const fs = require('fs');
const path = require('path');
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');

// A real PNG start, then a marker so each upload is a different file
const png = (marker) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`IHDR-${marker}-`), Buffer.alloc(32)]);
const GOOD = png('good');
const FAKE = Buffer.from('plain text pretending to be a picture');

beforeAll(async () => {
  await resetDatabase();
});
afterAll(async () => {
  // Delete the test pictures (only the ones this test database knows about, never the demo's)
  const [users] = await pool.query("SELECT photo_path AS p FROM users WHERE photo_path LIKE '/uploads/avatars/%'");
  const [flags] = await pool.query("SELECT file_key AS p FROM upload_flags WHERE file_key LIKE '/uploads/avatars/%'");
  for (const { p } of [...users, ...flags]) fs.rmSync(path.join(__dirname, '..', 'public', p), { force: true });
  await pool.end();
});

const onDisk = (webPath) => fs.existsSync(path.join(__dirname, '..', 'public', webPath));
const photoOf = async (email) => (await one('SELECT id, photo_path FROM users WHERE email = ?', [email])).photo_path;
// The CSRF field first, then the file (multer reads them in order; upload.js checks the token)
const uploadPhoto = (agent, file, type = 'image/png') =>
  agent.post('/settings/photo').field('_csrf', agent.csrf).attach('photo', file, { filename: 'me.png', contentType: type });
const report = async (who, file, reason = 'sexual') => post(await login(who), '/reports', { file, reason, back: '/settings' });
// Three different people report a file: it is held
const holdByReports = async (file) => {
  for (const who of ['student', 'member', 'comelec']) await report(who, file);
  return one('SELECT id, status, report_count FROM upload_flags WHERE file_key = ?', [file]);
};

describe('C112: profile pictures', () => {
  it('a student adds a picture: saved with a server-chosen name, shown in the header and Settings', async () => {
    const aisha = await login('student');
    const res = await uploadPhoto(aisha, GOOD);
    expect(res.status).toBe(303);
    const photo = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    expect(photo).toMatch(/^\/uploads\/avatars\/\d+-[0-9a-f]{12}\.png$/);
    expect(onDisk(photo)).toBe(true);
    const settings = (await aisha.get('/settings')).text;
    expect(settings).toContain(`src="${photo}"`);
    expect(settings).toContain('Remove my picture');
    expect(settings).toContain('Profile picture updated.');
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/png/);
  });

  it('a fake image or an empty form is refused (422); nothing changes', async () => {
    const aisha = await login('student');
    const before = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    const res = await uploadPhoto(aisha, FAKE);
    expect(res.status).toBe(422);
    expect(res.text).toContain('not a real JPG, PNG or WebP');
    expect(await photoOf('aisha.mamalinta@my.cspc.edu.ph')).toBe(before);
  });

  it('a new picture replaces the old file; Remove goes back to initials and deletes the file', async () => {
    const aisha = await login('student');
    const first = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    await uploadPhoto(aisha, png('second'));
    const second = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    expect(second).not.toBe(first);
    await new Promise((r) => setTimeout(r, 100));
    expect(onDisk(first)).toBe(false);
    expect((await post(aisha, '/settings/photo/remove')).status).toBe(303);
    expect(await photoOf('aisha.mamalinta@my.cspc.edu.ph')).toBeNull();
  });

  it('visitors cannot upload (sent to log in)', async () => {
    expect((await request(app).post('/settings/photo')).status).toBeGreaterThanOrEqual(300);
    expect(await one('SELECT COUNT(*) AS n FROM users WHERE photo_path IS NOT NULL')).toEqual({ n: 0 });
  });
});

describe('C112, C113: reports', () => {
  let photo;
  it('one report tells the superadmin and keeps the file shown; 3 different people hide it', async () => {
    await uploadPhoto(await login('liza'), png('liza'));
    photo = await photoOf('liza.ramos@my.cspc.edu.ph');
    expect((await report('student', photo)).headers.location).toBe('/settings');
    expect((await report('student', photo)).status).toBe(303);   // the same person again: counted once
    let row = await one('SELECT status, report_count FROM upload_flags WHERE file_key = ?', [photo]);
    expect(row).toEqual({ status: 'reported', report_count: 1 });
    const admin = await one("SELECT id FROM users WHERE role = 'superadmin' LIMIT 1");
    expect(Number((await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND link = '/admin/uploads'", [admin.id])).n)).toBeGreaterThan(0);
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/png/);
    await report('member', photo);
    await report('comelec', photo);
    row = await one('SELECT status, report_count FROM upload_flags WHERE file_key = ?', [photo]);
    expect(row).toEqual({ status: 'held', report_count: 3 });
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/svg\+xml/);   // "Under review"
  });

  it('only the superadmin opens the review page and the real file (students 403)', async () => {
    const flag = await one('SELECT id FROM upload_flags WHERE file_key = ?', [photo]);
    const student = await login('student');
    expect((await student.get('/admin/uploads')).status).toBe(403);
    expect((await student.get(`/admin/uploads/${flag.id}/file`)).status).toBe(403);
    const admin = await login('superadmin');
    const page = (await admin.get('/admin/uploads')).text;
    expect(page).toContain('Held: hidden');
    expect(page).toContain('3 different people');
    expect(page).not.toContain('Automatic check');
    const file = await admin.get(`/admin/uploads/${flag.id}/file`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toMatch(/image\/png/);
  });

  it('release: the real picture is served again; a second decision is refused', async () => {
    const flag = await one('SELECT id FROM upload_flags WHERE file_key = ?', [photo]);
    const admin = await login('superadmin');
    expect((await post(admin, `/admin/uploads/${flag.id}/release`)).status).toBe(303);
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/png/);
    await post(admin, `/admin/uploads/${flag.id}/delete`);
    expect((await one('SELECT status FROM upload_flags WHERE id = ?', [flag.id])).status).toBe('released');
  });

  it('delete: the file is gone and the account goes back to initials; audited', async () => {
    await uploadPhoto(await login('sscPro'), png('pro'));
    const file = await photoOf('casalvadora@my.cspc.edu.ph');
    const held = await holdByReports(file);
    expect(held.status).toBe('held');
    const admin = await login('superadmin');
    expect((await post(admin, `/admin/uploads/${held.id}/delete`)).status).toBe(303);
    await new Promise((r) => setTimeout(r, 100));
    expect(onDisk(file)).toBe(false);
    expect(await photoOf('casalvadora@my.cspc.edu.ph')).toBeNull();
    expect((await one('SELECT status FROM upload_flags WHERE id = ?', [held.id])).status).toBe('removed');
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'upload.remove'")).n)).toBe(1);
  });

  it('a made-up file, a path outside uploads or an unknown reason is refused; nothing is saved', async () => {
    const agent = await login('liza');
    const before = Number((await one('SELECT COUNT(*) AS n FROM upload_flags')).n);
    for (const body of [
      { file: '/uploads/avatars/does-not-exist.png', reason: 'sexual' },
      { file: '/../app.js', reason: 'sexual' },
      { file: photo, reason: 'boring' }
    ]) {
      await post(agent, '/reports', { ...body, back: 'https://evil.example' });
    }
    expect(Number((await one('SELECT COUNT(*) AS n FROM upload_flags')).n)).toBe(before);
  });

  it('the Report button is on photos for logged-in users only', async () => {
    // A published post whose poster is an uploaded file (the seed's posters are in /img/, which cannot be reported)
    await uploadPhoto(await login('comelec'), GOOD);
    const file = await photoOf('jasmine.obias@my.cspc.edu.ph');
    const [[news]] = await pool.query("SELECT id FROM announcements WHERE status = 'published' AND org_id = 1 ORDER BY id LIMIT 1");
    await pool.query('INSERT INTO announcement_photos (announcement_id, file_path, sort_order) VALUES (?, ?, 99)', [news.id, file]);
    expect((await (await login('student')).get(`/announcements/${news.id}`)).text).toContain('action="/reports"');
    expect((await request(app).get(`/announcements/${news.id}`)).text).not.toContain('action="/reports"');
  });

  it('C113: the privacy notice says uploads and DAGI questions go to no AI service', async () => {
    const text = (await request(app).get('/privacy')).text;
    expect(text).toContain('not sent to any outside service');
    expect(text).toContain('not sent to any AI service');
    expect(text).not.toContain('Anthropic');
  });
});
