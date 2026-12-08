// Co-hosted events (C59): the lead organization invites others; each invited organization accepts or
// declines; SASO gets the proposal only after every invitation is answered; co-hosts see the
// registrations but only the lead edits.
const { pool, request, login, post, one, app, resetDatabase, completeEventDocuments } = require('./helpers');

let ccs;
let ctde;
let eventId;

beforeAll(async () => {
  await resetDatabase();
  ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
  ctde = await one("SELECT id FROM organizations WHERE acronym = 'CTDE-SC'");
  // C119: only an organization accredited this school year can be chosen as a partner
  await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = ?", [ctde.id]);
  const author = await one("SELECT user_id FROM org_members WHERE org_id = ? AND position = 'president' LIMIT 1", [ccs.id]);
  const [r] = await pool.query(
    `INSERT INTO events (org_id, title, description, event_date, start_time, status, created_by)
     VALUES (?, 'Joint coding and teaching fair', 'Fake test event.', CURDATE() + INTERVAL 20 DAY, '09:00:00', 'pending', ?)`,
    [ccs.id, author.user_id]
  );
  eventId = r.insertId;
});
afterAll(() => pool.end());

const invite = (agent, data) => post(agent, `/manage/events/${eventId}/partners`, { partner_type: 'co-host', partner_org: '', partner_name: '', ...data });

describe('inviting partners (the lead organization)', () => {
  it('an organization cannot invite itself (422)', async () => {
    const res = await invite(await login('ccsPresident'), { partner_org: String(ccs.id) });
    expect(res.status).toBe(422);
    expect(res.text).toContain('cannot invite itself');
  });

  it('invites another organization, whose President is notified', async () => {
    const res = await invite(await login('ccsPresident'), { partner_org: String(ctde.id) });
    expect(res.status).toBe(303);
    expect(await one('SELECT status FROM event_partners WHERE event_id = ? AND org_id = ?', [eventId, ctde.id]))
      .toEqual({ status: 'invited' });
    const ctdePresident = await one("SELECT user_id FROM org_members WHERE org_id = ? AND position = 'president' LIMIT 1", [ctde.id]);
    expect(await one("SELECT id FROM notifications WHERE user_id = ? AND link = '/manage/partner-events'", [ctdePresident.user_id]))
      .toBeDefined();
  });

  it('the same organization twice is refused (422)', async () => {
    const res = await invite(await login('ccsPresident'), { partner_org: String(ctde.id) });
    expect(res.status).toBe(422);
    expect(res.text).toContain('already a partner');
  });

  it.each([
    ['an unknown type', { partner_org: '', partner_name: 'Rotaract Nabua', partner_type: 'owner' }, 'Choose co-host or partner'],
    ['an organization that does not exist', { partner_org: '99999' }, 'Choose an organization from the list'],
    ['both an organization and a name', { partner_org: 'CTDE', partner_name: 'Rotaract Nabua' }, 'not both'],
    ['nothing at all', {}, 'Choose an organization, or type the name']
  ])('refuses %s (422)', async (label, data, message) => {
    // 'CTDE' stands for CTDE-SC's id, which is only known once the test runs
    const sent = data.partner_org === 'CTDE' ? { ...data, partner_org: String(ctde.id) } : data;
    const res = await invite(await login('ccsPresident'), sent);
    expect(res.status).toBe(422);
    expect(res.text).toContain(message);
  });

  it('an outside group is added by name and counts as accepted', async () => {
    expect((await invite(await login('ccsPresident'), { partner_name: 'Rotaract Club of Nabua', partner_type: 'partner' })).status).toBe(303);
    expect(await one('SELECT status, org_id FROM event_partners WHERE event_id = ? AND partner_name = ?', [eventId, 'Rotaract Club of Nabua']))
      .toEqual({ status: 'accepted', org_id: null });
  });
});

describe('SASO waits for every answer', () => {
  it('sending to SASO is blocked while an invitation is unanswered', async () => {
    const res = await post(await login('ccsPresident'), `/manage/events/${eventId}/approve`);
    expect(res.status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('pending');
  });
});

describe('the invited organization', () => {
  it('a co-host cannot edit the lead\'s event (404, nothing changed)', async () => {
    const ctdeAgent = await login('ctdePresident');
    expect((await ctdeAgent.get(`/manage/events/${eventId}/edit`)).status).toBe(404);
    const res = await post(ctdeAgent, `/manage/events/${eventId}`, { title: 'Hijacked title' });
    expect(res.status).toBe(404);
    expect((await one('SELECT title FROM events WHERE id = ?', [eventId])).title).toBe('Joint coding and teaching fair');
  });

  it('cannot see the registrations before accepting (404)', async () => {
    expect((await (await login('ctdePresident')).get(`/manage/partner-events/events/${eventId}`)).status).toBe(404);
  });

  it('another organization cannot answer CTDE-SC\'s invitation (404)', async () => {
    const invitation = await one('SELECT id FROM event_partners WHERE event_id = ? AND org_id = ?', [eventId, ctde.id]);
    expect((await post(await login('sscPresident'), `/manage/partner-events/${invitation.id}/accept`)).status).toBe(404);
    expect((await one('SELECT status FROM event_partners WHERE id = ?', [invitation.id])).status).toBe('invited');
  });

  it('accepts; answering twice changes nothing; still no registrations until SASO verifies (C61)', async () => {
    const agent = await login('ctdePresident');
    const invitation = await one('SELECT id FROM event_partners WHERE event_id = ? AND org_id = ?', [eventId, ctde.id]);
    expect((await agent.get('/manage/partner-events')).text).toContain('Joint coding and teaching fair');
    expect((await post(agent, `/manage/partner-events/${invitation.id}/accept`)).status).toBe(303);
    expect((await post(agent, `/manage/partner-events/${invitation.id}/decline`)).status).toBe(303);
    expect(await one('SELECT status, saso_status FROM event_partners WHERE id = ?', [invitation.id]))
      .toEqual({ status: 'accepted', saso_status: 'pending' });
    expect((await agent.get(`/manage/partner-events/events/${eventId}`)).status).toBe(404);
    expect((await agent.get('/manage/partner-events')).text).toContain('SASO will verify');
  });

  it('now the lead can send it to SASO', async () => {
    // A second organization (the SSC) also accepted; SASO will reject it below
    const inviter = await one('SELECT created_by FROM events WHERE id = ?', [eventId]);
    await pool.query(
      "INSERT INTO event_partners (event_id, org_id, partner_type, status, invited_by) VALUES (?, 1, 'co-host', 'accepted', ?)",
      [eventId, inviter.created_by]
    );
    expect((await post(await login('ccsPresident'), `/manage/events/${eventId}/approve`)).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
  });
});

describe('SASO verifies every partner (C61)', () => {
  const partnerId = async (where) => (await one(`SELECT id FROM event_partners WHERE event_id = ? AND ${where}`, [eventId])).id;

  it('the SASO head cannot approve while a partner is still waiting for SASO', async () => {
    expect((await post(await login('sasoModerator'), `/saso/reviews/events/${eventId}/endorse`)).status).toBe(303);
    await completeEventDocuments(eventId);   // C86: SASO approves only with every document
    const res = await post(await login('sasoAdmin'), `/saso/reviews/events/${eventId}/approve`);
    expect(res.status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
  });

  it('organization officers cannot verify (403)', async () => {
    const ctdeRow = await partnerId(`org_id = ${ctde.id}`);
    for (const who of ['ccsPresident', 'ctdePresident']) {
      expect((await post(await login(who), `/saso/reviews/events/${eventId}/partners/${ctdeRow}/verify`)).status).toBe(403);
    }
    expect((await one('SELECT saso_status FROM event_partners WHERE id = ?', [ctdeRow])).saso_status).toBe('pending');
  });

  it("a partner id of another event is a 404; an unknown decision is a 404", async () => {
    const ctdeRow = await partnerId(`org_id = ${ctde.id}`);
    const other = await one("SELECT id FROM events WHERE id <> ? AND status = 'saso_review' LIMIT 1", [eventId]);
    const moderator = await login('sasoModerator');
    expect((await post(moderator, `/saso/reviews/events/${other.id}/partners/${ctdeRow}/verify`)).status).toBe(404);
    expect((await post(moderator, `/saso/reviews/events/${eventId}/partners/${ctdeRow}/approve-all`)).status).toBe(404);
  });

  it('rejecting needs remarks (422)', async () => {
    const sscRow = await partnerId('org_id = 1');
    const res = await post(await login('sasoModerator'), `/saso/reviews/events/${eventId}/partners/${sscRow}/reject`, { remarks: '' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Say why this partner is rejected');
  });

  it('verifies CTDE-SC and the outside group, rejects the SSC; each decision is in the review history', async () => {
    const moderator = await login('sasoModerator');
    expect((await post(moderator, `/saso/reviews/events/${eventId}/partners/${await partnerId(`org_id = ${ctde.id}`)}/verify`)).status).toBe(303);
    expect((await post(moderator, `/saso/reviews/events/${eventId}/partners/${await partnerId("partner_name = 'Rotaract Club of Nabua'")}/verify`)).status).toBe(303);
    expect((await post(moderator, `/saso/reviews/events/${eventId}/partners/${await partnerId('org_id = 1')}/reject`, { remarks: 'No SSC officer signed the letter.' })).status).toBe(303);
    const [rows] = await pool.query(
      "SELECT action FROM review_history WHERE item_type = 'event' AND item_id = ? AND stage = 'saso' AND action IN ('verified', 'rejected') ORDER BY id",
      [eventId]
    );
    expect(rows.map((r) => r.action)).toEqual(['verified', 'verified', 'rejected']);
  });

  it('now the SASO head approves it; the permit and public pages name only the verified partners', async () => {
    await completeEventDocuments(eventId);   // C86: SASO approves only with every document
    expect((await post(await login('sasoAdmin'), `/saso/reviews/events/${eventId}/approve`, { conditions: 'Clean the venue by 6 PM.' })).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('published');
    const page = await request(app).get(`/events/${eventId}`);
    expect(page.text).toContain('CCS-CSC x CTDE-SC x Rotaract Club of Nabua');
    expect(page.text).not.toContain('x SSC');
    expect((await request(app).get(`/events?org=${ctde.id}`)).text).toContain('Joint coding and teaching fair');
    expect((await request(app).get('/events?org=1')).text).not.toContain('Joint coding and teaching fair');
    const permit = (await (await login('ccsPresident')).get(`/events/${eventId}/permit`)).text;
    expect(permit).toContain('with CTDE-SC x Rotaract Club of Nabua (verified by SASO)');
    expect(permit).toContain('Clean the venue by 6 PM.');
    expect(permit).toContain('Valid only for the activity, date and venue stated above.');
    expect(permit).toContain('SASO Administrator');
  });

  it('the verified co-host sees the registrations; the rejected one does not (404)', async () => {
    expect((await (await login('ctdePresident')).get(`/manage/partner-events/events/${eventId}`)).status).toBe(200);
    expect((await (await login('sscPresident')).get(`/manage/partner-events/events/${eventId}`)).status).toBe(404);
    expect((await (await login('sscPresident')).get(`/events/${eventId}/permit`)).status).toBe(404);
  });
});