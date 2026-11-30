// F2 features, part 2 (C43): memos, semester report, search and pages, venue list.
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');
const { semesterOf } = require('../routes/sasoReport');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('memos (FR-MEM-01/02)', () => {
  let memoId, ccsId;
  beforeAll(async () => {
    ccsId = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
  });
  it('a memo needs a title, text and at least one organization (422)', async () => {
    const res = await post(await login('sasoModerator'), '/saso/memos', { title: '', body: '', audience: 'selected' });
    expect(res.status).toBe(422);
  });
  it('SASO staff sends a memo to CCS-CSC only; an unknown organization id in the form is ignored', async () => {
    const res = await post(await login('sasoModerator'), '/saso/memos', {
      title: 'Submit your plan of activities', body: 'Please send your plan by Friday.', audience: 'selected', orgIds: [String(ccsId), '99999']
    });
    expect(res.status).toBe(303);
    memoId = Number(res.headers.location.split('/').pop());
    const recipients = (await pool.query('SELECT org_id FROM memo_recipients WHERE memo_id = ?', [memoId]))[0];
    expect(recipients.map((r) => r.org_id)).toEqual([ccsId]);
  });
  it('the CCS-CSC President is notified and acknowledges once', async () => {
    const mika = await login('ccsPresident');
    expect((await mika.get('/notifications')).text).toContain('Submit your plan of activities');
    expect((await post(mika, `/manage/memos/${memoId}/acknowledge`)).status).toBe(303);
    await post(mika, `/manage/memos/${memoId}/acknowledge`);
    const row = await one('SELECT acknowledged_at FROM memo_recipients WHERE memo_id = ? AND org_id = ?', [memoId, ccsId]);
    expect(row.acknowledged_at).not.toBeNull();
    expect(Number((await one('SELECT COUNT(*) AS n FROM audit_log WHERE action = ?', ['org.memo.acknowledge'])).n)).toBe(1);
  });
  it('a President of an organization that was not addressed gets 404', async () => {
    const res = await (await login('sscPresident')).get(`/manage/memos/${memoId}`);
    expect(res.status).toBe(404);
  });
  it('SASO sees who acknowledged', async () => {
    const res = await (await login('sasoAdmin')).get(`/saso/memos/${memoId}`);
    expect(res.text).toContain('Acknowledged: 1 of 1');
  });
  it('only SASO can send memos', async () => {
    expect((await post(await login('ccsPresident'), '/saso/memos', { title: 'x', body: 'y', audience: 'all' })).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/memos')).status).toBe(403);
  });
});

describe('semester report (FR-RPT-01/02)', () => {
  it('semesters: June-October, November-March, April-May', () => {
    expect(semesterOf(new Date(2026, 6, 10))).toMatchObject({ from: '2026-06-01', to: '2026-10-31' });
    expect(semesterOf(new Date(2026, 10, 22))).toMatchObject({ from: '2026-11-01', to: '2027-03-31' });
    expect(semesterOf(new Date(2027, 1, 1))).toMatchObject({ from: '2026-11-01', to: '2027-03-31' });
    expect(semesterOf(new Date(2027, 4, 1))).toMatchObject({ from: '2027-04-01', to: '2027-05-31' });
  });
  it('SASO staff (head and moderators) see the report; others do not (C62)', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/report')).status).toBe(200);
    expect((await (await login('sasoModerator')).get('/saso/report')).status).toBe(200);
    expect((await (await login('ccsPresident')).get('/saso/report')).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/report')).status).toBe(403);
    expect((await (await login('sasoModerator')).get('/saso')).status).toBe(200);   // the rest of /saso still works
  });
  it('bad dates are 422', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/report?from=2026-13-01&to=2026-12-01')).status).toBe(422);
    expect((await (await login('sasoAdmin')).get('/saso/report?from=2026-12-01&to=2026-11-01')).status).toBe(422);
  });
  it('the CSV is a file with counts and no personal data', async () => {
    const res = await (await login('sasoAdmin')).get('/saso/report/csv?from=2026-01-01&to=2027-12-31');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.text).toContain('College of Computer Studies - College Student Council');
    expect(res.text).not.toMatch(/@|Reyes|Dela Pe/);
  });
});

describe('search and pages (FR-SRC-01)', () => {
  it('news search finds by word inside one organization', async () => {
    const all = await request(app).get('/announcements?org=1&q=Enrollment');
    expect(all.status).toBe(200);
    expect(all.text).toContain('Enrollment advisory for the second semester');
    const none = await request(app).get('/announcements?org=1&q=zzzznothing');
    expect(none.text).toContain('No news matches');
  });
  it('the search text is shown escaped, never as HTML', async () => {
    const res = await request(app).get('/events?org=1&q=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;');
  });
  it('a bad page number falls back to page 1', async () => {
    expect((await request(app).get('/events?org=1&page=abc')).status).toBe(200);
    expect((await request(app).get("/announcements?org=1&page=-1' OR 1=1")).status).toBe(200);
  });
  it('event search finds an event by a word of its title', async () => {
    const res = await request(app).get('/events?org=1&q=Leadership');
    expect(res.text).toContain('Leadership Training Seminar');
  });
});

describe('venue list (FR-ACT-02)', () => {
  it('the SASO head adds a venue with its hours and days; a duplicate is 422', async () => {
    const head = await login('sasoAdmin');
    const lobby = { name: 'Engineering Lobby', open_time: '08:00', close_time: '17:00', open_days: ['mon', 'tue', 'wed', 'thu', 'fri'] };
    expect((await post(head, '/saso/venues', lobby)).status).toBe(303);
    expect((await post(head, '/saso/venues', lobby)).status).toBe(422);
  });
  it('a retired venue cannot be chosen for a new event', async () => {
    const head = await login('sasoAdmin');
    const lobby = await one("SELECT id FROM venues WHERE name = 'Engineering Lobby'");
    await post(head, `/saso/venues/${lobby.id}/retire`);
    const res = await post(await login('ccsPresident'), '/manage/events', {
      title: 'Lobby Talk', description: 'x', venue_id: String(lobby.id), venue: '', event_date: '2027-01-15', start_time: '09:00', end_time: '', capacity: ''
    });
    expect(res.status).toBe(422);
  });
  it('only the SASO head manages venues', async () => {
    expect((await (await login('sasoModerator')).get('/saso/venues')).status).toBe(403);
    expect((await (await login('ccsPresident')).get('/saso/venues')).status).toBe(403);
  });
});
