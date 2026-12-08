// C93, C93a, C93d, C93e: officer elections. Registering makes the student a member of the college council
// and the SSC. Students file their candidacy with SASO; the SASO head creates the election and hands it to the
// council, whose President or Secretary enters the approved candidates; the SASO head names a COMELEC of 3 and publishes; members see it when voting starts and vote once
// (secret ballot); the count is valid with 50% + 1 turnout; the COMELEC certifies; the SASO head proclaims;
// the winners are saved as NEXT school year's officers.
const fs = require('fs');
const path = require('path');
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const CURRENT = '2026-2027';
const TERM = '2027-2028';
const orgId = async (acronym) => (await one('SELECT id FROM organizations WHERE acronym = ?', [acronym])).id;
const ccsElection = async () => one(
  "SELECT e.id FROM elections e JOIN organizations o ON o.id = e.org_id WHERE o.acronym = 'CCS-CSC' AND e.term_year = ?", [TERM]);
const candidate = async (electionId, email) => one(
  `SELECT c.id, c.votes, c.position, c.is_winner FROM election_candidates c JOIN users u ON u.id = c.user_id
   WHERE c.election_id = ? AND u.email = ?`, [electionId, email]);
const studentNo = async (email) => (await one('SELECT student_no FROM users WHERE email = ?', [email])).student_no;
const status = async (id) => one('SELECT status, voting_ends, certified_at FROM elections WHERE id = ?', [id]);
const isoDaysFromToday = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Ends the demo election's voting (as if the last day had passed)
const endVoting = (id) => pool.query('UPDATE elections SET voting_starts = ?, voting_ends = ? WHERE id = ?', [isoDaysFromToday(-5), isoDaysFromToday(-1), id]);

describe('C93e, C105: registering places the student in the college council; confirming adds the SSC', () => {
  const student = {
    studentNo: '2026-93001', firstName: 'Lorna', lastName: 'Baylon', email: 'lorna.baylon@my.cspc.edu.ph',
    password: 'mango river lamp 7', confirmPassword: 'mango river lamp 7', consent: 'yes',
    college: 'CEA', program: 'BSCE', yearLevel: '1', section: '1B'
  };
  const memberships = async (email) => (await pool.query(
    `SELECT o.acronym, m.status, m.position, m.requested_position, m.school_year FROM org_members m
     JOIN organizations o ON o.id = m.org_id JOIN users u ON u.id = m.user_id WHERE u.email = ? ORDER BY o.id`, [email]))[0];

  it('the form shows which council each department goes to; no organization drop-down', async () => {
    const text = (await request(app).get('/register')).text;
    expect(text).toContain('Your college council');
    expect(text).toContain('CEA-SC');
    expect(text).not.toContain('name="orgId"');
  });

  it('a CEA student is a PENDING member of CEA-SC only (C105), until its Governor confirms', async () => {
    expect((await post(await visitor(), '/register', student)).status).toBe(303);
    expect(await memberships(student.email)).toEqual([
      { acronym: 'CEA-SC', status: 'pending', position: 'member', requested_position: null, school_year: CURRENT }
    ]);
  });

  it('an officer position sent with the form is ignored: positions come only by invitation (C105)', async () => {
    const asker = { ...student, studentNo: '2026-93002', firstName: 'Noel', email: 'noel.baylon@my.cspc.edu.ph', joinAs: 'secretary' };
    expect((await post(await visitor(), '/register', asker)).status).toBe(303);
    const rows = await memberships(asker.email);
    expect(rows).toEqual([{ acronym: 'CEA-SC', status: 'pending', position: 'member', requested_position: null, school_year: CURRENT }]);
  });

  it('a council President confirming a member (e.g. Buhi) also makes the student an SSC member', async () => {
    const buhi = await orgId('BUHI-SC');
    const ssc = await orgId('SSC');
    const { id: userId } = await one("SELECT id FROM users WHERE email = 'lorna.baylon@my.cspc.edu.ph'");
    const [ins] = await pool.query("INSERT INTO org_members (org_id, user_id, school_year, status) VALUES (?, ?, ?, 'pending')", [buhi, userId, CURRENT]);
    await pool.query('DELETE FROM org_members WHERE org_id = ? AND user_id = ?', [ssc, userId]);   // as if never an SSC member
    const orgMemberModel = require('../models/orgMemberModel');
    expect(await orgMemberModel.decide(buhi, ins.insertId, 'active', userId)).toBe(1);
    expect((await memberships('lorna.baylon@my.cspc.edu.ph')).find((r) => r.acronym === 'SSC')).toMatchObject({ status: 'active', position: 'member' });
  });
});

describe('C93d: the SASO head creates the election and hands it to the council; the council enters candidates', () => {
  it('only the President or Secretary: a treasurer 403, a visitor to login', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/elections')).status).toBe(403);
    expect((await request(app).get('/manage/elections')).headers.location).toBe('/login');
  });

  it('the Secretary can open the page; the council cannot create, change dates, delete, publish or unpublish (404)', async () => {
    const ccs = await orgId('CCS-CSC');
    await pool.query("UPDATE org_members m JOIN users u ON u.id = m.user_id SET m.position = 'secretary' WHERE m.org_id = ? AND m.school_year = ? AND u.email = 'paolo.reyes@my.cspc.edu.ph'", [ccs, CURRENT]);
    try {
      const secretary = await login('member');
      expect((await secretary.get('/manage/elections')).status).toBe(200);
      const { id } = await ccsElection();
      const president = await login('ccsPresident');
      expect((await post(president, '/manage/elections', { votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(2) })).status).toBe(404);
      for (const action of ['dates', 'delete', 'open', 'draft']) {
        expect((await post(president, `/manage/elections/${id}/${action}`)).status).toBe(404);
      }
      expect((await status(id)).status).toBe('open');
    } finally {
      await pool.query("UPDATE org_members m JOIN users u ON u.id = m.user_id SET m.position = 'member' WHERE m.org_id = ? AND m.school_year = ? AND u.email = 'paolo.reyes@my.cspc.edu.ph'", [ccs, CURRENT]);
    }
  });

  it('the CCS President sees the published election and its COMELEC, but no counts while voting runs', async () => {
    const text = (await (await login('ccsPresident')).get('/manage/elections')).text;
    expect(text).toContain('Voting now');
    expect(text).toContain('Rafael Odicta');
    expect(text).toContain('Jasmine Obias');
    expect(text).toContain('At least 4 members vote (50% + 1)');   // 6 active members
    expect(text).not.toContain('Unofficial results');
  });

  it('SASO head: suggested dates three weeks before May 31; bad dates or organization refused (422); staff cannot create (403)', async () => {
    const head = await login('sasoAdmin');
    const ctde = String(await orgId('CTDE-SC'));
    const page = (await head.get('/saso/elections')).text;
    expect(page).toContain('value="2027-05-10"');
    expect(page).toContain('value="2027-05-12"');
    expect((await post(head, '/saso/elections', { orgId: ctde, votingStarts: isoDaysFromToday(-1), votingEnds: isoDaysFromToday(2) })).status).toBe(422);
    expect((await post(head, '/saso/elections', { orgId: ctde, votingStarts: isoDaysFromToday(3), votingEnds: isoDaysFromToday(1) })).status).toBe(422);
    expect((await post(head, '/saso/elections', { orgId: ctde, votingStarts: '2027-05-30', votingEnds: '2027-06-02' })).status).toBe(422);
    expect((await post(head, '/saso/elections', { orgId: ctde, votingStarts: '2027-02-30', votingEnds: '2027-03-01' })).status).toBe(422);
    expect((await post(head, '/saso/elections', { orgId: '99999', votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(2) })).status).toBe(422);
    // CCS-CSC already has one for this term
    expect((await post(head, '/saso/elections', { orgId: String(await orgId('CCS-CSC')), votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(2) })).status).toBe(422);
    const staff = await login('sasoModerator');
    expect((await post(staff, '/saso/elections', { orgId: ctde, votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(2) })).status).toBe(403);
    expect(await one('SELECT id FROM elections WHERE org_id = ?', [ctde])).toBeUndefined();
  });

  it('CTDE-SC: hidden from the council until handed over; candidates; COMELEC of 3; the SASO head publishes', async () => {
    const ctde = await orgId('CTDE-SC');
    // Three more fake CTDE-SC members for this test
    const members = ['matulabot@my.cspc.edu.ph', 'jemartinez@my.cspc.edu.ph', 'krgospe@my.cspc.edu.ph'];
    for (const email of members) {
      await pool.query(
        "INSERT INTO org_members (org_id, user_id, school_year, position, status) SELECT ?, id, ?, 'member', 'active' FROM users WHERE email = ?",
        [ctde, CURRENT, email]);
    }
    const head = await login('sasoAdmin');
    const staff = await login('sasoModerator');
    const joshua = await login('ctdePresident');
    expect((await post(head, '/saso/elections', { orgId: String(ctde), votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(3) })).status).toBe(303);
    const election = await one('SELECT id, status, school_year, term_year, handed_over_at FROM elections WHERE org_id = ?', [ctde]);
    expect(election).toMatchObject({ status: 'draft', school_year: CURRENT, term_year: TERM, handed_over_at: null });
    const joshuaNo = await studentNo('joshua.tan@my.cspc.edu.ph');

    // Not handed over: the council sees nothing and cannot enter candidates (404); staff and members neither
    const before = (await joshua.get('/manage/elections')).text;
    expect(before).toContain('No election yet');
    expect(before).not.toContain('Add an approved candidate');
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'president', studentNo: joshuaNo })).status).toBe(404);
    expect((await staff.get(`/saso/elections/${election.id}`)).status).toBe(404);
    expect((await staff.get('/saso/elections')).text).not.toContain('CTDE-SC');
    expect((await joshua.get(`/elections/${election.id}`)).status).toBe(404);
    expect((await head.get('/saso/elections')).text).toContain('Hand to council');
    await post(head, `/saso/elections/${election.id}/open`);   // cannot publish before the hand-over
    expect((await status(election.id)).status).toBe('draft');

    // Hand over: staff cannot (403); the head can, once; the President and Secretary are notified
    expect((await post(staff, `/saso/elections/${election.id}/handover`)).status).toBe(403);
    expect((await post(head, `/saso/elections/${election.id}/handover`)).status).toBe(303);
    expect((await one('SELECT handed_over_at FROM elections WHERE id = ?', [election.id])).handed_over_at).not.toBeNull();
    expect(await one("SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'joshua.tan@my.cspc.edu.ph' AND n.link = '/manage/elections'")).toBeDefined();

    // Candidates: members only, a real position, one position each
    expect((await joshua.get('/manage/elections')).text).toContain('Add an approved candidate');
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'president', studentNo: '2025-10009' })).status).toBe(422);   // not a member
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'chairperson', studentNo: joshuaNo })).status).toBe(422);
    // (C111: a student council may have a Property Custodian, so that position is no longer refused here)
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'president', studentNo: joshuaNo, platform: 'Fake platform.' })).status).toBe(303);
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'secretary', studentNo: joshuaNo })).status).toBe(422);
    // Handed over but not published: still hidden from SASO staff and members (Joshua is a member too)
    expect((await staff.get(`/saso/elections/${election.id}`)).status).toBe(404);
    expect((await joshua.get(`/elections/${election.id}`)).status).toBe(404);

    // COMELEC: publishing without it is refused; staff cannot name or publish (403)
    expect((await head.get('/saso/elections')).text).toContain('Name COMELEC');
    await post(head, `/saso/elections/${election.id}/open`);
    expect((await status(election.id)).status).toBe('draft');
    const lourdesNo = await studentNo(members[0]);
    expect((await post(staff, `/saso/elections/${election.id}/comelec`, { studentNo: lourdesNo })).status).toBe(403);
    expect((await post(staff, `/saso/elections/${election.id}/open`)).status).toBe(403);
    expect((await post(head, `/saso/elections/${election.id}/comelec`, { studentNo: joshuaNo })).status).toBe(422);        // a candidate
    expect((await post(head, `/saso/elections/${election.id}/comelec`, { studentNo: '2025-10009' })).status).toBe(422);   // not a member
    for (const email of members) {
      expect((await post(head, `/saso/elections/${election.id}/comelec`, { studentNo: await studentNo(email) })).status).toBe(303);
    }
    expect((await post(head, `/saso/elections/${election.id}/comelec`, { studentNo: joshuaNo })).status).toBe(422);   // already 3
    // A COMELEC member cannot become a candidate
    expect((await post(joshua, `/manage/elections/${election.id}/candidates`, { position: 'secretary', studentNo: lourdesNo })).status).toBe(422);

    // The head may still move the dates of a draft; staff cannot (403)
    expect((await post(staff, `/saso/elections/${election.id}/dates`, { votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(4) })).status).toBe(403);
    expect((await post(head, `/saso/elections/${election.id}/dates`, { votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(4) })).status).toBe(303);

    expect((await head.get('/saso/elections')).text).toContain('>Publish<');
    expect((await post(head, `/saso/elections/${election.id}/open`)).status).toBe(303);
    expect((await status(election.id)).status).toBe('open');
    expect((await staff.get(`/saso/elections/${election.id}`)).status).toBe(200);   // published: staff see it now
    // Published, but voting starts tomorrow: members do not see it yet (404, not on the list)
    expect((await joshua.get(`/elections/${election.id}`)).status).toBe(404);
    expect((await joshua.get('/elections')).text).not.toContain(`href="/elections/${election.id}"`);
    // C118: the SASO head can start voting today instead; staff cannot (403)
    expect((await head.get(`/saso/elections/${election.id}`)).text).toContain('Start voting now');
    expect((await post(staff, `/saso/elections/${election.id}/start-now`)).status).toBe(403);
    expect((await post(head, `/saso/elections/${election.id}/start-now`)).status).toBe(303);
    const started = await one('SELECT voting_starts = CURDATE() AS today FROM elections WHERE id = ?', [election.id]);
    expect(Number(started.today)).toBe(1);
    expect((await joshua.get(`/elections/${election.id}`)).status).toBe(200);   // members can vote now
    expect(await one("SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'joshua.tan@my.cspc.edu.ph' AND n.message LIKE '%voting is open now%'")).toBeDefined();
    expect((await head.get(`/saso/elections/${election.id}`)).text).not.toContain('Start voting now');   // already started
    await post(head, `/saso/elections/${election.id}/start-now`);   // a second time changes nothing
    expect(Number((await one('SELECT voting_starts = CURDATE() AS today FROM elections WHERE id = ?', [election.id])).today)).toBe(1);
    // Locked after publishing
    expect((await post(head, `/saso/elections/${election.id}/dates`, { votingStarts: isoDaysFromToday(2), votingEnds: isoDaysFromToday(4) })).status).toBe(422);
    expect((await post(head, `/saso/elections/${election.id}/delete`)).status).toBe(303);
    expect(await one('SELECT id FROM elections WHERE id = ?', [election.id])).toBeDefined();   // not deleted
    // Nobody voted yet: the SASO head unpublishes, then deletes the draft
    expect((await post(head, `/saso/elections/${election.id}/draft`)).status).toBe(303);
    expect((await post(head, `/saso/elections/${election.id}/delete`)).status).toBe(303);
    expect(await one('SELECT id FROM elections WHERE id = ?', [election.id])).toBeUndefined();
  });

  it("another organization's election is 404 (the id in the URL is never trusted)", async () => {
    const joshua = await login('ctdePresident');
    const { id } = await ccsElection();
    expect((await post(joshua, `/manage/elections/${id}/candidates`, { position: 'president', studentNo: '2025-10009' })).status).toBe(404);
  });
});

describe('C93c: candidate photos (same upload rules as C13)', () => {
  const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
  const FAKE = Buffer.from('plain text pretending to be a picture');
  const onDisk = (photoPath) => fs.existsSync(path.join(__dirname, '..', 'public', photoPath));
  const photoOf = async (electionId) => (await one('SELECT id, photo_path FROM election_candidates WHERE election_id = ?', [electionId]));
  // A multipart form: the CSRF field first, then the file (multer reads it, upload.js checks the token)
  const addWithPhoto = (agent, electionId, fields, file, type = 'image/png') => {
    let req = agent.post(`/manage/elections/${electionId}/candidates`).field('_csrf', agent.csrf);
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    return req.attach('photo', file, { filename: 'face.png', contentType: type });
  };

  it('a fake image is refused (422) and not kept; a real photo is saved with a server-chosen name', async () => {
    const head = await login('sasoAdmin');
    const ctde = await orgId('CTDE-SC');
    await post(head, '/saso/elections', { orgId: String(ctde), votingStarts: isoDaysFromToday(1), votingEnds: isoDaysFromToday(3) });
    const { id } = await one('SELECT id FROM elections WHERE org_id = ?', [ctde]);
    await post(head, `/saso/elections/${id}/handover`);
    const joshua = await login('ctdePresident');
    const fields = { position: 'president', studentNo: await studentNo('joshua.tan@my.cspc.edu.ph') };
    const before = fs.readdirSync(path.join(__dirname, '..', 'public', 'uploads', 'candidates')).length;
    expect((await addWithPhoto(joshua, id, fields, FAKE)).status).toBe(422);
    expect((await addWithPhoto(joshua, id, fields, PNG, 'application/pdf')).status).toBe(422);
    expect(await photoOf(id)).toBeUndefined();
    expect(fs.readdirSync(path.join(__dirname, '..', 'public', 'uploads', 'candidates')).length).toBe(before);

    expect((await addWithPhoto(joshua, id, fields, PNG)).status).toBe(303);
    const first = await photoOf(id);
    expect(first.photo_path).toMatch(/^\/uploads\/candidates\/\d+-[0-9a-f]{12}\.png$/);
    expect(onDisk(first.photo_path)).toBe(true);
    expect((await joshua.get('/manage/elections')).text).toContain(`src="${first.photo_path}"`);
  });

  it('change the photo (the old file is deleted); removing the candidate deletes the photo', async () => {
    const joshua = await login('ctdePresident');
    const { id } = await one('SELECT id FROM elections WHERE org_id = ?', [await orgId('CTDE-SC')]);
    const first = await photoOf(id);
    const res = await joshua.post(`/manage/elections/${id}/candidates/${first.id}/photo`)
      .field('_csrf', joshua.csrf).attach('photo', PNG, { filename: 'new.png', contentType: 'image/png' });
    expect(res.status).toBe(303);
    const second = await photoOf(id);
    expect(second.photo_path).not.toBe(first.photo_path);
    await new Promise((r) => setTimeout(r, 100));   // fs.rm runs in the background
    expect(onDisk(first.photo_path)).toBe(false);
    // A forged form (no CSRF token) is refused and its file deleted
    expect((await joshua.post(`/manage/elections/${id}/candidates/${first.id}/photo`)
      .attach('photo', PNG, { filename: 'x.png', contentType: 'image/png' })).status).toBe(403);

    await post(joshua, `/manage/elections/${id}/candidates/${second.id}/remove`);
    await new Promise((r) => setTimeout(r, 100));
    expect(onDisk(second.photo_path)).toBe(false);
    await post(await login('sasoAdmin'), `/saso/elections/${id}/delete`);
    expect(await one('SELECT id FROM elections WHERE id = ?', [id])).toBeUndefined();
  });

  it("a published election's candidate, or another organization's, cannot get a new photo (404)", async () => {
    const { id } = await ccsElection();
    const rafael = await candidate(id, 'rafael.odicta@my.cspc.edu.ph');
    for (const name of ['ccsPresident', 'ctdePresident']) {
      const agent = await login(name);
      expect((await agent.post(`/manage/elections/${id}/candidates/${rafael.id}/photo`)
        .field('_csrf', agent.csrf).attach('photo', PNG, { filename: 'x.png', contentType: 'image/png' })).status).toBe(404);
    }
  });
});

describe('members vote once, by secret ballot', () => {
  it('the dashboard says "Vote now" to an active member', async () => {
    const text = (await (await login('member')).get('/dashboard')).text;
    expect(text).toContain('CCS-CSC election');
    expect(text).toContain('Vote now');
  });

  it('a pending member (Aisha), another college (Liza) or SASO cannot open or vote: 404', async () => {
    const { id } = await ccsElection();
    for (const name of ['student', 'liza', 'sasoModerator']) {
      const agent = await login(name);
      expect((await agent.get(`/elections/${id}`)).status).toBe(404);
      expect((await post(agent, `/elections/${id}/vote`, { vote_president: '1', confirm: 'yes' })).status).toBe(404);
    }
  });

  it('a missing choice, a candidate of another position, or no tick: 422 and nothing counted', async () => {
    const paolo = await login('member');
    const { id } = await ccsElection();
    const rafael = await candidate(id, 'rafael.odicta@my.cspc.edu.ph');
    const mika = await candidate(id, 'mika.delapena@my.cspc.edu.ph');
    expect((await post(paolo, `/elections/${id}/vote`, { vote_president: String(rafael.id), confirm: 'yes' })).status).toBe(422);
    expect((await post(paolo, `/elections/${id}/vote`, { vote_president: String(mika.id), vote_vp_internal: 'abstain', confirm: 'yes' })).status).toBe(422);
    expect((await post(paolo, `/elections/${id}/vote`, { vote_president: String(rafael.id), vote_vp_internal: 'abstain' })).status).toBe(422);
    expect(await one('SELECT user_id FROM election_voters WHERE election_id = ?', [id])).toBeUndefined();
  });

  it('a valid ballot counts once; a second ballot (another tab) is refused', async () => {
    const paolo = await login('member');
    const { id } = await ccsElection();
    const rafael = await candidate(id, 'rafael.odicta@my.cspc.edu.ph');
    const ballot = { vote_president: String(rafael.id), vote_vp_internal: 'abstain', confirm: 'yes' };
    expect((await post(paolo, `/elections/${id}/vote`, ballot)).headers.location).toBe(`/elections/${id}`);
    expect((await post(paolo, `/elections/${id}/vote`, ballot)).status).toBe(303);
    expect((await candidate(id, 'rafael.odicta@my.cspc.edu.ph')).votes).toBe(1);
    expect(Number((await one('SELECT COUNT(*) AS n FROM election_voters WHERE election_id = ?', [id])).n)).toBe(1);
    const page = (await paolo.get(`/elections/${id}`)).text;
    expect(page).toContain('You voted');
    expect(page).not.toContain('Cast my vote');
  });

  it('secret ballot: the voters table and the audit log never say for whom', async () => {
    const [cols] = await pool.query(
      "SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'election_voters'");
    expect(cols.map((r) => r.c).sort()).toEqual(['election_id', 'user_id', 'voted_at']);
    const audit = await one("SELECT details FROM audit_log WHERE action = 'election.vote' ORDER BY id DESC LIMIT 1");
    expect(audit.details).toBeNull();
  });

  it('after the first vote even the SASO head can no longer unpublish', async () => {
    const { id } = await ccsElection();
    await post(await login('sasoAdmin'), `/saso/elections/${id}/draft`);
    expect((await status(id)).status).toBe('open');
  });

  it('the COMELEC sees the turnout but no count while voting; others cannot certify (403)', async () => {
    const { id } = await ccsElection();
    const jasmine = await login('comelec');
    const page = (await jasmine.get(`/elections/${id}`)).text;
    expect(page).toContain('You are on the COMELEC');
    expect(page).toContain('1 of 6 members');
    expect(page).not.toContain('Count (COMELEC only)');
    await post(jasmine, `/elections/${id}/certify`, { confirm: 'yes' });
    expect((await status(id)).certified_at).toBeNull();
    expect((await post(await login('member'), `/elections/${id}/certify`, { confirm: 'yes' })).status).toBe(403);
  });
});

describe('50% + 1 turnout, COMELEC certification, SASO proclamation', () => {
  it('SASO staff see the election but cannot proclaim or extend (403)', async () => {
    const staff = await login('sasoModerator');
    const { id } = await ccsElection();
    expect((await staff.get('/saso/elections')).text).toContain('CCS-CSC');
    expect((await post(staff, `/saso/elections/${id}/proclaim`, {})).status).toBe(403);
    expect((await post(staff, `/saso/elections/${id}/extend`, { votingEnds: isoDaysFromToday(2) })).status).toBe(403);
  });

  it('while voting runs the head cannot proclaim', async () => {
    const { id } = await ccsElection();
    await post(await login('sasoAdmin'), `/saso/elections/${id}/proclaim`, { win_president: 'vacant', win_vp_internal: 'vacant' });
    expect((await status(id)).status).toBe('open');
  });

  it('1 of 6 voted (4 needed): not valid, no certify, no proclaim; the head extends the voting', async () => {
    const { id } = await ccsElection();
    await endVoting(id);
    const head = await login('sasoAdmin');
    expect((await head.get(`/saso/elections/${id}`)).text).toContain('Not enough votes');
    await post(await login('comelec'), `/elections/${id}/certify`, { confirm: 'yes' });
    expect((await status(id)).certified_at).toBeNull();
    await post(head, `/saso/elections/${id}/proclaim`, { win_president: 'vacant', win_vp_internal: 'vacant' });
    expect((await status(id)).status).toBe('open');

    expect((await post(head, `/saso/elections/${id}/extend`, { votingEnds: isoDaysFromToday(-1) })).status).toBe(422);
    expect((await post(head, `/saso/elections/${id}/extend`, { votingEnds: '2027-06-15' })).status).toBe(422);
    expect((await post(head, `/saso/elections/${id}/extend`, { votingEnds: isoDaysFromToday(2) })).status).toBe(303);
    expect((await status(id)).voting_ends).toBe(isoDaysFromToday(2));
  });

  it('three more members vote; after voting the COMELEC certifies (with the tick), then the head proclaims', async () => {
    const { id } = await ccsElection();
    const rafael = await candidate(id, 'rafael.odicta@my.cspc.edu.ph');
    const paolo = await candidate(id, 'paolo.reyes@my.cspc.edu.ph');
    const mika = await candidate(id, 'mika.delapena@my.cspc.edu.ph');
    await post(await login('ccsPresident'), `/elections/${id}/vote`, { vote_president: String(paolo.id), vote_vp_internal: String(mika.id), confirm: 'yes' });
    await post(await login('ccsTreasurer'), `/elections/${id}/vote`, { vote_president: String(rafael.id), vote_vp_internal: 'abstain', confirm: 'yes' });
    await post(await login('comelec'), `/elections/${id}/vote`, { vote_president: String(rafael.id), vote_vp_internal: 'abstain', confirm: 'yes' });
    expect(Number((await one('SELECT COUNT(*) AS n FROM election_voters WHERE election_id = ?', [id])).n)).toBe(4);
    await endVoting(id);

    const head = await login('sasoAdmin');
    // Not certified yet: no proclamation
    await post(head, `/saso/elections/${id}/proclaim`, { win_president: String(rafael.id), win_vp_internal: String(mika.id) });
    expect((await status(id)).status).toBe('open');

    const jasmine = await login('comelec');
    const page = (await jasmine.get(`/elections/${id}`)).text;
    expect(page).toContain('Count (COMELEC only)');
    expect(page).toContain('Valid: at least 4 (50% + 1) voted.');
    await post(jasmine, `/elections/${id}/certify`, {});   // no tick
    expect((await status(id)).certified_at).toBeNull();
    expect((await post(jasmine, `/elections/${id}/certify`, { confirm: 'yes' })).status).toBe(303);
    expect((await status(id)).certified_at).not.toBeNull();
    // After certification the COMELEC cannot be changed
    const jasmineId = (await one("SELECT id FROM users WHERE email = 'jasmine.obias@my.cspc.edu.ph'")).id;
    expect((await post(head, `/saso/elections/${id}/comelec/${jasmineId}/remove`)).status).toBe(404);

    // Paolo got fewer votes than Rafael: not allowed; a position without a choice: not allowed
    expect((await post(head, `/saso/elections/${id}/proclaim`, { win_president: String(paolo.id), win_vp_internal: 'vacant' })).status).toBe(422);
    expect((await post(head, `/saso/elections/${id}/proclaim`, { win_president: String(rafael.id) })).status).toBe(422);
    expect((await status(id)).status).toBe('open');

    const res = await post(head, `/saso/elections/${id}/proclaim`, { win_president: String(rafael.id), win_vp_internal: String(mika.id) });
    expect(res.headers.location).toBe(`/saso/elections/${id}`);
    expect((await status(id)).status).toBe('proclaimed');

    // Saved for NEXT year; this year's roster is unchanged
    const ccs = await orgId('CCS-CSC');
    const next = (await pool.query(
      `SELECT u.email, m.position FROM org_members m JOIN users u ON u.id = m.user_id
       WHERE m.org_id = ? AND m.school_year = ? ORDER BY m.position`, [ccs, TERM]))[0];
    expect(next).toEqual([
      { email: 'rafael.odicta@my.cspc.edu.ph', position: 'president' },
      { email: 'mika.delapena@my.cspc.edu.ph', position: 'vp_internal' }
    ]);
    const now = await one(
      "SELECT m.position FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND m.school_year = ? AND u.email = 'rafael.odicta@my.cspc.edu.ph'",
      [ccs, CURRENT]);
    expect(now.position).toBe('treasurer');
    expect((await (await login('ccsTreasurer')).get('/manage/elections')).status).toBe(403);   // not Governor yet
    expect(await one("SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'rafael.odicta@my.cspc.edu.ph' AND n.message LIKE 'Congratulations!%'")).toBeDefined();
    await post(head, `/saso/elections/${id}/proclaim`, { win_president: String(rafael.id), win_vp_internal: 'vacant' });
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'saso.election.proclaim'")).n)).toBe(1);
  });

  it('members now see the official results', async () => {
    const { id } = await ccsElection();
    const text = (await (await login('member')).get(`/elections/${id}`)).text;
    expect(text).toContain('Winner');
    expect(text).toContain('3 votes (75%)');
  });
});
