// Bulk member invite (C50)
const { pool, app, login, post, one, resetDatabase } = require('./helpers');

let ccsId;
beforeAll(async () => {
  await resetDatabase();
  ccsId = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
});
afterAll(() => pool.end());

const rowFor = (studentNo) => one(
  `SELECT m.status, m.position FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE u.student_no = ? AND m.org_id = ? AND m.school_year = ?`, [studentNo, ccsId, app.locals.schoolYearOf()]
);

describe('bulk member invite', () => {
  it('adds the found students as active members and reports the rest', async () => {
    const mika = await login('ccsPresident');
    const res = await post(mika, '/manage/members/bulk', { studentNos: '2025-10010\n2025-10011, 2099-99999;2025-10013\n2025-10010' });
    expect(res.status).toBe(303);
    expect(await rowFor('2025-10010')).toEqual({ status: 'active', position: 'member' });
    expect(await rowFor('2025-10011')).toBeUndefined();   // C75: Liza is a CAS student
    const page = await mika.get('/manage/members');
    expect(page.text).toContain('1 member added.');
    expect(page.text).toContain('Not added, from another college (C75): 2025-10011.');
    expect(page.text).toContain('No student account found: 2099-99999.');
    expect(page.text).toContain('Already listed this year: 2025-10013.');   // Mika is the President already
    expect((await one('SELECT position FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.student_no = ? AND m.org_id = ? AND m.school_year = ?', ['2025-10013', ccsId, app.locals.schoolYearOf()])).position).toBe('president');
  });
  it('each added student is notified', async () => {
    const aisha = await one("SELECT id FROM users WHERE student_no = '2025-10010'");
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [aisha.id]);
    expect(note.message).toContain('You were added to CCS-CSC');
  });
  it('an empty list, a bad number or more than 100 is 422 and keeps the text', async () => {
    const mika = await login('ccsPresident');
    expect((await post(mika, '/manage/members/bulk', { studentNos: '   ' })).status).toBe(422);
    const bad = await post(mika, '/manage/members/bulk', { studentNos: "2025-10010 <b>x</b>' OR 1=1" });
    expect(bad.status).toBe(422);
    expect(bad.text).not.toContain('<b>x</b>');
    expect(bad.text).toContain('&lt;b&gt;x&lt;/b&gt;');
    const many = Array.from({ length: 101 }, (_, i) => `2030-${String(i).padStart(5, '0')}`).join('\n');
    expect((await post(mika, '/manage/members/bulk', { studentNos: many })).status).toBe(422);
  });
  it('only the President, and only into their own organization', async () => {
    expect((await post(await login('ccsTreasurer'), '/manage/members/bulk', { studentNos: '2024-10004' })).status).toBe(403);
    await post(await login('ccsPresident'), '/manage/members/bulk', { studentNos: '2023-10001', org_id: '1' });   // a CCS student
    expect(await rowFor('2023-10001')).toEqual({ status: 'active', position: 'member' });
    const ssc = await one("SELECT COUNT(*) AS n FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.student_no = '2023-10001' AND m.org_id = 1 AND m.position = 'member'");
    expect(ssc.n).toBe(0);
  });
  it('SASO accounts (no student number) are never added', async () => {
    await post(await login('ccsPresident'), '/manage/members/bulk', { studentNos: 'superadmin' });
    const n = await one("SELECT COUNT(*) AS n FROM org_members m JOIN users u ON u.id = m.user_id WHERE u.role <> 'student' AND m.org_id = ?", [ccsId]);
    expect(n.n).toBe(0);
  });
});
