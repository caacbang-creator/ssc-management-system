// C88a (Student Handbook: only accredited organizations hold activities): an organization sends activity
// proposals to SASO only when its accreditation for this school year is approved. The SSC is exempt.
const { pool, login, post, one, resetDatabase, completeEventDocuments } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const idFrom = (res) => Number(res.headers.location.split('/').pop());
const status = async (id) => (await one('SELECT status FROM events WHERE id = ?', [id])).status;

// The President drafts and submits; returns the pending event's id
async function pendingProposal(agent, title) {
  const res = await post(agent, '/manage/events', {
    title, description: 'Accreditation rule test.', event_date: day(45), start_time: '13:00', end_time: '15:00', activity_type: 'on_campus'
  });
  expect(res.status).toBe(303);
  const id = idFrom(res);
  await post(agent, `/manage/events/${id}/submit`);
  expect(await status(id)).toBe('pending');
  return id;
}

describe('only accredited organizations send proposals to SASO (C88a)', () => {
  it('CTDE (accreditation only submitted) cannot send it; the page says why', async () => {
    const ctde = await login('ctdePresident');
    const id = await pendingProposal(ctde, 'CTDE proposal before accreditation');
    expect((await ctde.get(`/manage/events/${id}`)).text).toContain('not yet accredited for this school year');
    const res = await post(ctde, `/manage/events/${id}/approve`);
    expect(res.status).toBe(303);
    expect(await status(id)).toBe('pending');

    // Once SASO approves the accreditation, the same proposal goes through
    await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = (SELECT org_id FROM events WHERE id = ?)", [id]);
    await post(ctde, `/manage/events/${id}/approve`);
    expect(await status(id)).toBe('saso_review');
  });

  it('the SSC is exempt; an accredited CCS sends it', async () => {
    const ccs = await login('ccsPresident');
    const id = await pendingProposal(ccs, 'CCS accredited proposal');
    await post(ccs, `/manage/events/${id}/approve`);
    expect(await status(id)).toBe('saso_review');

    await pool.query("UPDATE accreditations SET status = 'returned' WHERE org_id = 1");
    const pro = await login('sscPro');
    const sscId = idFrom(await post(pro, '/manage/events', {
      title: 'SSC proposal', description: 'Exempt.', event_date: day(46), start_time: '13:00', end_time: '15:00', activity_type: 'on_campus'
    }));
    await post(pro, `/manage/events/${sscId}/submit`);
    await post(await login('sscVp'), `/manage/events/${sscId}/approve`);
    expect(await status(sscId)).toBe('saso_review');
    await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = 1");
  });

  it('the SASO head cannot approve it if the accreditation was cancelled while it waited', async () => {
    const ccs = await login('ccsPresident');
    const id = await pendingProposal(ccs, 'CCS proposal, accreditation cancelled');
    await post(ccs, `/manage/events/${id}/approve`);
    await completeEventDocuments(id);
    const orgId = (await one('SELECT org_id FROM events WHERE id = ?', [id])).org_id;
    await pool.query("UPDATE accreditations SET status = 'returned' WHERE org_id = ?", [orgId]);
    const head = await login('sasoAdmin');
    await post(head, `/saso/reviews/events/${id}/approve`);
    expect(await status(id)).toBe('saso_review');
    await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = ?", [orgId]);
    await post(head, `/saso/reviews/events/${id}/approve`);
    expect(await status(id)).toBe('published');
  });
});
