// C76: one attached file on SASO memos, documents and news posts; news linked to a past event.
// Files are private: each is sent only by a route that checks who may see the record.
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
const FAKE_PDF = Buffer.from('plain text pretending to be a PDF');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

// A multipart form with the agent's CSRF token and one file
function send(agent, url, fields, file = PDF, filename = 'Signed copy.pdf', type = 'application/pdf') {
  let req = agent.post(url).field('_csrf', agent.csrf);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return file ? req.attach('file', file, { filename, contentType: type }) : req;
}
const idFrom = (res) => Number(res.headers.location.split('/').pop());

describe('SASO memo with an attached file (C76)', () => {
  let memoId;
  let ccs;
  beforeAll(async () => { ccs = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id; });

  it('a fake PDF is refused (422) and nothing is saved', async () => {
    const before = (await one('SELECT COUNT(*) AS n FROM memos')).n;
    const res = await send(await login('sasoModerator'), '/saso/memos',
      { title: 'Fake file', body: 'Text', audience: 'selected', orgIds: String(ccs) }, FAKE_PDF);
    expect(res.status).toBe(422);
    expect(res.text).toContain('not a real PDF, JPG or PNG');
    expect((await one('SELECT COUNT(*) AS n FROM memos')).n).toBe(before);
  });
  it('a real PDF is saved with a server-chosen name and the original name as its label', async () => {
    const res = await send(await login('sasoModerator'), '/saso/memos',
      { title: 'Accreditation guidelines', body: 'Please read the attached guidelines.', audience: 'selected', orgIds: String(ccs) });
    expect(res.status).toBe(303);
    memoId = idFrom(res);
    const row = await one('SELECT attachment_file, attachment_type, attachment_label FROM memos WHERE id = ?', [memoId]);
    expect(row.attachment_type).toBe('pdf');
    expect(row.attachment_label).toBe('Signed copy.pdf');
    expect(row.attachment_file).toMatch(/^\d+-[0-9a-f]{16}\.pdf$/);
  });
  it('SASO and the receiving President can open it; another organization gets 404; a student 403', async () => {
    const saso = await (await login('sasoAdmin')).get(`/saso/memos/${memoId}/file`);
    expect(saso.status).toBe(200);
    expect(saso.headers['content-type']).toContain('application/pdf');
    expect((await (await login('ccsPresident')).get(`/manage/memos/${memoId}/file`)).status).toBe(200);
    expect((await (await login('sscPresident')).get(`/manage/memos/${memoId}/file`)).status).toBe(404);
    expect((await (await login('student')).get(`/saso/memos/${memoId}/file`)).status).toBe(403);
    expect((await (await login('ccsPresident')).get(`/manage/memos/${memoId}`)).text).toContain('Signed copy.pdf');
  });
});

describe('document with an attached file (C76)', () => {
  let docId;
  it('the President saves a draft with a PNG; only its officers can open it while it is a draft', async () => {
    const res = await send(await login('sscPresident'), '/manage/documents',
      { title: 'Minutes of the first meeting', doc_type: 'minutes', body: 'Called to order at 3 PM.' }, PNG, 'minutes.png', 'image/png');
    expect(res.status).toBe(303);
    docId = idFrom(res);
    expect((await (await login('sscPresident')).get(`/manage/documents/${docId}/file`)).status).toBe(200);
    expect((await (await login('ccsPresident')).get(`/manage/documents/${docId}/file`)).status).toBe(404);
    expect((await (await visitor()).get(`/documents/other/${docId}/file`)).status).toBe(404);   // not published
  });
  it('"Remove the attached file" clears it', async () => {
    const res = await send(await login('sscPresident'), `/manage/documents/${docId}`,
      { title: 'Minutes of the first meeting', doc_type: 'minutes', body: 'Called to order at 3 PM.', removeFile: 'yes' }, null);
    expect(res.status).toBe(303);
    expect((await one('SELECT attachment_file FROM documents WHERE id = ?', [docId])).attachment_file).toBeNull();
  });
});

describe('news post: attached file and a recap of a past event (C76)', () => {
  let pastEventId;
  let otherOrgEventId;
  let newsId;
  beforeAll(async () => {
    // One SSC event that already happened, and one event of another organization
    const ssc = await one("SELECT id FROM events WHERE org_id = 1 AND status IN ('published', 'completed') ORDER BY id LIMIT 1");
    await pool.query('UPDATE events SET event_date = CURDATE() - INTERVAL 3 DAY WHERE id = ?', [ssc.id]);
    pastEventId = ssc.id;
    otherOrgEventId = (await one('SELECT id FROM events WHERE org_id <> 1 ORDER BY id LIMIT 1')).id;
  });

  it('the form lists the past event', async () => {
    expect((await (await login('sscPro')).get('/manage/announcements/new')).text).toContain(`value="${pastEventId}"`);
  });
  it('another organization\'s event is refused (422)', async () => {
    const res = await send(await login('sscPro'), '/manage/announcements', {
      title: 'Recap', category: 'general', audience: 'all', body: 'It went well.', news_date: '2026-01-05',
      publish_at: '', event_id: String(otherOrgEventId)
    }, null);
    expect(res.status).toBe(422);
  });
  it('a recap with a PDF is saved, approved, then public with its file and listed on the event page', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await send(await login('sscPro'), '/manage/announcements', {
      title: 'Thank you for joining the drive', category: 'general', audience: 'all', body: 'Here are the results.',
      news_date: today, publish_at: '', event_id: String(pastEventId)
    }, PDF, 'results.pdf');
    expect(res.status).toBe(303);
    newsId = idFrom(res);
    expect((await (await visitor()).get(`/announcements/${newsId}/file`)).status).toBe(404);   // still a draft
    const pro = await login('sscPro');
    await post(pro, `/manage/announcements/${newsId}/submit`);
    await post(await login('sscVp'), `/manage/announcements/${newsId}/approve`);
    expect((await one('SELECT status FROM announcements WHERE id = ?', [newsId])).status).toBe('published');

    const guest = await visitor();
    const file = await guest.get(`/announcements/${newsId}/file`);
    expect(file.status).toBe(200);
    expect(file.headers['content-disposition']).toContain('results.pdf');
    expect((await guest.get(`/announcements/${newsId}`)).text).toContain('About the event');
    expect((await guest.get(`/events/${pastEventId}`)).text).toContain('Thank you for joining the drive');
  });
  it('a typed file route for a missing post is 404', async () => {
    expect((await request(app).get('/announcements/999999/file')).status).toBe(404);
  });
});
