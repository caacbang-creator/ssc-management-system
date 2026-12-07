// C80/C81: the "New school year" page. SASO staff and the SASO head enter each organization's newly elected
// officers (this or next school year); only the SASO head starts the next school year and closes the old one;
// every past year stays readable in the archive with its officers.
const { pool, app, login, post, one, resetDatabase } = require('./helpers');
const { nextSchoolYear, previousSchoolYear } = require('../models/orgMemberModel');

beforeAll(() => resetDatabase());
afterAll(async () => {
  await pool.query('DELETE FROM school_year_setting');   // the other test files use the June 1 rule
  await pool.end();
});

const current = app.locals.schoolYearOf();
const next = nextSchoolYear(current);
const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;
const holder = (id, year, position) => one(
  `SELECT u.student_no FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE m.org_id = ? AND m.school_year = ? AND m.position = ? AND m.status = 'active'`, [id, year, position]);

describe('entering elected officers (C81: SASO staff and head)', () => {
  it('both SASO roles open the page; a student gets 403', async () => {
    expect((await (await login('sasoModerator')).get('/saso/new-year')).text).toContain(`Start ${next}`);
    expect((await (await login('student')).get('/saso/new-year')).status).toBe(403);
  });
  it('SASO staff enter next year\'s CAS-SC Governor and Secretary in one form', async () => {
    const cas = await orgId('CAS-SC');
    const staff = await login('sasoModerator');
    expect((await staff.get(`/saso/new-year/${cas}/officers?year=${next}`)).text).toContain('Governor');
    const res = await post(staff, `/saso/new-year/${cas}/officers`, { year: next, president: '2025-10011', secretary: '2023-10003' });   // Liza, Jessil: CAS
    expect(res.status).toBe(303);
    expect((await holder(cas, next, 'president')).student_no).toBe('2025-10011');
    expect((await holder(cas, next, 'secretary')).student_no).toBe('2023-10003');
    expect(await holder(cas, current, 'president')).toBeUndefined();
  });
  it('named for next year: no officer pages yet', async () => {
    expect((await (await login('liza')).get('/manage/members')).status).toBe(403);
  });
  it('wrong college, unknown number, the same student twice, nothing typed, a far-away year: 422', async () => {
    const cea = await orgId('CEA-SC');
    const head = await login('sasoAdmin');
    expect((await post(head, `/saso/new-year/${cea}/officers`, { year: next, president: '2025-10009' })).status).toBe(422);   // Paolo, CCS
    expect((await post(head, `/saso/new-year/${cea}/officers`, { year: next, president: '2099-00000' })).status).toBe(422);
    expect((await post(head, `/saso/new-year/${cea}/officers`, { year: next, president: '2023-10002', treasurer: '2023-10002' })).status).toBe(422);
    expect((await post(head, `/saso/new-year/${cea}/officers`, { year: next })).status).toBe(422);
    expect((await post(head, `/saso/new-year/${cea}/officers`, { year: '2035-2036', president: '2023-10002' })).status).toBe(422);
    expect(await holder(cea, next, 'president')).toBeUndefined();
  });
  // (C111: student councils may now have a Property Custodian, so a position no organization has is typed instead)
  it('a position the organization does not have cannot be typed in', async () => {
    const cas = await orgId('CAS-SC');
    const rowsNow = async () => (await pool.query(
      'SELECT m.user_id, m.position, m.status FROM org_members m WHERE m.org_id = ? AND m.school_year = ? ORDER BY m.user_id', [cas, next]))[0];
    const before = await rowsNow();
    await post(await login('sasoAdmin'), `/saso/new-year/${cas}/officers`, { year: next, chairperson: '2025-10011' });
    expect(await rowsNow()).toEqual(before);
  });
});

describe('starting the next school year (C81: SASO head only)', () => {
  it('SASO staff cannot start it (403); a skipped year is refused', async () => {
    expect((await post(await login('sasoModerator'), '/saso/new-year/start', { school_year: next })).status).toBe(403);
    await post(await login('sasoAdmin'), '/saso/new-year/start', { school_year: nextSchoolYear(next) });
    expect(await one('SELECT school_year FROM school_year_setting')).toBeUndefined();
  });
  it('the head starts it: every page uses the new year and the new Governor gets her pages', async () => {
    const res = await post(await login('sasoAdmin'), '/saso/new-year/start', { school_year: next });
    expect(res.status).toBe(303);
    expect((await one('SELECT school_year FROM school_year_setting')).school_year).toBe(next);
    expect(app.locals.schoolYearOf()).toBe(next);
    expect((await (await login('liza')).get('/manage/members')).status).toBe(200);
  });
  it('last year\'s officers lose their pages but stay in the archive', async () => {
    expect((await (await login('ccsPresident')).get('/manage/members')).status).toBe(403);
    const archive = (await (await login('sasoModerator')).get(`/saso/archive/${current}`)).text;
    expect(archive).toContain(`Officers in ${current}`);
    expect(archive).toContain('CCS-CSC');
    expect(archive).toContain('Ended');
  });
  it('closing the ended year from the page comes back to it', async () => {
    const res = await post(await login('sasoAdmin'), '/saso/archive/close', { school_year: previousSchoolYear(next), back: 'new-year' });
    expect(res.headers.location).toBe('/saso/new-year');
    expect(await one('SELECT school_year FROM closed_school_years WHERE school_year = ?', [current])).toBeDefined();
  });
});
