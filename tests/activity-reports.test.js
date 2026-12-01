// Slice 4 (C68): SASO checks post-activity (accomplishment) reports.
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

let assembly;   // 'Freshmen Welcome Assembly' (SSC, completed): its report waits for SASO in the demo data
beforeAll(async () => {
  assembly = await one("SELECT id, actual_attendance FROM events WHERE title = 'Freshmen Welcome Assembly'");
});
const review = async (id) => one('SELECT report_review, report_saso_remarks, documentation, actual_attendance FROM events WHERE id = ?', [id]);

describe('filing a report sends it to SASO', () => {
  it('completing a past published event makes its report "pending"', async () => {
    const today = await one("SELECT id FROM events WHERE title = 'SSC General Assembly'");
    const res = await post(await login('sscPro'), `/manage/events/${today.id}/complete`, { documentation: 'About 120 students came.', attendance: '120' });
    expect(res.status).toBe(303);
    expect((await review(today.id)).report_review).toBe('pending');
  });
});

describe('who may check reports', () => {
  it('SASO staff see the queue; others get 403', async () => {
    const res = await (await login('sasoModerator')).get('/saso/activity-reports');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Freshmen Welcome Assembly');
    expect((await (await login('sscPresident')).get('/saso/activity-reports')).status).toBe(403);
    expect((await (await login('superadmin')).get(`/saso/activity-reports/${assembly.id}`)).status).toBe(403);
  });
  it('a moderator cannot verify (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/activity-reports/${assembly.id}/verify`)).status).toBe(403);
    expect((await review(assembly.id)).report_review).toBe('pending');
  });
  it('an event that is not completed, or an unknown id, is 404', async () => {
    const published = await one("SELECT id FROM events WHERE title = 'Leadership Training Seminar'");
    expect((await (await login('sasoModerator')).get(`/saso/activity-reports/${published.id}`)).status).toBe(404);
    expect((await (await login('sasoModerator')).get('/saso/activity-reports/99999')).status).toBe(404);
  });
});

describe('return, fix, verify', () => {
  it('returning needs remarks (422)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/activity-reports/${assembly.id}/return`, { remarks: '' })).status).toBe(422);
  });
  it('the moderator returns it; the author and the President are notified', async () => {
    const res = await post(await login('sasoModerator'), `/saso/activity-reports/${assembly.id}/return`, { remarks: 'Add the number of first-year students who attended.' });
    expect(res.status).toBe(303);
    expect(await review(assembly.id)).toMatchObject({ report_review: 'returned', report_saso_remarks: 'Add the number of first-year students who attended.' });
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE 'SASO returned the post-activity report of \"Freshmen Welcome Assembly\"%'");
    expect(Number(n.n)).toBeGreaterThanOrEqual(1);
  });
  it('the head cannot verify a returned report', async () => {
    await post(await login('sasoAdmin'), `/saso/activity-reports/${assembly.id}/verify`);
    expect((await review(assembly.id)).report_review).toBe('returned');
  });
  it('the organization sees the remarks; a bad attendance is 422', async () => {
    const pro = await login('sscPro');
    expect((await pro.get(`/manage/events/${assembly.id}/documentation`)).text).toContain('Add the number of first-year students');
    expect((await post(pro, `/manage/events/${assembly.id}/documentation`, { documentation: 'x', attendance: 'many' })).status).toBe(422);
  });
  it('saving the fix sends it back to SASO', async () => {
    const res = await post(await login('sscPro'), `/manage/events/${assembly.id}/documentation`, {
      documentation: 'About 250 first-year students attended. Officers introduced SSC services.', attendance: '250'
    });
    expect(res.status).toBe(303);
    expect(await review(assembly.id)).toMatchObject({ report_review: 'pending', actual_attendance: 250 });
  });
  it('the SASO head verifies it; then the organization can no longer change it', async () => {
    expect((await post(await login('sasoAdmin'), `/saso/activity-reports/${assembly.id}/verify`)).status).toBe(303);
    expect((await review(assembly.id)).report_review).toBe('verified');
    await post(await login('sscPro'), `/manage/events/${assembly.id}/documentation`, { documentation: 'Changed after verification.', attendance: '1' });
    expect(await review(assembly.id)).toMatchObject({ report_review: 'verified', actual_attendance: 250 });
    expect((await review(assembly.id)).documentation).not.toContain('Changed after verification');
  });
  it('a verified report cannot be returned', async () => {
    await post(await login('sasoModerator'), `/saso/activity-reports/${assembly.id}/return`, { remarks: 'Too late.' });
    expect((await review(assembly.id)).report_review).toBe('verified');
  });
});
