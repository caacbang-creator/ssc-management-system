// Bulk member invite (C50, C105): the President invites many students at once; nobody is added until they accept.
const { pool, app, login, post, one, resetDatabase } = require('./helpers');

let ccsId;
beforeAll(async () => {
  await resetDatabase();
  ccsId = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
});
afterAll(() => pool.end());

const invitesFor = async (studentNo) => Number((await one(
  `SELECT COUNT(*) AS n FROM org_invitations i JOIN users u ON u.id = i.user_id
   WHERE u.student_no = ? AND i.org_id = ? AND i.status = 'pending'`, [studentNo, ccsId])).n);
const rowFor = (studentNo) => one(
  `SELECT m.status, m.position FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE u.student_no = ? AND m.org_id = ? AND m.school_year = ?`, [studentNo, ccsId, app.locals.schoolYearOf()]
);

describe('bulk member invite', () => {
  it('invites the found students (no membership yet) and reports the rest', async () => {
    // a CCS student with no CCS-CSC row this year
    await pool.query("DELETE m FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.student_no = '2025-10010' AND m.org_id = ?", [ccsId]);
    const mika = await login('ccsPresident');
    const res = await post(mika, '/manage/members/invite', { studentNos: '2025-10010\n2025-10011, 2099-99999;2025-10013\n2025-10010' });
    expect(res.status).toBe(303);
    expect(await invitesFor('2025-10010')).toBe(1);   // listed twice, invited once
    expect(await rowFor('2025-10010')).toBeUndefined();   // not a member until they accept
    expect(await invitesFor('2025-10011')).toBe(0);   // C75: Liza is a CAS student
    const page = await mika.get('/manage/members');
    expect(page.text).toContain('1 invitation sent.');
    expect(page.text).toContain('Not invited, from another college (C75): 2025-10011.');
    expect(page.text).toContain('No student account found: 2099-99999.');
    expect(page.text).toContain('Already listed or invited: 2025-10013.');   // Mika is the President already
  });
  it('each invited student is notified', async () => {
    const aisha = await one("SELECT id FROM users WHERE student_no = '2025-10010'");
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [aisha.id]);
    expect(note.message).toContain('invites you to be a member of CCS-CSC');
  });
  it('an empty list, a bad number or more than 100 is 422 and keeps the text', async () => {
    const mika = await login('ccsPresident');
    expect((await post(mika, '/manage/members/invite', { studentNos: '   ' })).status).toBe(422);
    const bad = await post(mika, '/manage/members/invite', { studentNos: "2025-10010 <b>x</b>' OR 1=1" });
    expect(bad.status).toBe(422);
    expect(bad.text).not.toContain('<b>x</b>');
    expect(bad.text).toContain('&lt;b&gt;x&lt;/b&gt;');
    const many = Array.from({ length: 101 }, (_, i) => `2030-${String(i).padStart(5, '0')}`).join('\n');
    expect((await post(mika, '/manage/members/invite', { studentNos: many })).status).toBe(422);
  });
  it('only the President (a treasurer 403); an org_id in the form is ignored', async () => {
    expect((await post(await login('ccsTreasurer'), '/manage/members/invite', { studentNos: '2024-10004' })).status).toBe(403);
    await post(await login('ccsPresident'), '/manage/members/invite', { studentNos: '2025-10010', org_id: '1' });
    const ssc = await one("SELECT COUNT(*) AS n FROM org_invitations i JOIN users u ON u.id = i.user_id WHERE u.student_no = '2025-10010' AND i.org_id = 1");
    expect(Number(ssc.n)).toBe(0);
  });
  it('SASO accounts (no student number) are never invited', async () => {
    await post(await login('ccsPresident'), '/manage/members/invite', { studentNos: 'superadmin' });
    const n = await one("SELECT COUNT(*) AS n FROM org_invitations i JOIN users u ON u.id = i.user_id WHERE u.role <> 'student'");
    expect(Number(n.n)).toBe(0);
  });
});
