// Workflows with their exception paths: membership, SASO review, accreditation, validation.
// These change records, so the test database is rebuilt first.
const { pool, visitor, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('membership (C28, C105)', () => {
  it('students cannot ask to join any more: the route is gone (404), and nothing is written', async () => {
    const agent = await login('student');
    const before = await one("SELECT COUNT(*) AS n FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.email = 'aisha.mamalinta@my.cspc.edu.ph'");
    expect((await post(agent, '/orgs/1/join')).status).toBe(404);
    const after = await one("SELECT COUNT(*) AS n FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.email = 'aisha.mamalinta@my.cspc.edu.ph'");
    expect(Number(after.n)).toBe(Number(before.n));
  });
  it('SASO accounts cannot accept an invitation (403)', async () => {
    expect((await post(await login('sasoModerator'), '/my-organizations/invitations/1/accept')).status).toBe(403);
  });
  it('the Governor confirms a signed-up student once; confirming again is a 404', async () => {
    const request = await one("SELECT m.id FROM org_members m JOIN organizations o ON o.id = m.org_id WHERE o.acronym = 'CCS-CSC' AND m.status = 'pending' ORDER BY m.id LIMIT 1");
    const agent = await login('ccsPresident');
    expect((await post(agent, `/manage/members/${request.id}/approve`)).status).toBe(303);
    expect((await post(agent, `/manage/members/${request.id}/approve`)).status).toBe(404);
  });
  it('the President cannot give the "president" position', async () => {
    const member = await one("SELECT id FROM org_members WHERE org_id = 1 AND position = 'member' AND status = 'active' LIMIT 1");
    await post(await login('sscPresident'), `/manage/members/${member.id}/position`, { position: 'president' });
    expect((await one('SELECT position FROM org_members WHERE id = ?', [member.id])).position).toBe('member');
  });
});

describe('activity proposal: organization -> SASO moderator -> SASO head (C35)', () => {
  let eventId;
  beforeAll(async () => {
    eventId = (await one("SELECT id FROM events WHERE title = 'Campus Clean-up Drive'")).id;
  });
  it('the organization\'s approval sends it to SASO, not to the public', async () => {
    expect((await post(await login('sscVp'), `/manage/events/${eventId}/approve`)).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
    expect((await (await visitor()).get(`/events/${eventId}`)).status).toBe(404);
  });
  it('the moderator cannot approve and the head cannot endorse (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/reviews/events/${eventId}/approve`)).status).toBe(403);
    expect((await post(await login('sasoAdmin'), `/saso/reviews/events/${eventId}/endorse`)).status).toBe(403);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
  });
  it('C74: the SASO head approves directly, without a moderator: published and public', async () => {
    expect((await one('SELECT saso_endorsed_by FROM events WHERE id = ?', [eventId])).saso_endorsed_by).toBeNull();
    await completeEventDocuments(eventId);   // C86: SASO approves only with every document
    expect((await post(await login('sasoAdmin'), `/saso/reviews/events/${eventId}/approve`)).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('published');
    expect((await (await visitor()).get(`/events/${eventId}`)).status).toBe(200);
  });
  it('returning needs remarks (422); with remarks it becomes a draft', async () => {
    const demo = (await one("SELECT id FROM events WHERE title = 'Web Development Workshop'")).id;
    const moderator = await login('sasoModerator');
    expect((await post(moderator, `/saso/reviews/events/${demo}/return`, { remarks: '' })).status).toBe(422);
    await post(moderator, `/saso/reviews/events/${demo}/return`, { remarks: 'Add the program flow.' });
    const row = await one('SELECT status, review_remarks FROM events WHERE id = ?', [demo]);
    expect(row.status).toBe('draft');
    expect(row.review_remarks).toBe('SASO: Add the program flow.');
    // A draft is no longer with SASO: the head's approve changes nothing
    await post(await login('sasoAdmin'), `/saso/reviews/events/${demo}/approve`);
    expect((await one('SELECT status FROM events WHERE id = ?', [demo])).status).toBe('draft');
  });
  it('an unknown review kind is a 404', async () => {
    expect((await (await login('sasoModerator')).get('/saso/reviews/concerns')).status).toBe(404);
  });
});

describe('financial report: "publish" now sends it to SASO (C35)', () => {
  it('pending -> saso_review, then acknowledged -> published', async () => {
    const report = await one("SELECT id FROM financial_reports WHERE title = 'Coding Bootcamp Liquidation'");
    await post(await login('sasoModerator'), `/saso/reviews/financial-reports/${report.id}/endorse`);
    await post(await login('sasoAdmin'), `/saso/reviews/financial-reports/${report.id}/approve`);
    expect((await one('SELECT status FROM financial_reports WHERE id = ?', [report.id])).status).toBe('published');
  });
});

describe('accreditation (C35)', () => {
  let application;
  beforeAll(async () => {
    application = await one("SELECT a.id, a.org_id FROM accreditations a JOIN organizations o ON o.id = a.org_id WHERE o.acronym = 'CTDE-SC'");
  });
  it('the head cannot approve with documents missing', async () => {
    await post(await login('sasoModerator'), `/saso/accreditations/${application.id}/start`);
    await post(await login('sasoAdmin'), `/saso/accreditations/${application.id}/approve`);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [application.id])).status).toBe('under_review');
  });
  it('unknown checklist keys are ignored; all nine ticked -> approved and the organization becomes active', async () => {
    const keys = ['constitution', 'officer_list', 'member_list', 'adviser_letter', 'action_plan', 'financial_statement',
      'org_structure', 'assembly_minutes', 'accomplishment_report'];
    const moderator = await login('sasoModerator');
    await moderator.post(`/saso/accreditations/${application.id}/items`).type('form')
      .send(`_csrf=${moderator.csrf}&${[...keys, 'evil'].map((k) => `received=${k}`).join('&')}`);
    const ticked = await one('SELECT COUNT(*) AS n FROM accreditation_items WHERE accreditation_id = ? AND is_received = 1', [application.id]);
    expect(Number(ticked.n)).toBe(9);
    await post(await login('sasoAdmin'), `/saso/accreditations/${application.id}/approve`);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [application.id])).status).toBe('approved');
    expect((await one('SELECT status FROM organizations WHERE id = ?', [application.org_id])).status).toBe('active');
  });
});

describe('registry and accounts: invalid forms re-render with 422', () => {
  it('a new organization with a used acronym', async () => {
    const res = await post(await login('sasoAdmin'), '/saso/organizations', { name: 'Another Name', acronym: 'CCS-CSC', category: 'academic' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('already used');
  });
  it('an office account with a non-CSPC e-mail', async () => {
    const res = await post(await login('superadmin'), '/admin/accounts', {
      firstName: 'Test', lastName: 'Staff', email: 'test@gmail.com', role: 'saso_moderator', password: 'longpassword1', confirmPassword: 'longpassword1'
    });
    expect(res.status).toBe(422);
  });
  it('the SSC can never be made inactive', async () => {
    await post(await login('sasoAdmin'), '/saso/organizations/1/status', { status: 'inactive' });
    expect((await one('SELECT status FROM organizations WHERE id = 1')).status).toBe('active');
  });
});
