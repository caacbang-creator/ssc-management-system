// Co-hosted events (C59): the lead organization invites others; each invited organization accepts or
// declines; SASO gets the proposal only after every invitation is answered; co-hosts see the
// registrations but only the lead edits.
const { pool, request, login, post, one, app, resetDatabase } = require('./helpers');

let ccs;
let ctde;
let eventId;

beforeAll(async () => {
  await resetDatabase();
  ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-SC'");
  ctde = await one("SELECT id FROM organizations WHERE acronym = 'CTDE-SC'");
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

  it('accepts; then sees the registrations; answering twice changes nothing', async () => {
    const agent = await login('ctdePresident');
    const invitation = await one('SELECT id FROM event_partners WHERE event_id = ? AND org_id = ?', [eventId, ctde.id]);
    expect((await agent.get('/manage/partner-events')).text).toContain('Joint coding and teaching fair');
    expect((await post(agent, `/manage/partner-events/${invitation.id}/accept`)).status).toBe(303);
    expect((await post(agent, `/manage/partner-events/${invitation.id}/decline`)).status).toBe(303);
    expect((await one('SELECT status FROM event_partners WHERE id = ?', [invitation.id])).status).toBe('accepted');
    const page = await agent.get(`/manage/partner-events/events/${eventId}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Led by CCS-SC');
  });

  it('now the lead can send it to SASO', async () => {
    expect((await post(await login('ccsPresident'), `/manage/events/${eventId}/approve`)).status).toBe(303);
    expect((await one('SELECT status FROM events WHERE id = ?', [eventId])).status).toBe('saso_review');
  });

  it('once published, the event shows "CCS-SC x CTDE-SC x Rotaract…" and appears on CTDE-SC\'s events page', async () => {
    await pool.query("UPDATE events SET status = 'published', published_at = NOW() WHERE id = ?", [eventId]);
    const page = await request(app).get(`/events/${eventId}`);
    expect(page.text).toContain('CCS-SC x CTDE-SC x Rotaract Club of Nabua');
    expect((await request(app).get(`/events?org=${ctde.id}`)).text).toContain('Joint coding and teaching fair');
  });
});
