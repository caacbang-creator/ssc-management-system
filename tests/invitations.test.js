// C105: membership by sign-up + Governor confirmation, and officer positions / club membership ONLY by invitation.
// Nobody asks to join or to be an officer; SASO or the organization's President invites, the student accepts or declines.
const { pool, request, app, ACCOUNTS, visitor, login, post, one, tokenIn, resetDatabase, enterCode } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const YEAR = app.locals.schoolYearOf();
const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;
const membership = async (acronym, email) => one(
  `SELECT m.id, m.position, m.status FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE m.org_id = ? AND u.email = ? AND m.school_year = ?`, [await orgId(acronym), email, YEAR]);
const invitation = (email) => one(
  `SELECT i.id, i.position, i.status FROM org_invitations i JOIN users u ON u.id = i.user_id
   WHERE u.email = ? ORDER BY i.id DESC LIMIT 1`, [email]);
const lastNote = async (email) => (await one(
  'SELECT n.message FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = ? ORDER BY n.id DESC LIMIT 1', [email])).message;

async function loginAs(email) {
  const agent = await visitor();
  await agent.post('/login').type('form').send({ email, password: 'longpassword1', _csrf: agent.csrf });
  await enterCode(agent, email);   // C92: step 2, the e-mailed code
  agent.csrf = tokenIn((await agent.get('/privacy')).text);
  return agent;
}

const NOEL = 'noel.bautista@my.cspc.edu.ph';
const newStudent = {
  studentNo: '2026-77001', firstName: 'Noel', lastName: 'Bautista', email: NOEL,
  password: 'longpassword1', confirmPassword: 'longpassword1', consent: 'yes',
  college: 'CCS', program: 'BSIT', yearLevel: '2', section: '2A',
  joinAs: 'treasurer'   // an old form field: ignored now
};

describe('C105: signing up places the student in their council, waiting for the Governor', () => {
  it('the form lists the councils, has no "Join as" choice, and explains invitations', async () => {
    const text = (await request(app).get('/register')).text;
    expect(text).toContain('CCS-CSC');
    expect(text).not.toContain('name="joinAs"');
    expect(text).toContain('by invitation');
  });
  it('a CCS student is a PENDING member of CCS-CSC, not yet of the SSC; the Governor is told', async () => {
    expect((await post(await visitor(), '/register', newStudent)).status).toBe(303);
    expect(await membership('CCS-CSC', NOEL)).toMatchObject({ status: 'pending', position: 'member' });
    expect(await membership('SSC', NOEL)).toBeUndefined();
    expect(await lastNote(ACCOUNTS.ccsPresident)).toContain('waits for you to confirm');
  });
  it('the Governor sees the program, confirms: a member of CCS-CSC and of the SSC; the student is told', async () => {
    const governor = await login('ccsPresident');
    const page = (await governor.get('/manage/members')).text;
    expect(page).toContain('BSIT 2-2A');
    const row = await membership('CCS-CSC', NOEL);
    expect((await post(governor, `/manage/members/${row.id}/approve`, { position: 'treasurer' })).status).toBe(303);
    expect(await membership('CCS-CSC', NOEL)).toMatchObject({ status: 'active', position: 'member' });   // never a position here
    expect(await membership('SSC', NOEL)).toMatchObject({ status: 'active', position: 'member' });
    expect(await lastNote(NOEL)).toContain('confirmed you');
  });
});

describe('C105: nobody asks to join', () => {
  it('the join route is gone (404) and the organization page has no join form', async () => {
    const buhi = await orgId('BUHI-SC');
    const agent = await login('student');
    expect((await post(agent, `/orgs/${buhi}/join`, { joinAs: 'member' })).status).toBe(404);
    const text = (await agent.get(`/orgs/${buhi}`)).text;
    expect(text).not.toContain('Ask to join');
    expect(text).toContain('Membership is by invitation');
  });
});

describe('C105: the President invites; the student accepts or declines', () => {
  it('inviting as an officer changes nothing until the student accepts', async () => {
    const governor = await login('ccsPresident');
    expect((await post(governor, '/manage/members/invite', { studentNos: '2026-77001', position: 'treasurer' })).status).toBe(303);
    expect(await invitation(NOEL)).toMatchObject({ position: 'treasurer', status: 'pending' });
    expect((await membership('CCS-CSC', NOEL)).position).toBe('member');
    expect(await lastNote(NOEL)).toContain('invites you to be');
    expect((await governor.get('/manage/members')).text).toContain('Waiting for an answer');
  });
  it('the invitation shows on My organizations; someone else cannot accept it (404), SASO 403', async () => {
    const noel = await loginAs(NOEL);
    const page = (await noel.get('/my-organizations')).text;
    expect(page).toContain('Invitations');
    expect(page).toContain('Would you like to accept or decline?');
    const inv = await invitation(NOEL);
    expect((await post(await login('student'), `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(404);
    expect((await post(await login('sasoModerator'), `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(403);
    expect((await membership('CCS-CSC', NOEL)).position).toBe('member');
  });
  it('accepting gives the position once; a second accept is 404; the Governor is told', async () => {
    const noel = await loginAs(NOEL);
    const inv = await invitation(NOEL);
    expect((await post(noel, `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(303);
    expect((await membership('CCS-CSC', NOEL)).position).toBe('treasurer');
    expect((await post(noel, `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(404);
    expect(await lastNote(ACCOUNTS.ccsPresident)).toContain('accepted your invitation');
  });
  it('declining adds nothing and tells the President', async () => {
    const governor = await login('ccsPresident');
    // Aisha (CCS) signed up and still waits for confirmation: a member invite is "already listed", an officer one is sent
    await post(governor, '/manage/members/invite', { studentNos: '2025-10010', position: 'member' });
    expect(await invitation(ACCOUNTS.student)).toBeUndefined();
    await post(governor, '/manage/members/invite', { studentNos: '2025-10010', position: 'pro' });
    const inv = await invitation(ACCOUNTS.student);
    expect((await post(await login('student'), `/my-organizations/invitations/${inv.id}/decline`)).status).toBe(303);
    expect((await invitation(ACCOUNTS.student)).status).toBe('declined');
    expect(await membership('CCS-CSC', ACCOUNTS.student)).toMatchObject({ status: 'pending', position: 'member' });
    expect(await lastNote(ACCOUNTS.ccsPresident)).toContain('declined');
  });
  it('"president", several students for one officer position, or another college are refused', async () => {
    const governor = await login('ccsPresident');
    expect((await post(governor, '/manage/members/invite', { studentNos: '2025-10010', position: 'president' })).status).toBe(422);
    expect((await post(governor, '/manage/members/invite', { studentNos: '2025-10010 2023-10001', position: 'secretary' })).status).toBe(422);
    await post(governor, '/manage/members/invite', { studentNos: '2025-10011' });   // Liza, CAS
    expect((await governor.get('/manage/members')).text).toContain('from another college');
    expect(await invitation(ACCOUNTS.liza)).toBeUndefined();
  });
  it('choosing an officer position for a member sends an invitation instead of changing it', async () => {
    const row = await membership('CCS-CSC', ACCOUNTS.member);   // Paolo, an active CCS-CSC member
    expect(row).toMatchObject({ status: 'active', position: 'member' });
    expect((await post(await login('ccsPresident'), `/manage/members/${row.id}/position`, { position: 'secretary' })).status).toBe(303);
    expect((await membership('CCS-CSC', ACCOUNTS.member)).position).toBe('member');
    expect(await invitation(ACCOUNTS.member)).toMatchObject({ position: 'secretary', status: 'pending' });
  });
  it('only the inviting organization can cancel it (another President: 404)', async () => {
    const inv = await invitation(ACCOUNTS.member);
    expect((await post(await login('sscPresident'), `/manage/members/invitations/${inv.id}/cancel`)).status).toBe(404);
    expect((await post(await login('ccsPresident'), `/manage/members/invitations/${inv.id}/cancel`)).status).toBe(303);
    expect((await invitation(ACCOUNTS.member)).status).toBe('cancelled');
  });
});

describe('C105: SASO invites the head of an organization', () => {
  it('the old assign route is gone; another college or an unknown number is refused (422)', async () => {
    const cas = await orgId('CAS-SC');
    const admin = await login('sasoAdmin');
    expect((await post(admin, `/saso/organizations/${cas}/president`, { studentNo: '2025-10011' })).status).toBe(404);
    const other = await post(admin, `/saso/organizations/${cas}/invite`, { studentNo: '2025-10009', position: 'president' });   // Paolo, CCS
    expect(other.status).toBe(422);
    expect(other.text).toContain('must be a CAS student');
    const unknown = await post(await login('sasoModerator'), `/saso/organizations/${cas}/invite`, { studentNo: '2099-00000' });
    expect(unknown.status).toBe(422);
    expect(unknown.text).toContain('must register first');
  });
  it('the CAS student becomes Governor only after accepting', async () => {
    const cas = await orgId('CAS-SC');
    expect((await post(await login('sasoAdmin'), `/saso/organizations/${cas}/invite`, { studentNo: '2025-10011', position: 'president' })).status).toBe(303);
    expect(await membership('CAS-SC', ACCOUNTS.liza)).toBeUndefined();
    expect(await lastNote(ACCOUNTS.liza)).toContain('SASO would like to invite you');
    const inv = await invitation(ACCOUNTS.liza);
    expect((await post(await login('liza'), `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(303);
    expect(await membership('CAS-SC', ACCOUNTS.liza)).toMatchObject({ status: 'active', position: 'president' });
  });
});
