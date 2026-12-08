// C90: DAGI, the free FAQ and tutorial assistant. Matching, asking (anyone), the floating panel, the hand-off
// to SASO staff (login), SASO replies (saved as a new FAQ), FAQ management, and access rules.
const { pool, request, app, login, visitor, post, one, resetDatabase } = require('./helpers');
const dagiModel = require('../models/dagiModel');
const { localPath } = require('../routes/dagi');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('matching (no database)', () => {
  const entries = [
    { id: 1, kind: 'faq', question: 'How do I join an organization?', keywords: 'join, member, sali, sumali, org, club' },
    { id: 2, kind: 'faq', question: 'What do I need for a field trip?', keywords: 'parent, permit, medical, certificate, field trip' },
    { id: 3, kind: 'faq', question: 'I forgot my password', keywords: 'password, reset, forgot' }
  ];
  it('finds the right entry by keywords, title words, and whole phrases (English and Filipino)', () => {
    expect(dagiModel.match('how do i join a club', entries).best.id).toBe(1);
    expect(dagiModel.match('paano sumali', entries).best.id).toBe(1);
    expect(dagiModel.match('Field trip requirements?', entries).best.id).toBe(2);
    expect(dagiModel.match('PARENT PERMITS', entries).best.id).toBe(2);   // case and plural do not matter
  });
  it('is not sure when nothing matches well enough', () => {
    expect(dagiModel.match('where is the canteen', entries).best).toBeNull();
    expect(dagiModel.match('', entries).best).toBeNull();
    expect(dagiModel.words('How do I ... the?')).toEqual([]);
  });
  it('a tie goes to the shorter, more focused question, even when it was added later', () => {
    const tied = [
      { id: 10, kind: 'faq', question: 'Why can our organization not send a proposal to SASO?', keywords: 'saso, proposal' },
      { id: 11, kind: 'faq', question: 'What is SASO?', keywords: 'saso, student affairs' }
    ];
    expect(dagiModel.match('what is saso', tied).best.id).toBe(11);
    expect(dagiModel.match('proposal to saso', tied).best.id).toBe(10);   // a real topic word still wins
  });
  it('the starter FAQ answers the everyday questions about DAGITAB, SASO and the calendar', () => {
    const { ENTRIES } = require('../database/dagi-faq');
    const entries = ENTRIES.map(([, kind, question, , keywords], i) => ({ id: i + 1, kind, question, keywords }));
    const answer = (q) => (dagiModel.match(q, entries).best || {}).question;
    expect(answer('what is dagitab')).toBe('What is DAGITAB?');
    expect(answer('ano ang dagitab')).toBe('What is DAGITAB?');
    expect(answer('what is saso')).toBe('What is SASO?');
    expect(answer('what is ssc')).toBe('What is the SSC?');
    expect(answer('where can i see the calendar')).toBe('Where can I see upcoming activities?');
    expect(answer('can i cancel my appointment')).toBe('Can I cancel my appointment?');
  });
  it('only redirects back to a page of this site', () => {
    expect(localPath('/events?org=2')).toBe('/events?org=2');
    expect(localPath('//evil.example')).toBe('/dagi');
    expect(localPath('https://evil.example')).toBe('/dagi');
    expect(localPath('/dagi/ask')).toBe('/dagi');
  });
});

describe('asking DAGI', () => {
  it('a visitor asks from any page: back on that page, the panel open with the staff-written answer', async () => {
    const v = await visitor();
    const res = await post(v, '/dagi/ask', { question: 'How do I join an organization?', back: '/orgs' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/orgs#dagi');
    const page = (await v.get('/orgs')).text;
    expect(page).toContain('<details class="dagi-fab" id="dagi" open>');
    expect(page).toContain('The organization&#39;s President (or Governor) approves your request');
    // The panel opens only once; the answer stays in the session conversation
    expect((await v.get('/orgs')).text).not.toContain('id="dagi" open');
  });

  it('a tutorial comes back as numbered steps; an unknown question offers SASO staff', async () => {
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'accreditation tutorial steps', back: '/dagi' });
    let page = (await v.get('/dagi')).text;
    expect(page).toContain('Every officer uploads the required documents');
    await post(v, '/dagi/ask', { question: 'where is the canteen', back: '/dagi' });
    page = (await v.get('/dagi')).text;
    expect(page).toContain('not sure about that one');
    expect(page).toContain('ask it in other words');
  });

  it('an empty or too long question is 422; the FAQ page and one entry are public', async () => {
    const v = await visitor();
    expect((await post(v, '/dagi/ask', { question: '' })).status).toBe(422);
    expect((await post(v, '/dagi/ask', { question: 'x'.repeat(301) })).status).toBe(422);
    const entry = await one("SELECT id FROM dagi_faqs WHERE kind = 'tutorial' LIMIT 1");
    expect((await request(app).get(`/dagi/entries/${entry.id}`)).status).toBe(200);
    expect((await request(app).get('/dagi/entries/999999')).status).toBe(404);
  });
});

describe('passing a question to SASO staff', () => {
  it('needs login; a student sends one; SASO staff are notified', async () => {
    const v = await visitor();
    const res = await post(v, '/dagi/handoff', { question: 'Can our club use the gym on Saturdays?' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
    const student = await login('student');
    expect((await post(student, '/dagi/handoff', { question: 'Hi' })).status).toBe(422);
    expect((await post(student, '/dagi/handoff', { question: 'Can our club use the gym on Saturdays?' })).status).toBe(303);
    expect(await one("SELECT id FROM dagi_questions WHERE question LIKE 'Can our club use the gym%' AND status = 'open'")).toBeDefined();
    const told = await one(
      "SELECT COUNT(*) AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role IN ('saso_moderator', 'saso_admin') AND n.message LIKE 'DAGI passed%'");
    expect(told.n).toBeGreaterThan(0);
    expect((await student.get('/dagi')).text).toContain('Waiting');
  });

  it('C116: from the floating panel the student stays on the page; DAGI confirms and SASO sees it', async () => {
    const visitorPanel = await visitor();
    await post(visitorPanel, '/dagi/ask', { question: 'is the canteen open on sundays', back: '/orgs' });
    expect((await visitorPanel.get('/orgs')).text).toContain('log in</a> to send it to SASO staff');

    const student = await login('student');
    await post(student, '/dagi/ask', { question: 'is the canteen open on sundays', back: '/orgs' });
    let page = (await student.get('/orgs')).text;
    expect(page).toContain('Send this question to SASO staff');
    const res = await post(student, '/dagi/handoff', { question: 'is the canteen open on sundays', back: '/orgs', from: 'panel' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/orgs#dagi');
    page = (await student.get('/orgs')).text;
    expect(page).toContain('<details class="dagi-fab" id="dagi" open>');
    expect(page).toContain('Sent to SASO staff.');
    expect(page).not.toContain('Send this question to SASO staff');   // no second copy
    // A too-short question comes back to the same page with the panel open, not the full DAGI page
    const short = await post(student, '/dagi/handoff', { question: 'Hi', back: '/orgs', from: 'panel' });
    expect(short.headers.location).toBe('/orgs#dagi');
    // SASO staff see it in their DAGI questions
    const staff = await login('sasoModerator');
    expect((await staff.get('/saso/dagi')).text).toContain('is the canteen open on sundays');
  });

  it('SASO replies once, saving the reply as a FAQ; the student is told; DAGI can now answer it', async () => {
    const q = await one("SELECT id FROM dagi_questions WHERE question LIKE 'Can our club use the gym%'");
    const staff = await login('sasoModerator');
    expect((await staff.get('/saso/dagi')).text).toContain('Can our club use the gym on Saturdays?');
    expect((await post(staff, `/saso/dagi/questions/${q.id}/reply`, { reply: '' })).status).toBe(422);
    const res = await post(staff, `/saso/dagi/questions/${q.id}/reply`, {
      reply: 'Yes, book the gym through Venues at least a week before.', save_faq: '1',
      faq_question: 'Can we use the gym on weekends?', faq_keywords: 'gym, weekend, saturday, venue'
    });
    expect(res.status).toBe(303);
    expect((await one('SELECT status FROM dagi_questions WHERE id = ?', [q.id])).status).toBe('answered');
    // A second reply changes nothing
    await post(staff, `/saso/dagi/questions/${q.id}/reply`, { reply: 'Changed my mind.' });
    expect((await one('SELECT reply FROM dagi_questions WHERE id = ?', [q.id])).reply).toContain('book the gym');
    const told = await one(
      "SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'aisha.mamalinta@my.cspc.edu.ph' AND n.message LIKE 'SASO replied%'");
    expect(told).toBeDefined();
    // The saved entry answers the next student
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'gym on saturday?', back: '/dagi' });
    expect((await v.get('/dagi')).text).toContain('book the gym through Venues');
  });
});

describe('managing the FAQ (SASO staff only)', () => {
  it('staff add, edit and delete entries; bad input is 422; an outside link is refused', async () => {
    const staff = await login('sasoAdmin');
    expect((await post(staff, '/saso/dagi/faqs', { kind: 'quiz', question: 'x', answer: '' })).status).toBe(422);
    expect((await post(staff, '/saso/dagi/faqs', { kind: 'faq', question: 'Where is SASO?', answer: 'Ground floor, Admin building.', link: 'https://evil.example' })).status).toBe(422);
    expect((await post(staff, '/saso/dagi/faqs', { kind: 'faq', question: 'Where is the SASO office?', answer: 'Ground floor of the Administration building.', keywords: 'office, where, location', link: '/about' })).status).toBe(303);
    const e = await one("SELECT id FROM dagi_faqs WHERE question = 'Where is the SASO office?'");
    expect((await post(staff, `/saso/dagi/faqs/${e.id}`, { kind: 'faq', question: 'Where is the SASO office?', answer: 'Second floor, Administration building.', keywords: 'office', link: '' })).status).toBe(303);
    expect((await one('SELECT answer FROM dagi_faqs WHERE id = ?', [e.id])).answer).toContain('Second floor');
    expect((await post(staff, `/saso/dagi/faqs/${e.id}/delete`)).status).toBe(303);
    expect(await one('SELECT id FROM dagi_faqs WHERE id = ?', [e.id])).toBeUndefined();
  });

  it('students, officers and visitors cannot reach the SASO DAGI pages', async () => {
    expect((await (await login('student')).get('/saso/dagi')).status).toBe(403);
    expect((await post(await login('sscPresident'), '/saso/dagi/faqs', { kind: 'faq', question: 'Hacked?', answer: 'Hacked.' })).status).toBe(403);
    expect((await request(app).get('/saso/dagi')).status).toBe(303);
  });
});

describe('C113: follow-up questions (no AI)', () => {
  const entries = [
    { id: 1, kind: 'faq', question: 'How do I join an organization?', keywords: 'join, member', parent_id: null },
    { id: 2, kind: 'faq', question: 'How long does it take before my membership is approved?', keywords: 'how long, wait, pending, approved', parent_id: 1 },
    { id: 3, kind: 'faq', question: 'How do I borrow an item?', keywords: 'borrow, item', parent_id: null },
    { id: 4, kind: 'faq', question: 'How long can I keep a borrowed item?', keywords: 'how long, keep, return', parent_id: 3 }
  ];
  it('a short follow-up is matched to the follow-ups of the last answer', () => {
    expect(dagiModel.match('how long does it take?', entries, 1).best.id).toBe(2);
    expect(dagiModel.match('how long does it take?', entries, 3).best.id).toBe(4);
    expect(dagiModel.followUpsOf(1, entries).map((e) => e.id)).toEqual([2]);
  });
  it('word endings, Filipino and short forms match the same word', () => {
    expect(dagiModel.words('approved approving approves')).toEqual(['approv', 'approv', 'approv']);
    expect(dagiModel.words('humiram ng projector')).toContain('borrow');
    expect(dagiModel.words('pfp')).toEqual(['photo']);
  });

  it('an answer offers its follow-ups as buttons; a button answers exactly that entry', async () => {
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'How do I join an organization?', back: '/dagi' });
    const page = (await v.get('/dagi')).text;
    expect(page).toContain('You might also ask:');
    const followUp = await one("SELECT id FROM dagi_faqs WHERE question = 'How long does it take before my membership is approved?'");
    expect(page).toContain(`name="entry" value="${followUp.id}"`);
    await post(v, '/dagi/ask', { entry: String(followUp.id), back: '/dagi' });
    expect((await v.get('/dagi')).text).toContain('There is no fixed waiting time');
  });

  it('remembers the last answer: "can I cancel it?" after borrowing gets the borrowing answer', async () => {
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'how do i borrow a projector', back: '/dagi' });
    await post(v, '/dagi/ask', { question: 'can I cancel it?', back: '/dagi' });
    const page = (await v.get('/dagi')).text;
    expect(page).toContain('while it is still pending');
  });

  it('SASO staff link a follow-up; a loop or an unknown entry is refused (422)', async () => {
    const staff = await login('sasoModerator');
    const parent = await one("SELECT id FROM dagi_faqs WHERE question = 'How do I join an organization?'");
    const child = await one("SELECT id FROM dagi_faqs WHERE question = 'Can I join more than one organization?'");
    expect((await staff.get('/saso/dagi/faqs/new')).text).toContain('Follow-up of');
    expect((await post(staff, '/saso/dagi/faqs', { kind: 'faq', question: 'Do officers pay dues too?', answer: 'Yes, like every member.', keywords: 'officer, dues', link: '', parent_id: '999999' })).status).toBe(422);
    expect((await post(staff, '/saso/dagi/faqs', { kind: 'faq', question: 'Do officers pay dues too?', answer: 'Yes, like every member.', keywords: 'officer, dues', link: '', parent_id: String(parent.id) })).status).toBe(303);
    expect((await one("SELECT parent_id FROM dagi_faqs WHERE question = 'Do officers pay dues too?'")).parent_id).toBe(parent.id);
    // The parent cannot become a follow-up of its own follow-up
    const p = await one('SELECT kind, question, answer, keywords FROM dagi_faqs WHERE id = ?', [parent.id]);
    expect((await post(staff, `/saso/dagi/faqs/${parent.id}`, { ...p, link: '', parent_id: String(child.id) })).status).toBe(422);
  });
});
