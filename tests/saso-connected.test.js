// C79: everything connected. SASO sees every organization on the accreditation page (not only the
// senders), assigns a Governor who must be of the council's college, and the superadmin finds and locks
// students without searching.
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;

describe('the accreditation page lists every organization (C79)', () => {
  it('organizations that have not sent are listed, with "None yet" when they have no President', async () => {
    const text = (await (await login('sasoAdmin')).get('/saso/accreditations')).text;
    expect(text).toContain('Not sent yet');
    expect(text).toContain('CAS-SC');
    expect(text).toContain('None yet');
  });
});

describe('inviting a Governor (C79 + C75, C105)', () => {
  it('a student of another college is refused (422) and the page still works', async () => {
    const cas = await orgId('CAS-SC');
    const res = await post(await login('sasoAdmin'), `/saso/organizations/${cas}/invite`, { studentNo: '2025-10009', position: 'president' });   // Paolo, CCS
    expect(res.status).toBe(422);
    expect(res.text).toContain('must be a CAS student');
  });
  it('an unknown student number is refused (422) without crashing', async () => {
    const res = await post(await login('sasoAdmin'), `/saso/organizations/${await orgId('CAS-SC')}/invite`, { studentNo: '2099-00000' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('must register first');
  });
  it('a CAS student becomes the Governor of CAS-SC once they accept', async () => {
    const cas = await orgId('CAS-SC');
    const res = await post(await login('sasoAdmin'), `/saso/organizations/${cas}/invite`, { studentNo: '2025-10011', position: 'president' });   // Liza, CAS
    expect(res.status).toBe(303);
    const inv = await one("SELECT i.id FROM org_invitations i JOIN users u ON u.id = i.user_id WHERE u.student_no = '2025-10011' AND i.status = 'pending'");
    expect((await post(await login('liza'), `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(303);
    const row = await one(
      `SELECT m.position FROM org_members m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = ? AND u.student_no = '2025-10011' AND m.status = 'active'`, [cas]);
    expect(row.position).toBe('president');
  });
  it('SASO staff may invite too (C105); a student cannot (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/organizations/${await orgId('CEA-SC')}/invite`, { studentNo: '2023-10002' })).status).not.toBe(403);
    expect((await post(await login('student'), `/saso/organizations/${await orgId('CEA-SC')}/invite`, { studentNo: '2023-10002' })).status).toBe(403);
  });
});

describe('the superadmin locks a student without searching (C79)', () => {
  it('the Accounts page lists students with their Lock button', async () => {
    const text = (await (await login('superadmin')).get('/admin/accounts')).text;
    expect(text).toContain('Student accounts');
    expect(text).toContain('paolo.reyes@my.cspc.edu.ph');
    const paolo = await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'");
    expect(text).toContain(`/admin/accounts/${paolo.id}/lock`);
  });
});
