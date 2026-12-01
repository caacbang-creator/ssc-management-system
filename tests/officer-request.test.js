// C74: a student asks for an officer position (on the organization page or at registration);
// only THAT organization's President (or Governor) decides, and never gives 'president'.
const { pool, request, app, ACCOUNTS, visitor, login, post, one, tokenIn, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const presidentOrg = (name) => one(
  `SELECT m.org_id FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE u.email = ? AND m.position = 'president' AND m.status = 'active'`, [ACCOUNTS[name]]);
const membership = (orgId, email) => one(
  `SELECT m.id, m.position, m.requested_position, m.status FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE m.org_id = ? AND u.email = ?`, [orgId, email]);

async function loginAs(email) {
  const agent = await visitor();
  await agent.post('/login').type('form').send({ email, password: 'longpassword1', _csrf: agent.csrf });
  agent.csrf = tokenIn((await agent.get('/privacy')).text);
  return agent;
}

const newStudent = (extra) => ({
  studentNo: '2026-77001', firstName: 'Noel', lastName: 'Bautista', email: 'noel.bautista@my.cspc.edu.ph',
  password: 'longpassword1', confirmPassword: 'longpassword1', consent: 'yes',
  college: 'CCS', program: 'BSIT', yearLevel: '2', section: '2A', ...extra
});

describe('asking for an officer position at registration (C74)', () => {
  let ccs;
  beforeAll(async () => { ccs = (await presidentOrg('ccsPresident')).org_id; });

  it('the form lists organizations and officer positions, never President', async () => {
    const res = await request(app).get('/register');
    expect(res.text).toContain('name="orgId"');
    expect(res.text).toContain('value="treasurer"');
    expect(res.text).not.toContain('value="president"');
  });
  it('"president", an unknown organization, or a position without an organization: 422, no account', async () => {
    expect((await post(await visitor(), '/register', newStudent({ orgId: String(ccs), joinAs: 'president' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', newStudent({ orgId: '99999', joinAs: 'member' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', newStudent({ orgId: '', joinAs: 'treasurer' }))).status).toBe(422);
    expect(await one("SELECT id FROM users WHERE email = 'noel.bautista@my.cspc.edu.ph'")).toBeUndefined();
  });
  it('a valid request: the account exists and a PENDING request waits, still an ordinary member row', async () => {
    const res = await post(await visitor(), '/register', newStudent({ orgId: String(ccs), joinAs: 'treasurer' }));
    expect(res.status).toBe(303);
    const row = await membership(ccs, 'noel.bautista@my.cspc.edu.ph');
    expect(row).toMatchObject({ status: 'pending', position: 'member', requested_position: 'treasurer' });
  });
  it('the CCS President sees "Asks to be Treasurer" and approves as Treasurer', async () => {
    const president = await login('ccsPresident');
    expect((await president.get('/manage/members')).text).toContain('Asked to be Treasurer');
    const row = await membership(ccs, 'noel.bautista@my.cspc.edu.ph');
    expect((await post(president, `/manage/members/${row.id}/approve`, { position: 'treasurer' })).status).toBe(303);
    expect(await membership(ccs, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', position: 'treasurer' });
  });
});

describe('asking on the organization page (C74)', () => {
  let ssc;
  let ccs;
  beforeAll(async () => {
    ssc = (await presidentOrg('sscPresident')).org_id;
    ccs = (await presidentOrg('ccsPresident')).org_id;
  });

  it('"president" is refused; an officer position is kept as a request', async () => {
    const agent = await loginAs('noel.bautista@my.cspc.edu.ph');
    await post(agent, `/orgs/${ssc}/join`, { joinAs: 'president' });
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toBeUndefined();
    expect((await post(agent, `/orgs/${ssc}/join`, { joinAs: 'pro' })).status).toBe(303);
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'pending', requested_position: 'pro' });
  });
  it('another organization\'s President cannot decide it (404)', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    expect((await post(await login('ccsPresident'), `/manage/members/${row.id}/approve`, { position: 'pro' })).status).toBe(404);
    expect((await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).status).toBe('pending');
  });
  it('the President cannot approve someone straight in as President', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    await post(await login('sscPresident'), `/manage/members/${row.id}/approve`, { position: 'president' });
    expect((await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).status).toBe('pending');
  });
  it('the President may give a different position than the one asked for', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    await post(await login('sscPresident'), `/manage/members/${row.id}/approve`, { position: 'member' });
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', position: 'member' });
    expect(ccs).not.toBe(ssc);
  });
});
