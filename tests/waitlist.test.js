// Cancelling a registration and the event waitlist (C47).
const { pool, login, post, one, resetDatabase } = require('./helpers');

let eventId;
beforeAll(async () => {
  await resetDatabase();
  // A fake SSC event in 5 days with ONE spot
  const pro = await one("SELECT id FROM users WHERE email = 'casalvadora@my.cspc.edu.ph'");
  const [r] = await pool.query(
    `INSERT INTO events (org_id, title, description, venue, event_date, start_time, capacity, status, created_by, reviewed_by)
     VALUES (1, 'Waitlist Test Forum', 'Fake test event.', 'Room 1', CURDATE() + INTERVAL 5 DAY, '09:00', 1, 'published', ?, ?)`,
    [pro.id, pro.id]
  );
  eventId = r.insertId;
});
afterAll(() => pool.end());

const userId = async (email) => (await one('SELECT id FROM users WHERE email = ?', [email])).id;

describe('waitlist', () => {
  it('while spots are left, the waitlist is refused: register instead', async () => {
    const aisha = await login('student');
    await post(aisha, `/events/${eventId}/waitlist`);
    expect(await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).toEqual({ n: 0 });
    expect((await post(aisha, `/events/${eventId}/register`)).status).toBe(303);
  });
  it('the event is full: another student joins the waitlist once (UNIQUE)', async () => {
    const liza = await login('liza');
    const page = await liza.get(`/events/${eventId}`);
    expect(page.text).toContain('Join the waitlist');
    await post(liza, `/events/${eventId}/waitlist`);
    await post(liza, `/events/${eventId}/waitlist`);
    expect(await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).toEqual({ n: 1 });
    expect((await liza.get(`/events/${eventId}`)).text).toContain('number 1 on the waitlist');
  });
  it('a registered student cannot also wait', async () => {
    await post(await login('student'), `/events/${eventId}/waitlist`);
    expect(await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).toEqual({ n: 1 });
  });
  it('a student with no registration cancels nothing (ownership in the SQL)', async () => {
    await post(await login('member'), `/events/${eventId}/cancel`);
    expect(await one('SELECT COUNT(*) AS n FROM event_registrations WHERE event_id = ?', [eventId])).toEqual({ n: 1 });
  });
  it('cancelling gives the spot to the first one waiting, who is notified', async () => {
    await post(await login('student'), `/events/${eventId}/cancel`);
    const liza = await userId('liza.ramos@my.cspc.edu.ph');
    expect(await one('SELECT user_id FROM event_registrations WHERE event_id = ?', [eventId])).toEqual({ user_id: liza });
    expect(await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).toEqual({ n: 0 });
    const note = await one('SELECT message FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [liza]);
    expect(note.message).toContain('Waitlist Test Forum');
  });
  it('leaving the waitlist works and only once', async () => {
    const paolo = await login('member');
    await post(paolo, `/events/${eventId}/waitlist`);
    expect((await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).n).toBe(1);
    await post(paolo, `/events/${eventId}/waitlist/leave`);
    expect((await one('SELECT COUNT(*) AS n FROM event_waitlist WHERE event_id = ?', [eventId])).n).toBe(0);
    const again = await post(paolo, `/events/${eventId}/waitlist/leave`);
    expect(again.status).toBe(303);
  });
  it('on the day of the event a registration can no longer be cancelled', async () => {
    await pool.query('UPDATE events SET event_date = CURDATE() WHERE id = ?', [eventId]);
    await post(await login('liza'), `/events/${eventId}/cancel`);
    expect((await one('SELECT COUNT(*) AS n FROM event_registrations WHERE event_id = ?', [eventId])).n).toBe(1);
  });
  it('without login the buttons are refused', async () => {
    const { request, app } = require('./helpers');
    const res = await request(app).post(`/events/${eventId}/waitlist`);
    expect([302, 403]).toContain(res.status);
  });
});
