// Review history (C57): every return / approve / endorse is kept as its own row, shown on the
// record's page, and never shown to another organization.
const { pool, login, post, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('review history', () => {
  it('two returns are two rows, both shown on the officer page (not only the latest remark)', async () => {
    const ann = await one("SELECT id FROM announcements WHERE title = 'Call for student volunteers' AND status = 'pending'");
    const vp = await login('sscVp');
    const pro = await login('sscPro');

    expect((await post(vp, `/manage/announcements/${ann.id}/return`, { remarks: 'First fix: add the date.' })).status).toBe(303);
    expect((await post(pro, `/manage/announcements/${ann.id}/submit`)).status).toBe(303);
    expect((await post(vp, `/manage/announcements/${ann.id}/return`, { remarks: 'Second fix: add the venue.' })).status).toBe(303);

    const [rows] = await pool.query(
      "SELECT action, stage, remarks FROM review_history WHERE item_type = 'announcement' AND item_id = ? ORDER BY id", [ann.id]
    );
    expect(rows).toEqual([
      { action: 'returned', stage: 'organization', remarks: 'First fix: add the date.' },
      { action: 'returned', stage: 'organization', remarks: 'Second fix: add the venue.' }
    ]);

    const page = await pro.get(`/manage/announcements/${ann.id}`);
    expect(page.text).toContain('Review history');
    expect(page.text).toContain('First fix: add the date.');
    expect(page.text).toContain('Second fix: add the venue.');
  });

  it('an approval is a row too; a refused action (approving twice) adds nothing', async () => {
    const ann = await one("SELECT id FROM announcements WHERE title = 'Call for student volunteers'");
    const pro = await login('sscPro');
    const vp = await login('sscVp');
    await post(pro, `/manage/announcements/${ann.id}/submit`);
    await post(vp, `/manage/announcements/${ann.id}/approve`);
    await post(vp, `/manage/announcements/${ann.id}/approve`);   // already published: refused
    const [rows] = await pool.query(
      "SELECT action FROM review_history WHERE item_type = 'announcement' AND item_id = ? AND action = 'approved'", [ann.id]
    );
    expect(rows).toHaveLength(1);
  });

  it("another organization's officer cannot open the record or its history (404)", async () => {
    const ann = await one("SELECT id FROM announcements WHERE title = 'Call for student volunteers'");
    const ccs = await login('ccsPresident');
    const res = await ccs.get(`/manage/announcements/${ann.id}`);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('First fix: add the date.');
  });

  it('a SASO return is recorded as SASO and shown to the organization', async () => {
    const event = await one("SELECT id, org_id FROM events WHERE status = 'saso_review' LIMIT 1");
    expect(event).toBeDefined();   // the seed has an activity waiting for SASO
    const moderator = await login('sasoModerator');
    const res = await post(moderator, `/saso/reviews/events/${event.id}/return`, { remarks: 'Attach the program flow.' });
    expect(res.status).toBe(303);
    const row = await one("SELECT stage, action, remarks FROM review_history WHERE item_type = 'event' AND item_id = ?", [event.id]);
    expect(row).toEqual({ stage: 'saso', action: 'returned', remarks: 'Attach the program flow.' });
    // The organization's own officer page shows it, marked as SASO's decision
    const org = await one('SELECT acronym FROM organizations WHERE id = ?', [event.org_id]);
    const officer = await login({ SSC: 'sscPresident', 'CCS-CSC': 'ccsPresident', 'CTDE-SC': 'ctdePresident' }[org.acronym]);
    const page = await officer.get(`/manage/events/${event.id}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('SASO: returned');
    expect(page.text).toContain('Attach the program flow.');
  });
});
