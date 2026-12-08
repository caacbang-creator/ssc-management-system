// C120: every uploaded photo is checked for 18+ content on this server, without waiting for reports.
// The real detector is never loaded here: a fake one returns made-up scores (no model, no waiting).
const fs = require('fs');
const path = require('path');
const { pool, request, app, login, one, resetDatabase } = require('./helpers');
const imageCheck = require('../imageCheck');

const png = (marker) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`IHDR-${marker}-`), Buffer.alloc(32)]);
const scores = (sexy, porn = 0, hentai = 0) => [
  { className: 'Sexy', probability: sexy }, { className: 'Porn', probability: porn },
  { className: 'Hentai', probability: hentai }, { className: 'Neutral', probability: Math.max(0, 1 - sexy - porn - hentai) }
];

// What the fake detector answers next
let fakeAnswer = scores(0.02);
beforeAll(async () => {
  await resetDatabase();
  imageCheck.useFakeClassifier(async () => fakeAnswer);
});
afterAll(async () => {
  imageCheck.useFakeClassifier(null);
  const [users] = await pool.query("SELECT photo_path AS p FROM users WHERE photo_path LIKE '/uploads/avatars/%'");
  for (const { p } of users) fs.rmSync(path.join(__dirname, '..', 'public', p), { force: true });
  await pool.end();
});

const uploadPhoto = async (agent, marker) => {
  const res = await agent.post('/settings/photo').field('_csrf', agent.csrf)
    .attach('photo', png(marker), { filename: 'me.png', contentType: 'image/png' });
  await imageCheck.idle();   // the check runs after the upload; wait for it here
  return res;
};
const photoOf = async (email) => (await one('SELECT photo_path FROM users WHERE email = ?', [email])).photo_path;

describe('the rule (verdict)', () => {
  it('a normal photo passes; just under the limit (Sexy 0.65) passes', () => {
    expect(imageCheck.verdict(scores(0.02)).hold).toBe(false);
    expect(imageCheck.verdict(scores(0.65)).hold).toBe(false);
  });
  it('revealing (Sexy 0.70 or more), sexual (Porn + Hentai 0.50 or more) or both together (0.80) are held', () => {
    expect(imageCheck.verdict(scores(0.7)).hold).toBe(true);
    expect(imageCheck.verdict(scores(0, 0.3, 0.2)).hold).toBe(true);
    expect(imageCheck.verdict(scores(0.45, 0.35)).hold).toBe(true);
    expect(imageCheck.verdict(scores(0.69)).reason).toBe(null);
    expect(imageCheck.verdict(scores(0.91)).reason).toBe('Auto-check: revealing or suggestive (91%)');
  });
  it('no scores (the check failed) never holds', () => {
    expect(imageCheck.verdict(undefined).hold).toBe(false);
  });
});

describe('uploads are checked without any report', () => {
  it('a normal profile picture is shown as usual', async () => {
    fakeAnswer = scores(0.03);
    const res = await uploadPhoto(await login('student'), 'normal');
    expect(res.status).toBe(303);
    const photo = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    expect(await one('SELECT id FROM upload_flags WHERE file_key = ?', [photo])).toBeFalsy();
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/png/);
  });

  it('a bikini-like photo (Sexy 0.92) is held at once: not served, superadmin and uploader told, audited', async () => {
    fakeAnswer = scores(0.92);
    const aisha = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    await uploadPhoto(await login('student'), 'bikini');
    const photo = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    const flag = await one('SELECT id, status, report_count, uploaded_by, reason FROM upload_flags WHERE file_key = ?', [photo]);
    expect(flag).toMatchObject({ status: 'held', report_count: 0, uploaded_by: aisha.id, reason: 'Auto-check: revealing or suggestive (92%)' });
    // Nobody gets the real picture: the "Under review" placeholder instead
    const res = await request(app).get(photo);
    expect(res.headers['content-type']).toMatch(/svg/);
    const told = await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE 'The automatic check hid%'");
    expect(Number(told.n)).toBeGreaterThan(0);
    const uploader = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'A photo you uploaded is hidden%'", [aisha.id]);
    expect(Number(uploader.n)).toBe(1);
    const audit = await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'upload.auto_hold' AND target_id = ?", [flag.id]);
    expect(Number(audit.n)).toBe(1);
  });

  it('the superadmin sees it on Flagged uploads with the reason, and can release it', async () => {
    const photo = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    const flag = await one('SELECT id FROM upload_flags WHERE file_key = ?', [photo]);
    const admin = await login('superadmin');
    const page = await admin.get('/admin/uploads');
    expect(page.text).toContain('Auto-check: revealing or suggestive (92%)');
    const res = await admin.post(`/admin/uploads/${flag.id}/release`).type('form').send({ _csrf: admin.csrf });
    expect(res.status).toBe(303);
    expect((await request(app).get(photo)).headers['content-type']).toMatch(/image\/png/);
  });

  it('a released photo is not held again by the check', async () => {
    const photo = await photoOf('aisha.mamalinta@my.cspc.edu.ph');
    const aisha = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    expect(await imageCheck.holdIfNeeded(photo, aisha.id, scores(0.99))).toBe(false);
    expect((await one('SELECT status FROM upload_flags WHERE file_key = ?', [photo])).status).toBe('released');
  });

  it('a failing detector never breaks the upload (the photo is saved and shown)', async () => {
    imageCheck.useFakeClassifier(async () => { throw new Error('model missing'); });
    const res = await uploadPhoto(await login('member'), 'broken-check');
    imageCheck.useFakeClassifier(async () => fakeAnswer);
    expect(res.status).toBe(303);
    const member = await one("SELECT u.photo_path FROM users u JOIN org_members m ON m.user_id = u.id WHERE u.photo_path IS NOT NULL AND u.email <> 'aisha.mamalinta@my.cspc.edu.ph' LIMIT 1");
    expect(member.photo_path).toMatch(/^\/uploads\/avatars\//);
    expect(await one('SELECT id FROM upload_flags WHERE file_key = ?', [member.photo_path])).toBeFalsy();
  });
});
