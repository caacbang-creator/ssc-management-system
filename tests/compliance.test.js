// F1 features with SASO defaults (C41): venue double-booking (FR-ACT-01/02), post-activity report
// (FR-ACT-03/04), compliance list (FR-CMP-01/02), officer terms (FR-TRM-01).
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

// A date N days from today, 'YYYY-MM-DD'
function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('venue double-booking (FR-ACT-01)', () => {
  let gym, seminar;
  beforeAll(async () => {
    gym = await one("SELECT id FROM venues WHERE name = 'CSPC Gymnasium'");
    seminar = await one("SELECT id, event_date, start_time, end_time FROM events WHERE title = 'Leadership Training Seminar'");
  });
  const form = (overrides) => ({
    title: 'Overlap Test', description: 'Testing the venue check.', venue_id: '', venue: '',
    event_date: '', start_time: '', end_time: '', capacity: '', ...overrides
  });

  it('another organization cannot book the same venue at an overlapping time (422, names the public event)', async () => {
    const agent = await login('ccsPresident');
    const res = await post(agent, '/manage/events', form({
      venue_id: String(gym.id), event_date: seminar.event_date, start_time: '10:00', end_time: '13:00'
    }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('Gymnasium is already booked');
    expect(res.text).toContain('Leadership Training Seminar');
  });
  it('the same venue later that day is fine', async () => {
    const agent = await login('ccsPresident');
    const res = await post(agent, '/manage/events', form({
      venue_id: String(gym.id), event_date: seminar.event_date, start_time: '13:00', end_time: '15:00'
    }));
    expect(res.status).toBe(303);
  });
  it('an event without an end time counts as two hours', async () => {
    const agent = await login('ccsPresident');
    // The seminar is 08:00-12:00; starting at 07:00 with no end time means 07:00-09:00: overlap
    const res = await post(agent, '/manage/events', form({ venue_id: String(gym.id), event_date: seminar.event_date, start_time: '07:00' }));
    expect(res.status).toBe(422);
  });
  it('an off-campus venue is never checked', async () => {
    const agent = await login('ccsPresident');
    const res = await post(agent, '/manage/events', form({ venue: 'Naga City Hall', event_date: seminar.event_date, start_time: '09:00' }));
    expect(res.status).toBe(303);
  });
  it('a venue id that is not on the list is refused', async () => {
    const agent = await login('ccsPresident');
    const res = await post(agent, '/manage/events', form({ venue_id: '99999', event_date: day(30), start_time: '09:00' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('Choose a venue from the list.');
  });
});

describe('post-activity report (FR-ACT-03)', () => {
  let eventId;
  beforeAll(async () => {
    eventId = (await one("SELECT id FROM events WHERE title = 'Freshmen Coding Orientation'")).id;
  });
  it('completing needs the narrative and the attendance (422, typed text kept)', async () => {
    const agent = await login('ccsPresident');
    const res = await post(agent, `/manage/events/${eventId}/complete`, { documentation: 'It went well.', attendance: 'many' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('whole number');
    expect(res.text).toContain('It went well.');
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('published');
  });
  it('another organization cannot file the report (404)', async () => {
    const res = await post(await login('sscPresident'), `/manage/events/${eventId}/complete`, { documentation: 'x', attendance: '1' });
    expect(res.status).toBe(404);
  });
  it('with both, the event is completed and the report saved', async () => {
    await post(await login('ccsPresident'), `/manage/events/${eventId}/complete`, { documentation: '55 freshmen joined the lab tour.', attendance: '55' });
    const e = await one('SELECT status, documentation, actual_attendance, report_submitted_at FROM events WHERE id = ?', [eventId]);
    expect(e.status).toBe('completed');
    expect(e.actual_attendance).toBe(55);
    expect(e.report_submitted_at).not.toBeNull();
  });
  it('a future event cannot be completed', async () => {
    const future = await one("SELECT id FROM events WHERE title = 'Leadership Training Seminar'");
    await post(await login('sscPro'), `/manage/events/${future.id}/complete`, { documentation: 'Early.', attendance: '1' });
    expect((await one('SELECT status FROM events WHERE id = ?', [future.id])).status).toBe('published');
  });
});

describe('compliance (FR-CMP-01/02, FR-ACT-04)', () => {
  beforeAll(() => resetDatabase());   // the overdue event is back to "not reported"
  it('SASO sees every organization and the overdue report', async () => {
    const res = await (await login('sasoModerator')).get('/saso/compliance');
    expect(res.status).toBe(200);
    expect(res.text).toContain('College of Computer Studies - College Student Council');
    expect(res.text).toContain('Freshmen Coding Orientation');
  });
  it('a President sees only their own organization', async () => {
    const res = await (await login('ccsPresident')).get('/manage/compliance');
    expect(res.status).toBe(200);
    expect(res.text).toContain('1 overdue');
    expect(res.text).not.toContain('Supreme Student Council</a>');
  });
  it('only Presidents and SASO may open it', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/compliance')).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/compliance')).status).toBe(403);
    expect((await (await login('student')).get('/saso/compliance')).status).toBe(403);
  });
});

describe('officer terms (FR-TRM-01)', () => {
  it('last year\'s roster is shown read-only', async () => {
    const res = await (await login('ccsPresident')).get('/manage/members?year=2025-2026');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Past year (read-only)');
    expect(res.text).not.toContain('/position"');
  });
  it('a year that is not on the list shows the current year', async () => {
    const res = await (await login('ccsPresident')).get("/manage/members?year=1999-2000' OR 1=1");
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('Past year (read-only)');
  });
  it('carry over adds last year\'s active members once, as plain members', async () => {
    const agent = await login('ccsPresident');
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const aisha = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    await post(agent, '/manage/members/carry-over');
    await post(agent, '/manage/members/carry-over');   // a second click adds nobody
    const rows = (await pool.query(
      "SELECT position, status FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = '2026-2027'", [ccs.id, aisha.id]
    ))[0];
    expect(rows.length).toBe(1);
    // Aisha already had a pending request this year: UNIQUE keeps that row; it is not overwritten
    expect(rows[0].status).toBe('pending');
    const mika = await one("SELECT position FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND u.email = 'mika.delapena@my.cspc.edu.ph' AND m.school_year = '2026-2027'", [ccs.id]);
    expect(mika.position).toBe('president');   // the current President is not touched
  });
  it('earlier years are never changed', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const n = await one("SELECT COUNT(*) AS n FROM org_members WHERE org_id = ? AND school_year = '2025-2026'", [ccs.id]);
    expect(Number(n.n)).toBe(3);
  });
  it('SASO can view an earlier roster too', async () => {
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    const res = await (await login('sasoModerator')).get(`/saso/organizations/${ccs.id}?year=2025-2026`);
    expect(res.text).toContain('Roster 2025-2026');
  });
});
