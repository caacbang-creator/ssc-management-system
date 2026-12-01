// C78: the SASO head cancels an approved accreditation, with a reason. The application goes back to the
// organization (returned) and the organization is pending again; the SSC never becomes pending.
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const ccsApplication = () => one(
  `SELECT a.id, a.status, a.saso_remarks, o.status AS org_status FROM accreditations a
   JOIN organizations o ON o.id = a.org_id WHERE o.acronym = 'CCS-CSC' ORDER BY a.id DESC LIMIT 1`);

describe('cancelling an accreditation (C78)', () => {
  let id;
  beforeAll(async () => { id = (await ccsApplication()).id; });

  it('the SASO head sees the button on an approved application', async () => {
    expect((await ccsApplication()).status).toBe('approved');
    expect((await (await login('sasoAdmin')).get(`/saso/accreditations/${id}`)).text).toContain('Cancel the accreditation');
  });
  it('a moderator cannot cancel (403); an organization officer cannot reach it (403)', async () => {
    expect((await post(await login('sasoModerator'), `/saso/accreditations/${id}/cancel`, { remarks: 'x' })).status).toBe(403);
    expect((await post(await login('ccsPresident'), `/saso/accreditations/${id}/cancel`, { remarks: 'x' })).status).toBe(403);
    expect((await ccsApplication()).status).toBe('approved');
  });
  it('no reason: 422 and nothing changes', async () => {
    const res = await post(await login('sasoAdmin'), `/saso/accreditations/${id}/cancel`, { remarks: '  ' });
    expect(res.status).toBe(422);
    expect((await ccsApplication()).status).toBe('approved');
  });
  it('with a reason: returned to the organization, the organization is pending, the reason is kept', async () => {
    const res = await post(await login('sasoAdmin'), `/saso/accreditations/${id}/cancel`, { remarks: 'The adviser letter was withdrawn.' });
    expect(res.status).toBe(303);
    const row = await ccsApplication();
    expect(row).toMatchObject({ status: 'returned', org_status: 'pending' });
    expect(row.saso_remarks).toBe('Accreditation cancelled: The adviser letter was withdrawn.');
    const log = await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'saso.accreditation.cancel' AND target_id = ?", [id]);
    expect(log.n).toBe(1);
  });
  it('it cannot be cancelled twice', async () => {
    await post(await login('sasoAdmin'), `/saso/accreditations/${id}/cancel`, { remarks: 'Again.' });
    expect((await ccsApplication()).saso_remarks).toBe('Accreditation cancelled: The adviser letter was withdrawn.');
  });
  it('cancelling the SSC\'s accreditation never makes the SSC pending', async () => {
    const ssc = await one("SELECT id FROM accreditations WHERE org_id = 1 ORDER BY id DESC LIMIT 1");
    if (!ssc) return;
    await pool.query("UPDATE accreditations SET status = 'approved' WHERE id = ?", [ssc.id]);
    await post(await login('sasoAdmin'), `/saso/accreditations/${ssc.id}/cancel`, { remarks: 'Test.' });
    expect((await one('SELECT status FROM organizations WHERE id = 1')).status).toBe('active');
  });
});
