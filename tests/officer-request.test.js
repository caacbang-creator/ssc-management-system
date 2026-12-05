// C74, C93e: a student asks for an officer position (on the organization page or at registration);
// only THAT organization's President (or Governor) decides, and never gives 'president'.
const { pool, request, app, ACCOUNTS, visitor, login, post, one, tokenIn, resetDatabase, enterCode } = require('./helpers');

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
  await enterCode(agent, email);   // C92: step 2, the e-mailed code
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

  it('the form lists the college councils and officer positions, never President', async () => {
    const res = await request(app).get('/register');
    expect(res.text).toContain('CCS-CSC');   // C93: where the request goes
    expect(res.text).toContain('value="treasurer"');
    expect(res.text).not.toContain('value="president"');
  });
  it('"president" or an unknown position: 422, no account', async () => {
    expect((await post(await visitor(), '/register', newStudent({ joinAs: 'president' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', newStudent({ joinAs: 'chairperson' }))).status).toBe(422);
    expect((await post(await visitor(), '/register', newStudent({ joinAs: 'property_custodian' }))).status).toBe(422);   // SSC only
    expect(await one("SELECT id FROM users WHERE email = 'noel.bautista@my.cspc.edu.ph'")).toBeUndefined();
  });
  it('a valid request: the account is an ACTIVE member of CCS-CSC (C93e) and the position waits on the row', async () => {
    const res = await post(await visitor(), '/register', newStudent({ joinAs: 'treasurer' }));   // a CCS student -> CCS-CSC (C93)
    expect(res.status).toBe(303);
    const row = await membership(ccs, 'noel.bautista@my.cspc.edu.ph');
    expect(row).toMatchObject({ status: 'active', position: 'member', requested_position: 'treasurer' });
  });
  it('the CCS President sees "Asked to be Treasurer" and gives the position (the request is cleared)', async () => {
    const president = await login('ccsPresident');
    expect((await president.get('/manage/members')).text).toContain('Asked to be Treasurer');
    const row = await membership(ccs, 'noel.bautista@my.cspc.edu.ph');
    expect((await post(president, `/manage/members/${row.id}/position`, { position: 'treasurer' })).status).toBe(303);
    expect(await membership(ccs, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', position: 'treasurer', requested_position: null });
  });
});

describe('asking on the organization page (C74, C93e)', () => {
  let ssc;
  let ccs;
  beforeAll(async () => {
    ssc = (await presidentOrg('sscPresident')).org_id;
    ccs = (await presidentOrg('ccsPresident')).org_id;
  });

  it('a council member is already an SSC member; "president" is refused; an officer position is kept as a request', async () => {
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', position: 'member', requested_position: null });
    const agent = await loginAs('noel.bautista@my.cspc.edu.ph');
    expect((await agent.get(`/orgs/${ssc}`)).text).toContain('Ask for an officer position');
    await post(agent, `/orgs/${ssc}/join`, { joinAs: 'president' });
    expect((await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).requested_position).toBeNull();
    expect((await post(agent, `/orgs/${ssc}/join`, { joinAs: 'pro' })).status).toBe(303);
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', requested_position: 'pro' });
    // A second request while one is open is refused
    await post(agent, `/orgs/${ssc}/join`, { joinAs: 'secretary' });
    expect((await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).requested_position).toBe('pro');
  });
  it('another organization\'s President cannot decide it (404)', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    expect((await post(await login('ccsPresident'), `/manage/members/${row.id}/position`, { position: 'pro' })).status).toBe(404);
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ position: 'member', requested_position: 'pro' });
  });
  it('the President cannot make someone President this way', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    await post(await login('sscPresident'), `/manage/members/${row.id}/position`, { position: 'president' });
    expect((await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).position).toBe('member');
  });
  it('the President may decline: Save as Member clears the request', async () => {
    const row = await membership(ssc, 'noel.bautista@my.cspc.edu.ph');
    await post(await login('sscPresident'), `/manage/members/${row.id}/position`, { position: 'member' });
    expect(await membership(ssc, 'noel.bautista@my.cspc.edu.ph')).toMatchObject({ status: 'active', position: 'member', requested_position: null });
    expect(ccs).not.toBe(ssc);
  });
});
