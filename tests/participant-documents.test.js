// C87 / C87b (CSPC Student Handbook ch. 6, 3f): off-campus, overnight, outreach and field-trip activities
// need each student's parent's permit AND medical certificate before they can register; a semestral one
// covers every such activity of the term. The organizing officers and SASO can open them.
const { pool, request, app, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');
const { termOf } = require('../models/participantDocumentModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const idFrom = (res) => Number(res.headers.location.split('/').pop());
const DATE = day(30);   // every activity on one date, so they are in the same term
const AISHA = 'aisha.mamalinta@my.cspc.edu.ph';
const LIZA = 'liza.ramos@my.cspc.edu.ph';

// PRO drafts, VP approves, SASO head approves (with every document): a published activity
async function publishedActivity(title, activityType) {
  const pro = await login('sscPro');
  const id = idFrom(await post(pro, '/manage/events', {
    title, description: 'Testing participants\' documents.', event_date: DATE, start_time: '08:00', end_time: '17:00',
    activity_type: activityType
  }));
  await post(pro, `/manage/events/${id}/submit`);
  await post(await login('sscVp'), `/manage/events/${id}/approve`);
  await completeEventDocuments(id);
  await post(await login('sasoAdmin'), `/saso/reviews/events/${id}/approve`);
  expect((await one('SELECT status FROM events WHERE id = ?', [id])).status).toBe('published');
  return id;
}
function upload(agent, eventId, kind, scope, body = PDF) {
  const req = agent.post(`/events/${eventId}/documents/${kind}`).field('_csrf', agent.csrf);
  if (scope) req.field('scope', scope);
  return req.attach('file', body, { filename: 'doc.pdf', contentType: 'application/pdf' });
}
const registration = (eventId, email) => one(
  'SELECT r.id FROM event_registrations r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND u.email = ?', [eventId, email]);
const docOf = (email, kind) => one(
  'SELECT d.id FROM participant_documents d JOIN users u ON u.id = d.user_id WHERE u.email = ? AND d.doc_kind = ?', [email, kind]);

describe('terms (C87)', () => {
  it('Aug-Dec is the first semester, Jan-May the second, Jun-Jul the midyear term', () => {
    expect(termOf('2026-08-01')).toEqual({ schoolYear: '2026-2027', semester: 'first' });
    expect(termOf('2027-01-15')).toEqual({ schoolYear: '2026-2027', semester: 'second' });
    expect(termOf('2027-06-10')).toEqual({ schoolYear: '2026-2027', semester: 'summer' });
  });
});

describe('parent\'s permit and medical certificate (C87, C87b)', () => {
  let fieldTrip;
  let outreach;
  let onCampus;
  beforeAll(async () => {
    fieldTrip = await publishedActivity('Documents test field trip', 'field_trip');
    outreach = await publishedActivity('Documents test outreach', 'outreach');
    onCampus = await publishedActivity('Documents test on-campus talk', 'on_campus');
  });

  it('without the documents, registering is refused and nothing is saved', async () => {
    const student = await login('student');
    const page = (await student.get(`/events/${fieldTrip}`)).text;
    expect(page).toContain('Before you register');
    expect(page).toContain('Medical certificate');
    const res = await post(student, `/events/${fieldTrip}/register`);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/events/${fieldTrip}#before-you-register`);
    expect(await registration(fieldTrip, AISHA)).toBeUndefined();
  });

  it('an on-campus activity needs neither; an unknown kind of document is 404', async () => {
    const student = await login('student');
    expect((await student.get(`/events/${onCampus}`)).text).not.toContain('id="before-you-register"');
    await post(student, `/events/${onCampus}/register`);
    expect(await registration(onCampus, AISHA)).toBeDefined();
    expect((await upload(student, onCampus, 'parent-permit', 'activity')).status).toBe(404);
    expect((await upload(student, fieldTrip, 'birth-certificate', 'activity')).status).toBe(404);
  });

  it('a fake file or a missing choice is 422; with only the permit it is still refused; with both it works', async () => {
    const student = await login('student');
    expect((await upload(student, fieldTrip, 'parent-permit', 'activity', Buffer.from('not a pdf'))).status).toBe(422);
    expect((await upload(student, fieldTrip, 'medical-certificate', null)).status).toBe(422);
    expect((await upload(student, fieldTrip, 'parent-permit', 'activity')).status).toBe(303);
    await post(student, `/events/${fieldTrip}/register`);
    expect(await registration(fieldTrip, AISHA)).toBeUndefined();
    expect((await upload(student, fieldTrip, 'medical-certificate', 'activity')).status).toBe(303);
    await post(student, `/events/${fieldTrip}/register`);
    expect(await registration(fieldTrip, AISHA)).toBeDefined();
    // Documents for ONE activity do not cover the other one
    await post(student, `/events/${outreach}/register`);
    expect(await registration(outreach, AISHA)).toBeUndefined();
  });

  it('semestral documents cover every activity of the term', async () => {
    const liza = await login('liza');
    expect((await upload(liza, fieldTrip, 'parent-permit', 'semester')).status).toBe(303);
    expect((await upload(liza, fieldTrip, 'medical-certificate', 'semester')).status).toBe(303);
    await post(liza, `/events/${fieldTrip}/register`);
    await post(liza, `/events/${outreach}/register`);
    expect(await registration(fieldTrip, LIZA)).toBeDefined();
    expect(await registration(outreach, LIZA)).toBeDefined();
  });

  it('the student opens their own; someone without one gets 404; a visitor goes to login', async () => {
    expect((await (await login('student')).get(`/events/${fieldTrip}/documents/medical-certificate`)).status).toBe(200);
    expect((await (await login('member')).get(`/events/${fieldTrip}/documents/parent-permit`)).status).toBe(404);
    expect((await request(app).get(`/events/${fieldTrip}/documents/parent-permit`)).status).toBe(303);
  });

  it('the organizing officers see both columns and open them; another organization gets 404', async () => {
    const permit = await docOf(AISHA, 'parent_permit');
    const medical = await docOf(AISHA, 'medical_certificate');
    const pro = await login('sscPro');
    const list = (await pro.get(`/manage/events/${fieldTrip}/registrants`)).text;
    expect(list).toContain('Medical certificate');
    expect(list).toContain(`/participant-documents/${permit.id}`);
    expect(list).toContain(`/participant-documents/${medical.id}`);
    expect((await pro.get(`/manage/events/${fieldTrip}/participant-documents/${medical.id}`)).status).toBe(200);
    // Aisha's documents are for the field trip, and she is not registered for the outreach -> 404
    expect((await pro.get(`/manage/events/${outreach}/participant-documents/${permit.id}`)).status).toBe(404);
    expect((await (await login('ccsPresident')).get(`/manage/events/${fieldTrip}/participant-documents/${permit.id}`)).status).toBe(404);
  });

  it('SASO sees who is complete and opens the documents; a student cannot (403)', async () => {
    const medical = await docOf(LIZA, 'medical_certificate');
    const staff = await login('sasoModerator');
    expect((await staff.get(`/saso/reviews/events/${outreach}`)).text).toContain('Participants\' documents (1 of 1 complete)');
    expect((await staff.get(`/saso/reviews/events/${outreach}/participant-documents/${medical.id}`)).status).toBe(200);
    expect((await (await login('student')).get(`/saso/reviews/events/${outreach}/participant-documents/${medical.id}`)).status).toBe(403);
  });
});
