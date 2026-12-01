// C80: the "New school year" page. The SASO head closes the year that ended and gives every organization
// its President / Governor for this or the next school year; the moderator can only look.
const { pool, app, login, post, one, resetDatabase } = require('./helpers');
const { nextSchoolYear } = require('../routes/sasoTransition');
const { previousSchoolYear } = require('../models/orgMemberModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const current = app.locals.schoolYearOf();
const next = nextSchoolYear(current);
const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;
const headOf = (id, year) => one(
  `SELECT u.student_no FROM org_members m JOIN users u ON u.id = m.user_id
   WHERE m.org_id = ? AND m.school_year = ? AND m.position = 'president' AND m.status = 'active'`, [id, year]);

describe('New school year (C80)', () => {
  it('both SASO roles can open it; it lists every organization for next year by default', async () => {
    const text = (await (await login('sasoModerator')).get('/saso/new-year')).text;
    expect(text).toContain(`Officers for ${next}`);
    expect(text).toContain('CTHBM-CSC');
    expect(text).not.toContain('/head"');   // the moderator has no assign forms
  });
  it('the moderator cannot assign (403); a student cannot open the page (403)', async () => {
    const cas = await orgId('CAS-SC');
    expect((await post(await login('sasoModerator'), `/saso/new-year/${cas}/head`, { year: next, studentNo: '2025-10011' })).status).toBe(403);
    expect((await (await login('student')).get('/saso/new-year')).status).toBe(403);
  });
  it('the head names next year\'s CAS-SC Governor; it does not give officer pages this year', async () => {
    const cas = await orgId('CAS-SC');
    const res = await post(await login('sasoAdmin'), `/saso/new-year/${cas}/head`, { year: next, studentNo: '2025-10011' });   // Liza, CAS
    expect(res.status).toBe(303);
    expect((await headOf(cas, next)).student_no).toBe('2025-10011');
    expect(await headOf(cas, current)).toBeUndefined();
    expect((await (await login('liza')).get('/manage/members')).status).toBe(403);
  });
  it('a student of another college, an unknown number or a far-away year is refused (422)', async () => {
    const cea = await orgId('CEA-SC');
    const head = await login('sasoAdmin');
    expect((await post(head, `/saso/new-year/${cea}/head`, { year: next, studentNo: '2025-10009' })).status).toBe(422);   // Paolo, CCS
    expect((await post(head, `/saso/new-year/${cea}/head`, { year: next, studentNo: '2099-00000' })).status).toBe(422);
    expect((await post(head, `/saso/new-year/${cea}/head`, { year: '2035-2036', studentNo: '2023-10002' })).status).toBe(422);
    expect(await headOf(cea, next)).toBeUndefined();
  });
  it('closing last year from this page comes back here and makes the year read-only', async () => {
    const previous = previousSchoolYear(current);
    const res = await post(await login('sasoAdmin'), '/saso/archive/close', { school_year: previous, back: 'new-year' });
    expect(res.headers.location).toBe('/saso/new-year');
    expect(await one('SELECT school_year FROM closed_school_years WHERE school_year = ?', [previous])).toBeDefined();
  });
});
