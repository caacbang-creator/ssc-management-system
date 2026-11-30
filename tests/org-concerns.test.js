// Concerns for every council (C52): each council's officers see only their own council's concerns.
const { pool, login, post, one, resetDatabase } = require('./helpers');

let ccsId, ccsConcernId;
beforeAll(async () => {
  await resetDatabase();
  ccsId = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
});
afterAll(() => pool.end());

const concern = (orgId, subject) => ({ orgId: String(orgId), category: 'facilities', subject, message: 'Fake test message.' });

describe('sending a concern to a council', () => {
  it('the form pre-selects the council from ?org=', async () => {
    const res = await (await login('student')).get(`/concerns/new?org=${ccsId}`);
    expect(res.text).toMatch(new RegExp(`<option value="${ccsId}" selected>`));
  });
  it('a student sends one to CCS-CSC', async () => {
    const res = await post(await login('student'), '/concerns', concern(ccsId, 'Lab 3 aircon is broken'));
    expect(res.status).toBe(303);
    const row = await one("SELECT id, org_id FROM concerns WHERE subject = 'Lab 3 aircon is broken'");
    expect(row.org_id).toBe(ccsId);
    ccsConcernId = row.id;
  });
  it('an unknown or hidden council is 422 and keeps the text', async () => {
    const [r] = await pool.query("INSERT INTO organizations (name, acronym, category, status) VALUES ('Hidden Test Council', 'HID-TC', 'academic', 'pending')");
    const res = await post(await login('student'), '/concerns', concern(r.insertId, 'Should not be saved'));
    expect(res.status).toBe(422);
    expect(res.text).toContain('Should not be saved');
    expect((await post(await login('student'), '/concerns', concern('abc', 'x'))).status).toBe(422);
  });
});

describe('each council sees only its own', () => {
  it('the CCS-CSC President sees it; the SSC officers do not', async () => {
    const mika = await login('ccsPresident');
    expect((await mika.get('/manage/concerns')).text).toContain('Lab 3 aircon is broken');
    const sscPro = await login('sscPro');
    expect((await sscPro.get('/manage/concerns')).text).not.toContain('Lab 3 aircon is broken');
    expect((await sscPro.get(`/manage/concerns/${ccsConcernId}`)).status).toBe(404);
    await post(sscPro, `/manage/concerns/${ccsConcernId}/review`);
    expect((await one('SELECT status FROM concerns WHERE id = ?', [ccsConcernId])).status).toBe('submitted');
  });
  it('the CCS-CSC President moves it through the steps and the student is told who answered', async () => {
    const mika = await login('ccsPresident');
    await post(mika, `/manage/concerns/${ccsConcernId}/review`);
    await post(mika, `/manage/concerns/${ccsConcernId}/respond`, { response: 'A technician is coming on Monday.' });
    expect((await one('SELECT status FROM concerns WHERE id = ?', [ccsConcernId])).status).toBe('responded');
    const aisha = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [aisha.id]);
    expect(note.message).toBe(`CCS-CSC answered your concern ${(await one('SELECT reference_no FROM concerns WHERE id = ?', [ccsConcernId])).reference_no}.`);
  });
  it('a treasurer is refused (403) and the old SSC concerns still belong to the SSC', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/concerns')).status).toBe(403);
    const sscCount = (await one('SELECT COUNT(*) AS n FROM concerns WHERE org_id = 1')).n;
    expect(sscCount).toBeGreaterThan(0);
  });
});
