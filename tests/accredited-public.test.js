// C119: the public sees an organization only when it is accredited for the current school year.
// In the demo data CTDE-SC's accreditation is still waiting, so it is hidden; the SSC is always shown.
const { pool, request, app, login, one, resetDatabase } = require('./helpers');
const { schoolYearOf } = require('../models/orgMemberModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

let ctde, cea;
beforeAll(async () => {
  ctde = await one("SELECT id FROM organizations WHERE acronym = 'CTDE-SC'");
  cea = await one("SELECT id FROM organizations WHERE acronym = 'CEA-SC'");
});

describe('only accredited organizations are public (C119)', () => {
  it('the directory lists accredited councils and the SSC, not CTDE-SC (status active, not accredited)', async () => {
    const res = await request(app).get('/orgs');
    expect(res.status).toBe(200);
    expect(res.text).toContain('CEA-SC');
    expect(res.text).toContain('Supreme Student Council');
    expect(res.text).not.toContain('CTDE-SC');
  });

  it('the page of an organization that is not accredited is not found (404)', async () => {
    expect((await request(app).get(`/orgs/${ctde.id}`)).status).toBe(404);
    expect((await request(app).get(`/orgs/${cea.id}`)).status).toBe(200);
  });

  it('SASO can still choose it when sending a memo', async () => {
    const res = await (await login('sasoAdmin')).get('/saso/memos/new');
    expect(res.status).toBe(200);
    expect(res.text).toContain('CTDE-SC');
  });

  it('once SASO approves this year\'s accreditation, it becomes public', async () => {
    await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = ? AND school_year = ?",
      [ctde.id, schoolYearOf()]);
    expect((await request(app).get(`/orgs/${ctde.id}`)).status).toBe(200);
    expect((await request(app).get('/orgs')).text).toContain('CTDE-SC');
  });

  it('an approval from an older school year does not count', async () => {
    await pool.query("UPDATE accreditations SET school_year = '2020-2021' WHERE org_id = ? AND school_year = ?",
      [cea.id, schoolYearOf()]);
    expect((await request(app).get(`/orgs/${cea.id}`)).status).toBe(404);
  });
});
