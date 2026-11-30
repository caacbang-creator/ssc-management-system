// Slice 3 (C67): warnings, violations and sanctions, with their exception paths.
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let ccs, ctde, recordId;
beforeAll(async () => {
  ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
  ctde = await one("SELECT id FROM organizations WHERE acronym = 'CTDE-SC'");
});
const form = (overrides) => ({
  org_id: String(ccs.id), kind: 'warning', title: 'Late post-activity report',
  details: 'The report for the coding workshop was 20 days late.', incident_date: day(-3), sanction_until: '', ...overrides
});

describe('recording (C67)', () => {
  it('invalid forms re-render with 422', async () => {
    const mod = await login('sasoModerator');
    expect((await post(mod, '/saso/violations', form({ org_id: '99999' }))).status).toBe(422);
    expect((await post(mod, '/saso/violations', form({ kind: 'crime' }))).status).toBe(422);
    expect((await post(mod, '/saso/violations', form({ title: '' }))).status).toBe(422);
    expect((await post(mod, '/saso/violations', form({ incident_date: day(2) }))).status).toBe(422);
    const res = await post(mod, '/saso/violations', form({ kind: 'warning', sanction_until: day(10) }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('only for a sanction');
    expect((await post(mod, '/saso/violations', form({ kind: 'sanction', sanction_until: day(-10) }))).status).toBe(422);
    expect(Number((await one('SELECT COUNT(*) AS n FROM org_violations')).n)).toBe(0);
  });
  it('a moderator records one; the President is notified', async () => {
    const res = await post(await login('sasoModerator'), '/saso/violations', form());
    expect(res.status).toBe(303);
    recordId = (await one('SELECT id FROM org_violations WHERE org_id = ? AND title = ?', [ccs.id, 'Late post-activity report'])).id;
    const mika = await one('SELECT id FROM users WHERE email = ?', ['mika.delapena@my.cspc.edu.ph']);
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'SASO recorded a warning against CCS-CSC%'", [mika.id]);
    expect(Number(n.n)).toBe(1);
  });
  it('a sanction with an end date is fine', async () => {
    expect((await post(await login('sasoAdmin'), '/saso/violations', form({ kind: 'sanction', title: 'No activities for 30 days', sanction_until: day(27) }))).status).toBe(303);
  });
  it('only SASO staff record (403 for an org President and the superadmin)', async () => {
    expect((await post(await login('ccsPresident'), '/saso/violations', form())).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/violations')).status).toBe(403);
  });
});

describe('who can read them (never public)', () => {
  it('the organization\'s President sees their own', async () => {
    const res = await (await login('ccsPresident')).get('/manage/violations');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Late post-activity report');
  });
  it('another organization\'s President sees none of them', async () => {
    const res = await (await login('ctdePresident')).get('/manage/violations');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('Late post-activity report');
    expect(res.text).toContain('Nothing recorded');
  });
  it('another officer of the same organization cannot open the page (403)', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/violations')).status).toBe(403);
  });
  it('a visitor is sent to the login page; nothing is on a public page', async () => {
    const res = await (await visitor()).get('/manage/violations');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
    expect((await request(app).get(`/orgs/${ccs.id}`)).text).not.toContain('Late post-activity report');
  });
  it('SASO filters by organization', async () => {
    const mod = await login('sasoModerator');
    expect((await mod.get(`/saso/violations?org=${ccs.id}`)).text).toContain('Late post-activity report');
    expect((await mod.get(`/saso/violations?org=${ctde.id}`)).text).not.toContain('Late post-activity report');
    expect((await mod.get('/saso/violations?org=abc&kind=evil')).status).toBe(200);   // bad filters are ignored
  });
});

describe('lifting (SASO head only)', () => {
  it('a moderator cannot lift (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/violations/${recordId}/lift`, { remarks: 'ok' })).status).toBe(403);
  });
  it('remarks are required (422)', async () => {
    expect((await post(await login('sasoAdmin'), `/saso/violations/${recordId}/lift`, { remarks: '' })).status).toBe(422);
  });
  it('the head lifts it once; the President is notified; it stays in the history', async () => {
    const head = await login('sasoAdmin');
    expect((await post(head, `/saso/violations/${recordId}/lift`, { remarks: 'The report was filed.' })).status).toBe(303);
    const row = await one('SELECT status, lift_remarks FROM org_violations WHERE id = ?', [recordId]);
    expect(row).toMatchObject({ status: 'lifted', lift_remarks: 'The report was filed.' });
    await post(head, `/saso/violations/${recordId}/lift`, { remarks: 'Again.' });
    expect((await one('SELECT lift_remarks FROM org_violations WHERE id = ?', [recordId])).lift_remarks).toBe('The report was filed.');
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE 'SASO lifted the warning against CCS-CSC%'");
    expect(Number(n.n)).toBe(1);
    expect((await (await login('ccsPresident')).get('/manage/violations')).text).toContain('The report was filed.');
  });
  it('an unknown record is 404', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/violations/99999')).status).toBe(404);
    expect((await post(await login('sasoAdmin'), '/saso/violations/abc/lift', { remarks: 'x' })).status).toBe(404);
  });
});
