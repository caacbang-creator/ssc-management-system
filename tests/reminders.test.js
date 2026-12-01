// Day-before event reminders (C49)
const { pool, one, resetDatabase } = require('./helpers');
const { sendEventReminders, formatTime } = require('../reminders');

let tomorrowId, laterId, aisha;
beforeAll(async () => {
  await resetDatabase();
  const pro = await one("SELECT id FROM users WHERE email = 'casalvadora@my.cspc.edu.ph'");
  aisha = (await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'")).id;
  const add = async (title, days, status) => (await pool.query(
    `INSERT INTO events (org_id, title, description, venue, event_date, start_time, status, created_by, reviewed_by)
     VALUES (1, ?, 'Fake test event.', 'Room 2', CURDATE() + INTERVAL ? DAY, '14:30', ?, ?, ?)`,
    [title, days, status, pro.id, pro.id]
  ))[0].insertId;
  tomorrowId = await add('Reminder Test Tomorrow', 1, 'published');
  laterId = await add('Reminder Test Next Week', 7, 'published');
  const cancelledId = await add('Reminder Test Cancelled', 1, 'cancelled');
  for (const id of [tomorrowId, laterId, cancelledId]) {
    await pool.query('INSERT INTO event_registrations (event_id, user_id) VALUES (?, ?)', [id, aisha]);
  }
  // Seeded registrations for other events tomorrow are reminded too; start from a clean count
  await pool.query("UPDATE event_registrations r JOIN events e ON e.id = r.event_id SET r.reminder_sent_at = NOW() WHERE e.title NOT LIKE 'Reminder Test%'");
});
afterAll(() => pool.end());

describe('event reminders', () => {
  it('reminds a registered student the day before, and only for published events', async () => {
    expect(await sendEventReminders()).toBe(1);
    const note = await one('SELECT message, link FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [aisha]);
    expect(note.message).toBe('Reminder: Reminder Test Tomorrow is tomorrow.');
    expect(note.link).toBe(`/events/${tomorrowId}`);
  });
  it('never twice: the second run sends nothing', async () => {
    expect(await sendEventReminders()).toBe(0);
    expect((await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE 'Reminder: Reminder Test%'")).n).toBe(1);
  });
  it('an event next week is not reminded yet', async () => {
    const r = await one('SELECT reminder_sent_at FROM event_registrations WHERE event_id = ?', [laterId]);
    expect(r.reminder_sent_at).toBeNull();
  });
  it('times are written for people', () => {
    expect(formatTime('14:30:00')).toBe('2:30 PM');
    expect(formatTime('00:05')).toBe('12:05 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
  });
});
