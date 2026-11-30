// Handing the presidency over (C51): the President nominates, the SASO head decides.
const { pool, app, login, post, one, resetDatabase } = require('./helpers');

let ccsId, rafaelMemberId, rafaelId, mikaId;
const year = () => app.locals.schoolYearOf();

beforeAll(async () => {
  await resetDatabase();
  ccsId = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
  rafaelId = (await one("SELECT id FROM users WHERE email = 'rafael.odicta@my.cspc.edu.ph'")).id;
  mikaId = (await one("SELECT id FROM users WHERE email = 'mika.delapena@my.cspc.edu.ph'")).id;
  rafaelMemberId = (await one('SELECT id FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = ?', [ccsId, rafaelId, year()])).id;
});
afterAll(() => pool.end());

const positionOf = async (userId) => (await one(
  'SELECT position FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = ?', [ccsId, userId, year()]
)).position;

describe('nominating a successor', () => {
  it('the President cannot nominate themselves or another organization\'s member (422)', async () => {
    const mika = await login('ccsPresident');
    const self = await one('SELECT id FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = ?', [ccsId, mikaId, year()]);
    expect((await post(mika, '/manage/members/nominate', { memberId: String(self.id) })).status).toBe(422);
    const other = await one('SELECT id FROM org_members WHERE org_id <> ? AND status = \'active\' LIMIT 1', [ccsId]);
    expect((await post(mika, '/manage/members/nominate', { memberId: String(other.id) })).status).toBe(422);
    expect((await post(mika, '/manage/members/nominate', { memberId: 'abc' })).status).toBe(422);
  });
  it('a non-President is refused (403)', async () => {
    expect((await post(await login('ccsTreasurer'), '/manage/members/nominate', { memberId: String(rafaelMemberId) })).status).toBe(403);
  });
  it('the President nominates an active member; only one can wait', async () => {
    const mika = await login('ccsPresident');
    expect((await post(mika, '/manage/members/nominate', { memberId: String(rafaelMemberId), reason: 'Graduating this semester.' })).status).toBe(303);
    await post(mika, '/manage/members/nominate', { memberId: String(rafaelMemberId) });
    expect((await one("SELECT COUNT(*) AS n FROM president_nominations WHERE org_id = ? AND status = 'pending'", [ccsId])).n).toBe(1);
    expect(await positionOf(mikaId)).toBe('president');   // nothing changes before SASO decides
  });
  it('withdrawing works once', async () => {
    const mika = await login('ccsPresident');
    expect((await post(mika, '/manage/members/nomination/withdraw')).status).toBe(303);
    expect((await post(mika, '/manage/members/nomination/withdraw')).status).toBe(404);
  });
});

describe('the SASO head decides', () => {
  let nid;
  beforeAll(async () => {
    await post(await login('ccsPresident'), '/manage/members/nominate', { memberId: String(rafaelMemberId) });
    nid = (await one("SELECT id FROM president_nominations WHERE org_id = ? AND status = 'pending'", [ccsId])).id;
  });
  it('the moderator cannot decide (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/organizations/${ccsId}/nominations/${nid}/approve`)).status).toBe(403);
  });
  it('the wrong organization in the address is a 404', async () => {
    expect((await post(await login('sasoAdmin'), `/saso/organizations/1/nominations/${nid}/approve`)).status).toBe(404);
  });
  it('rejecting needs remarks, then tells the President', async () => {
    const head = await login('sasoAdmin');
    await post(head, `/saso/organizations/${ccsId}/nominations/${nid}/reject`, { remarks: '' });
    expect((await one('SELECT status FROM president_nominations WHERE id = ?', [nid])).status).toBe('pending');
    await post(head, `/saso/organizations/${ccsId}/nominations/${nid}/reject`, { remarks: 'Please attach the election minutes.' });
    expect((await one('SELECT status FROM president_nominations WHERE id = ?', [nid])).status).toBe('rejected');
    expect((await (await login('ccsPresident')).get('/manage/members')).text).toContain('Please attach the election minutes.');
  });
  it('approving makes the nominee President and the old President a member, once', async () => {
    await post(await login('ccsPresident'), '/manage/members/nominate', { memberId: String(rafaelMemberId) });
    const id = (await one("SELECT id FROM president_nominations WHERE org_id = ? AND status = 'pending'", [ccsId])).id;
    const head = await login('sasoAdmin');
    expect((await head.get('/saso')).text).toContain('Presidency handovers waiting');
    expect((await post(head, `/saso/organizations/${ccsId}/nominations/${id}/approve`)).status).toBe(303);
    expect(await positionOf(rafaelId)).toBe('president');
    expect(await positionOf(mikaId)).toBe('member');
    expect((await post(head, `/saso/organizations/${ccsId}/nominations/${id}/approve`)).status).toBe(404);
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [rafaelId]);
    expect(note.message).toContain('new President of CCS-CSC');
  });
  it('the old President can no longer open the members page (403)', async () => {
    expect((await (await login('ccsPresident')).get('/manage/members')).status).toBe(403);
  });
});
