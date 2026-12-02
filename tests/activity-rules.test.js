// C86 (CSPC Student Handbook ch. 6, Appendices IV/V/VIII): kinds of activity, required documents,
// SASO approves only with every document, exam blackout weeks, and the filing-deadline warning.
const { pool, request, app, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const eventForm = (extra) => ({ title: 'Handbook test activity', description: 'Testing the handbook rules.',
  event_date: day(40), start_time: '09:00', end_time: '11:00', activity_type: 'on_campus', ...extra });
const idFrom = (res) => Number(res.headers.location.split('/').pop());
function upload(agent, eventId, key, body = PDF, type = 'application/pdf', name = 'doc.pdf') {
  return agent.post(`/manage/events/${eventId}/documents/${key}`).field('_csrf', agent.csrf)
    .attach('file', body, { filename: name, contentType: type });
}

describe('kinds of activity (C86)', () => {
  it('the form lists the handbook\'s kinds of activity; an unknown kind is 422', async () => {
    const pro = await login('sscPro');
    expect((await pro.get('/manage/events/new')).text).toContain('Field trip / educational tour');
    expect((await post(pro, '/manage/events', eventForm({ activity_type: 'party' }))).status).toBe(422);
  });
  it('an off-campus activity needs the CMO 63 form; medical certificates come from each student (C87b)', async () => {
    const pro = await login('sscPro');
    const res = await post(pro, '/manage/events', eventForm({ activity_type: 'field_trip' }));
    expect(res.status).toBe(303);
    const page = (await pro.get(`/manage/events/${idFrom(res)}`)).text;
    expect(page).toContain('CMO No. 63 form');
    expect(page).not.toContain('Medical clearance of the students');
  });
});

describe('required documents (C86)', () => {
  let eventId;
  beforeAll(async () => {
    eventId = idFrom(await post(await login('sscPro'), '/manage/events', eventForm()));
  });
  it('an officer uploads a document; a fake PDF is 422; a document this kind does not need is 404', async () => {
    const pro = await login('sscPro');
    expect((await upload(pro, eventId, 'proposal')).status).toBe(303);
    expect(await one('SELECT doc_key FROM event_documents WHERE event_id = ? AND doc_key = ?', [eventId, 'proposal'])).toBeDefined();
    expect((await upload(pro, eventId, 'budget', Buffer.from('not a pdf'))).status).toBe(422);
    expect((await upload(pro, eventId, 'cmo63')).status).toBe(404);   // on-campus needs no CMO 63
  });
  it('another organization\'s officer cannot upload or open it (404)', async () => {
    const ccs = await login('ccsPresident');
    expect((await upload(ccs, eventId, 'budget')).status).toBe(404);
    expect((await ccs.get(`/manage/events/${eventId}/documents/proposal`)).status).toBe(404);
  });
  it('SASO cannot approve while documents are missing; with every document it can', async () => {
    await post(await login('sscPro'), `/manage/events/${eventId}/submit`);
    const vpRes = await post(await login('sscVp'), `/manage/events/${eventId}/approve`);
    expect(vpRes.status).toBe(303);
    const head = await login('sasoAdmin');
    expect((await head.get(`/saso/reviews/events/${eventId}`)).text).toContain('Required documents (1 of 7)');
    await post(head, `/saso/reviews/events/${eventId}/approve`);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
    await completeEventDocuments(eventId);
    expect((await post(head, `/saso/reviews/events/${eventId}/approve`)).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('published');
  });
});

describe('exam periods (C86)', () => {
  it('SASO staff add an exam period; a student cannot (403); bad dates are 422', async () => {
    const staff = await login('sasoModerator');
    expect((await post(staff, '/saso/exams', { label: 'Midterms', start_date: day(60), end_date: day(55) })).status).toBe(422);
    expect((await post(staff, '/saso/exams', { label: 'Midterms', start_date: day(60), end_date: day(64) })).status).toBe(303);
    expect((await post(await login('student'), '/saso/exams', { label: 'X', start_date: day(1), end_date: day(2) })).status).toBe(403);
  });
  it('an activity in the week before the exams, or during them, is refused (422); after them it is fine', async () => {
    const pro = await login('sscPro');
    const before = await post(pro, '/manage/events', eventForm({ event_date: day(55) }));
    expect(before.status).toBe(422);
    expect(before.text).toContain('Midterms');
    expect((await post(pro, '/manage/events', eventForm({ event_date: day(62) }))).status).toBe(422);
    expect((await post(pro, '/manage/events', eventForm({ event_date: day(66) }))).status).toBe(303);
  });
});

describe('filing deadline: a warning, not a block (C86)', () => {
  it('sent to SASO 3 days before an on-campus activity: accepted, with the handbook\'s 5-day warning', async () => {
    const pro = await login('sscPro');
    const id = idFrom(await post(pro, '/manage/events', eventForm({ event_date: day(3) })));
    await post(pro, `/manage/events/${id}/submit`);
    const vp = await login('sscVp');
    await post(vp, `/manage/events/${id}/approve`);
    expect((await one('SELECT status, sent_to_saso_at FROM events WHERE id = ?', [id])).status).toBe('saso_review');
    expect((await vp.get(`/manage/events/${id}`)).text).toContain('the Student Handbook asks for at least 5 days');
    expect((await (await login('sasoAdmin')).get(`/saso/reviews/events/${id}`)).text).toContain('Late filing');
  });
  it('a typed request for the SASO document route of a missing file is 404', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/reviews/events/999999/documents/proposal')).status).toBe(404);
    expect((await request(app).get('/saso/reviews/events/1/documents/proposal')).status).toBe(303);   // to /login
  });
});
