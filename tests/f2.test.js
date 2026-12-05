// F2 features (C42): password reset, attendance + certificate, evaluations.
const crypto = require('crypto');
const { pool, visitor, login, post, one, resetDatabase, enterCode } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

describe('password reset (FR-ACC-02)', () => {
  it('the page gives the same answer for a known and an unknown e-mail', async () => {
    const a = await visitor();
    const known = await post(a, '/forgot-password', { email: 'aisha.mamalinta@my.cspc.edu.ph' });
    const b = await visitor();
    const unknown = await post(b, '/forgot-password', { email: 'nobody.here@my.cspc.edu.ph' });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    const msg = 'If that e-mail has an account';
    expect(known.text).toContain(msg);
    expect(unknown.text).toContain(msg);
  });
  it('only the hash of the code is stored', async () => {
    const row = await one("SELECT r.token_hash FROM password_resets r JOIN users u ON u.id = r.user_id WHERE u.email = 'aisha.mamalinta@my.cspc.edu.ph'");
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('a made-up or badly formed code shows "expired" (410)', async () => {
    const a = await visitor();
    expect((await a.get(`/reset-password/${'a'.repeat(64)}`)).status).toBe(410);
    expect((await a.get("/reset-password/abc' OR 1=1")).status).toBe(410);
  });
  it('a valid code sets the new password once; the second use is refused', async () => {
    const token = crypto.randomBytes(32).toString('hex');
    const user = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    await pool.query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 MINUTE)', [user.id, sha256(token)]);
    const a = await visitor();
    expect((await a.get(`/reset-password/${token}`)).status).toBe(200);
    expect((await post(a, `/reset-password/${token}`, { password: 'short', confirmPassword: 'short' })).status).toBe(422);
    const ok = await post(a, `/reset-password/${token}`, { password: 'reset-pass-123', confirmPassword: 'reset-pass-123' });
    expect(ok.headers.location).toBe('/login');
    expect((await post(a, `/reset-password/${token}`, { password: 'another-pass-1', confirmPassword: 'another-pass-1' })).status).toBe(410);
    const fresh = await visitor();
    const relog = await post(fresh, '/login', { email: 'aisha.mamalinta@my.cspc.edu.ph', password: 'reset-pass-123' });
    expect(relog.headers.location).toBe('/dashboard');   // C92a: a demo account, two-step off
  });
  it('an expired code does not work', async () => {
    const token = crypto.randomBytes(32).toString('hex');
    const user = await one("SELECT id FROM users WHERE email = 'liza.ramos@my.cspc.edu.ph'");
    await pool.query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() - INTERVAL 1 MINUTE)', [user.id, sha256(token)]);
    expect((await (await visitor()).get(`/reset-password/${token}`)).status).toBe(410);
  });
});

describe('attendance (FR-ATT-01)', () => {
  let eventId;
  beforeAll(async () => {
    eventId = (await one("SELECT id FROM events WHERE title = 'SSC General Assembly'")).id;
  });
  it('another organization cannot open it (404); the SSC PRO can, on the event day', async () => {
    expect((await post(await login('ccsPresident'), `/manage/events/${eventId}/attendance/open`)).status).toBe(404);
    expect((await post(await login('sscPro'), `/manage/events/${eventId}/attendance/open`)).status).toBe(303);
  });
  it('the code is never on the public page', async () => {
    const { attendance_code: code } = await one('SELECT attendance_code FROM events WHERE id = ?', [eventId]);
    const page = await (await login('member')).get(`/events/${eventId}`);
    expect(page.text).toContain('Attendance code');
    expect(page.text).not.toContain(code);
  });
  it('a wrong code is refused; the right code records once', async () => {
    const { attendance_code: code } = await one('SELECT attendance_code FROM events WHERE id = ?', [eventId]);
    const paolo = await login('member');
    await post(paolo, `/events/${eventId}/attend`, { code: 'ZZZZZZ' });
    const paoloId = (await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'")).id;
    expect(await one('SELECT id FROM event_attendance WHERE event_id = ? AND user_id = ?', [eventId, paoloId])).toBeUndefined();
    await post(paolo, `/events/${eventId}/attend`, { code: code.toLowerCase() });   // case does not matter
    await post(paolo, `/events/${eventId}/attend`, { code });
    expect(Number((await one('SELECT COUNT(*) AS n FROM event_attendance WHERE event_id = ? AND user_id = ?', [eventId, paoloId])).n)).toBe(1);
  });
  it('someone who did not register cannot record attendance even with the code', async () => {
    const { attendance_code: code } = await one('SELECT attendance_code FROM events WHERE id = ?', [eventId]);
    const mika = await login('ccsPresident');
    await post(mika, `/events/${eventId}/attend`, { code });
    const mikaId = (await one("SELECT id FROM users WHERE email = 'mika.delapena@my.cspc.edu.ph'")).id;
    expect(await one('SELECT id FROM event_attendance WHERE event_id = ? AND user_id = ?', [eventId, mikaId])).toBeUndefined();
  });
  it('a future event cannot open attendance', async () => {
    const future = await one("SELECT id FROM events WHERE title = 'Leadership Training Seminar'");
    await post(await login('sscPro'), `/manage/events/${future.id}/attendance/open`);
    expect((await one('SELECT attendance_code FROM events WHERE id = ?', [future.id])).attendance_code).toBeNull();
  });
});

describe('certificate (FR-ATT-02) and evaluation (FR-EVL-01/02)', () => {
  let assembly;
  beforeAll(async () => {
    assembly = (await one("SELECT id FROM events WHERE title = 'Freshmen Welcome Assembly'")).id;
  });
  it('an attendee of a completed event gets a certificate with their name', async () => {
    const res = await (await login('member')).get(`/events/${assembly}/certificate`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Certificate of Participation');
    expect(res.text).toContain('Paolo Reyes');
  });
  it('someone who did not attend gets 404', async () => {
    expect((await (await login('ccsPresident')).get(`/events/${assembly}/certificate`)).status).toBe(404);
  });
  it('Liza attended but did not evaluate yet: invalid ratings are 422, a good one is saved once', async () => {
    const agent = await login('liza');
    expect((await agent.get(`/events/${assembly}/evaluate`)).status).toBe(200);
    expect((await post(agent, `/events/${assembly}/evaluate`, { rating_content: '9', rating_organization: '3', rating_venue: '3' })).status).toBe(422);
    expect((await post(agent, `/events/${assembly}/evaluate`, { rating_content: '5', rating_organization: '5', rating_venue: '4', comment: 'Great.' })).status).toBe(303);
    await post(agent, `/events/${assembly}/evaluate`, { rating_content: '1', rating_organization: '1', rating_venue: '1' });
    expect(Number((await one('SELECT COUNT(*) AS n FROM event_evaluations WHERE event_id = ?', [assembly])).n)).toBe(3);
  });
  it('someone who did not attend cannot evaluate (404)', async () => {
    expect((await (await login('ccsPresident')).get(`/events/${assembly}/evaluate`)).status).toBe(404);
  });
  it('officers and SASO see averages and comments, never names', async () => {
    const officer = await (await login('sscPro')).get(`/manage/events/${assembly}/evaluations`);
    expect(officer.status).toBe(200);
    expect(officer.text).toContain('The campus tour was the best part.');
    expect(officer.text).not.toContain('Paolo');
    const saso = await (await login('sasoModerator')).get(`/saso/events/${assembly}/evaluations`);
    expect(saso.status).toBe(200);
    expect(saso.text).not.toContain('Reyes');
  });
  it('another organization\'s officers cannot see them (404)', async () => {
    expect((await (await login('ccsPresident')).get(`/manage/events/${assembly}/evaluations`)).status).toBe(404);
  });
});
