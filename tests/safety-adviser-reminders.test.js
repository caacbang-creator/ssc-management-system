// C89a safety reports, C89b the adviser's signed endorsement, C89c activity deadline reminders.
const { pool, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');
const { sendActivityReminders } = require('../reminders');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const idFrom = (res) => Number(res.headers.location.split('/').pop());
const status = async (id) => (await one('SELECT status FROM events WHERE id = ?', [id])).status;

// PRO drafts; returns the id
async function draft(title, activityType, date = day(40)) {
  const res = await post(await login('sscPro'), '/manage/events', {
    title, description: 'C89 test.', event_date: date, start_time: '08:00', end_time: '17:00', activity_type: activityType
  });
  expect(res.status).toBe(303);
  return idFrom(res);
}
// Draft -> pending -> SASO review -> published (every document in)
async function published(title, activityType) {
  const id = await draft(title, activityType);
  await post(await login('sscPro'), `/manage/events/${id}/submit`);
  await post(await login('sscVp'), `/manage/events/${id}/approve`);
  await completeEventDocuments(id);
  await post(await login('sasoAdmin'), `/saso/reviews/events/${id}/approve`);
  expect(await status(id)).toBe('published');
  return id;
}
// The activity "took place" two days ago
const holdInPast = (id) => pool.query('UPDATE events SET event_date = CURDATE() - INTERVAL 2 DAY WHERE id = ?', [id]);

describe('the adviser\'s signed endorsement (C89b)', () => {
  it('is a required document: SASO cannot approve without it', async () => {
    const id = await draft('Adviser test', 'on_campus');
    expect((await (await login('sscPro')).get(`/manage/events/${id}`)).text).toContain('Adviser&#39;s signed endorsement');
    await post(await login('sscPro'), `/manage/events/${id}/submit`);
    await post(await login('sscVp'), `/manage/events/${id}/approve`);
    await completeEventDocuments(id);
    await pool.query("DELETE FROM event_documents WHERE event_id = ? AND doc_key = 'adviser_endorsement'", [id]);
    const head = await login('sasoAdmin');
    expect((await head.get(`/saso/reviews/events/${id}`)).text).toContain('Required documents (7 of 8)');
    await post(head, `/saso/reviews/events/${id}/approve`);
    expect(await status(id)).toBe('saso_review');
  });
});

describe('safety reports (C89a)', () => {
  let trip;
  let outreach;
  let talk;
  beforeAll(async () => {
    trip = await published('Safety test field trip', 'field_trip');
    outreach = await published('Safety test outreach', 'outreach');
    talk = await published('Safety test on-campus talk', 'on_campus');
    for (const id of [trip, outreach, talk]) await holdInPast(id);
  });

  it('the officers see that it is due; only the President files it (PRO: 403)', async () => {
    const pro = await login('sscPro');
    expect((await pro.get(`/manage/events/${trip}`)).text).toContain('the President files the safety report');
    expect((await post(pro, `/manage/events/${trip}/safety-report`, { outcome: 'no_incident' })).status).toBe(403);
  });

  it('an incident without details is 422; with details it is filed once and SASO staff are told', async () => {
    const president = await login('sscPresident');
    expect((await post(president, `/manage/events/${trip}/safety-report`, { outcome: 'incident' })).status).toBe(422);
    expect((await post(president, `/manage/events/${trip}/safety-report`, { outcome: 'maybe' })).status).toBe(422);
    const res = await post(president, `/manage/events/${trip}/safety-report`, {
      outcome: 'incident', details: 'A student twisted an ankle on the trail.', actions_taken: 'First aid on site; parents informed.'
    });
    expect(res.status).toBe(303);
    const staff = await one(
      "SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role IN ('saso_moderator', 'saso_admin') AND n.message LIKE 'Incident reported%'");
    expect(staff.n).toBeGreaterThan(0);
    // Final: a second report changes nothing
    await post(president, `/manage/events/${trip}/safety-report`, { outcome: 'no_incident' });
    const rows = await one('SELECT COUNT(*) AS n, MAX(outcome) AS outcome FROM event_safety_reports WHERE event_id = ?', [trip]);
    expect(rows.n).toBe(1);
    expect(rows.outcome).toBe('incident');
  });

  it('an on-campus activity needs none; another organization\'s President gets 404', async () => {
    await post(await login('sscPresident'), `/manage/events/${talk}/safety-report`, { outcome: 'no_incident' });
    expect(await one('SELECT id FROM event_safety_reports WHERE event_id = ?', [talk])).toBeUndefined();
    expect((await post(await login('ccsPresident'), `/manage/events/${outreach}/safety-report`, { outcome: 'no_incident' })).status).toBe(404);
  });

  it('SASO sees incidents and the activities still missing a report; a student cannot (403)', async () => {
    const staff = await login('sasoModerator');
    const filed = (await staff.get('/saso/safety-reports')).text;
    expect(filed).toContain('Safety test field trip');
    expect(filed).toContain('twisted an ankle');
    const missing = (await staff.get('/saso/safety-reports?show=missing')).text;
    expect(missing).toContain('Safety test outreach');
    expect(missing).not.toContain('Safety test on-campus talk');
    expect((await staff.get(`/saso/reviews/events/${trip}`)).text).toContain('Incident reported');
    expect((await (await login('student')).get('/saso/safety-reports')).status).toBe(403);
  });
});

describe('activity deadline reminders (C89c)', () => {
  it('reminds about filing, reports, safety reports and exam blackouts, each only once', async () => {
    const soon = await draft('Reminder test: filing soon', 'on_campus', day(6));   // handbook: 5 days before
    await pool.query("INSERT INTO exam_periods (label, start_date, end_date) VALUES ('Reminder test midterms', ?, ?)", [day(10), day(14)]);
    const first = await sendActivityReminders();
    expect(first).toBeGreaterThan(0);
    const sent = async (kind, ref) => (await one('SELECT COUNT(*) AS n FROM reminder_log WHERE kind = ? AND ref LIKE ?', [kind, ref])).n;
    expect(await sent('proposal_filing', String(soon))).toBeGreaterThan(0);
    expect(await sent('activity_report', '%:1')).toBeGreaterThan(0);
    expect(await sent('safety_report', '%')).toBeGreaterThan(0);
    expect(await sent('exam_blackout', '%')).toBeGreaterThan(0);
    const author = await one(
      "SELECT n.message FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'casalvadora@my.cspc.edu.ph' AND n.message LIKE '%Reminder test: filing soon%'");
    expect(author.message).toContain('send "Reminder test: filing soon" to SASO');
    // The next hourly run sends nothing new
    expect(await sendActivityReminders()).toBe(0);
  });
});
