// C77: an organization takes its sent accreditation back (submitted -> draft) to add files,
// only before SASO starts reviewing it, and only its President (Governor).
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const ctdeStatus = async () => (await one(
  `SELECT a.status FROM accreditations a JOIN organizations o ON o.id = a.org_id
   WHERE o.acronym = 'CTDE-SC' ORDER BY a.id DESC LIMIT 1`)).status;

describe('taking a sent application back (C77)', () => {
  it('the page explains why there are no upload buttons and offers "Take it back"', async () => {
    const text = (await (await login('ctdePresident')).get('/manage/accreditation')).text;
    expect(text).toContain('Files are locked while the application is with SASO');
    expect(text).toContain('Take it back to add files');
  });
  it('another organization\'s President cannot take it back (theirs is not submitted)', async () => {
    await post(await login('ccsPresident'), '/manage/accreditation/withdraw');
    expect(await ctdeStatus()).toBe('submitted');
  });
  it('the CTDE Governor takes it back: draft again, upload forms are shown', async () => {
    const joshua = await login('ctdePresident');
    expect((await post(joshua, '/manage/accreditation/withdraw')).status).toBe(303);
    expect(await ctdeStatus()).toBe('draft');
    expect((await joshua.get('/manage/accreditation')).text).toContain('class="doc-upload"');
  });
  it('a draft cannot be taken back twice, and one under SASO review cannot be taken back', async () => {
    const joshua = await login('ctdePresident');
    await post(joshua, '/manage/accreditation/withdraw');
    expect(await ctdeStatus()).toBe('draft');
    await pool.query("UPDATE accreditations a JOIN organizations o ON o.id = a.org_id SET a.status = 'under_review' WHERE o.acronym = 'CTDE-SC'");
    await post(joshua, '/manage/accreditation/withdraw');
    expect(await ctdeStatus()).toBe('under_review');
  });
});
