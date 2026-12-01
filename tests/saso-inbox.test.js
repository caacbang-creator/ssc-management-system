// The SASO inbox (C58): one list of every item waiting for SASO, with allow-listed filters.
const { pool, login, one, resetDatabase } = require('./helpers');

let agent;
let waitingEvent;

// The rows of the inbox table only (the page also has other tables)
function inboxPart(html) {
  const start = html.indexOf('Items waiting for SASO');
  return start < 0 ? '' : html.slice(start, html.indexOf('</table>', start));
}

beforeAll(async () => {
  await resetDatabase();
  agent = await login('sasoModerator');
  waitingEvent = await one(
    `SELECT e.id, e.title, o.acronym FROM events e JOIN organizations o ON o.id = e.org_id
     WHERE e.status = 'saso_review' LIMIT 1`
  );
});
afterAll(() => pool.end());

describe('SASO inbox', () => {
  it('lists the actual waiting items with type, organization, link and days waiting', async () => {
    expect(waitingEvent).toBeDefined();
    const res = await agent.get('/saso');
    expect(res.status).toBe(200);
    const rows = inboxPart(res.text);
    expect(rows).toContain(waitingEvent.title);
    expect(rows).toContain(`href="/saso/reviews/events/${waitingEvent.id}"`);
    expect(rows).toContain('Activity proposal');
    expect(rows).toMatch(/\d+ days?/);
    // The counts are still there as a summary
    expect(res.text).toContain('Accreditations to take for review');
  });

  it('the type filter shows only that type', async () => {
    const rows = inboxPart((await agent.get('/saso?type=organization')).text);
    expect(rows).not.toContain('Activity proposal');
    const onlyEvents = inboxPart((await agent.get('/saso?type=event')).text);
    expect(onlyEvents).toContain(waitingEvent.title);
    expect(onlyEvents).not.toContain('Financial report</td>');
  });

  it('the organization filter and the search narrow the list', async () => {
    const org = await one('SELECT id FROM organizations WHERE acronym = ?', [waitingEvent.acronym]);
    expect(inboxPart((await agent.get(`/saso?org=${org.id}`)).text)).toContain(waitingEvent.title);
    const other = await one('SELECT id FROM organizations WHERE acronym <> ? ORDER BY id LIMIT 1', [waitingEvent.acronym]);
    expect(inboxPart((await agent.get(`/saso?org=${other.id}&type=event`)).text)).not.toContain(waitingEvent.title);
    expect(inboxPart((await agent.get('/saso?q=zzzz-no-such-title')).text)).toBe('');
    expect((await agent.get('/saso?q=zzzz-no-such-title')).text).toContain('Nothing waiting matches these filters.');
  });

  it('an unknown filter value is ignored (the whole inbox is shown), never an error', async () => {
    for (const url of ['/saso?type=passwords', '/saso?org=abc', '/saso?org=99999', "/saso?sort=1;DROP TABLE users", '/saso?type[]=event']) {
      const res = await agent.get(url);
      expect(res.status).toBe(200);
      expect(inboxPart(res.text)).toContain(waitingEvent.title);
    }
  });

  it('students, organization officers and the superadmin are refused (403)', async () => {
    for (const who of ['student', 'ccsPresident', 'superadmin']) {
      expect((await (await login(who)).get('/saso?type=event')).status).toBe(403);
    }
  });
});
