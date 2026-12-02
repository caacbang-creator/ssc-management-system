// Activity permit (C60): an activity approved by SASO gets a permit number AP-YYYY-NNNN and a printable
// page and PDF, visible only to the lead organization's officers, accepted co-hosts and SASO.
const { pool, request, app, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');

const OFFICER_OF = { SSC: 'sscPresident', 'CCS-CSC': 'ccsPresident', 'CTDE-SC': 'ctdePresident' };
const year = new Date().getFullYear();
let event;   // the activity SASO approves in these tests
let lead;    // its organization's acronym

beforeAll(async () => {
  await resetDatabase();
  event = await one("SELECT id, org_id FROM events WHERE status = 'saso_review' LIMIT 1");
  lead = (await one('SELECT acronym FROM organizations WHERE id = ?', [event.org_id])).acronym;
});
afterAll(() => pool.end());

describe('activity permit', () => {
  it('a waiting (unapproved) activity has no permit: 404 even for its own officers and SASO', async () => {
    expect((await (await login(OFFICER_OF[lead])).get(`/events/${event.id}/permit`)).status).toBe(404);
    expect((await (await login('sasoAdmin')).get(`/events/${event.id}/permit`)).status).toBe(404);
  });

  it('SASO approval gives the next permit number of the year', async () => {
    expect((await post(await login('sasoModerator'), `/saso/reviews/events/${event.id}/endorse`)).status).toBe(303);
    await completeEventDocuments(event.id);   // C86: SASO approves only with every document
    expect((await post(await login('sasoAdmin'), `/saso/reviews/events/${event.id}/approve`)).status).toBe(303);
    const row = await one('SELECT status, permit_no FROM events WHERE id = ?', [event.id]);
    expect(row.status).toBe('published');
    expect(row.permit_no).toBe(`AP-${year}-0001`);
  });

  it('the lead organization\'s officers open the printable page and the PDF', async () => {
    const agent = await login(OFFICER_OF[lead]);
    const page = await agent.get(`/events/${event.id}/permit`);
    expect(page.status).toBe(200);
    expect(page.text).toContain(`Permit no. AP-${year}-0001`);
    const pdf = await agent.get(`/events/${event.id}/permit.pdf`).buffer(true);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.body.toString('latin1').startsWith('%PDF-1.4')).toBe(true);
  });

  it('SASO staff can open it', async () => {
    expect((await (await login('sasoModerator')).get(`/events/${event.id}/permit`)).status).toBe(200);
  });

  it('a student, an officer of another organization and a member are refused with 404', async () => {
    const other = Object.keys(OFFICER_OF).find((acronym) => acronym !== lead);
    for (const who of ['student', 'member', OFFICER_OF[other]]) {
      const agent = await login(who);
      expect((await agent.get(`/events/${event.id}/permit`)).status).toBe(404);
      expect((await agent.get(`/events/${event.id}/permit.pdf`)).status).toBe(404);
    }
  });

  it('a visitor who is not logged in is sent to the login page', async () => {
    const res = await request(app).get(`/events/${event.id}/permit`);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
  });

  it('an organization that accepted AND was verified by SASO can open it; invited or only accepted cannot', async () => {
    const other = Object.keys(OFFICER_OF).find((acronym) => acronym !== lead);
    const otherOrg = await one('SELECT id FROM organizations WHERE acronym = ?', [other]);
    const inviter = await one('SELECT created_by FROM events WHERE id = ?', [event.id]);
    await pool.query(
      "INSERT INTO event_partners (event_id, org_id, partner_type, status, invited_by) VALUES (?, ?, 'co-host', 'invited', ?)",
      [event.id, otherOrg.id, inviter.created_by]
    );
    const agent = await login(OFFICER_OF[other]);
    expect((await agent.get(`/events/${event.id}/permit`)).status).toBe(404);
    await pool.query("UPDATE event_partners SET status = 'accepted' WHERE event_id = ? AND org_id = ?", [event.id, otherOrg.id]);
    // Accepted is not enough: SASO must also have verified the partner (C61)
    expect((await agent.get(`/events/${event.id}/permit`)).status).toBe(404);
    await pool.query("UPDATE event_partners SET saso_status = 'verified' WHERE event_id = ? AND org_id = ?", [event.id, otherOrg.id]);
    const page = await agent.get(`/events/${event.id}/permit`);
    expect(page.status).toBe(200);
    expect(page.text).toContain(`with ${other} (verified by SASO)`);
  });

  it('an activity approved before permits existed gets the next number when first opened; the number never changes', async () => {
    const older = await one("SELECT id, org_id FROM events WHERE status = 'published' AND permit_no IS NULL AND org_id = 1 LIMIT 1");
    const agent = await login('sscPresident');
    expect((await agent.get(`/events/${older.id}/permit`)).status).toBe(200);
    const first = (await one('SELECT permit_no FROM events WHERE id = ?', [older.id])).permit_no;
    expect(first).toBe(`AP-${year}-0002`);
    await agent.get(`/events/${older.id}/permit`);
    expect((await one('SELECT permit_no FROM events WHERE id = ?', [older.id])).permit_no).toBe(first);
  });

  it('the same number can never be stored twice (UNIQUE)', async () => {
    const two = await one("SELECT id FROM events WHERE permit_no IS NULL LIMIT 1");
    await expect(pool.query('UPDATE events SET permit_no = ? WHERE id = ?', [`AP-${year}-0001`, two.id]))
      .rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  });
});
