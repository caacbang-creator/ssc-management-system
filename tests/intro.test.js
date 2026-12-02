// C82: the DAGITAB intro plays on the first page of a visit only, and is hidden from screen readers.
const { pool, request, app } = require('./helpers');

afterAll(() => pool.end());

describe('DAGITAB intro (C82)', () => {
  it('the first page shows it once; the next pages of the same visit do not', async () => {
    const agent = request.agent(app);
    const first = await agent.get('/');
    expect(first.text).toContain('class="intro" aria-hidden="true"');
    expect((await agent.get('/orgs')).text).not.toContain('class="intro"');
    expect((await agent.get('/')).text).not.toContain('class="intro"');
  });
  it('a new visit (new session) sees it again', async () => {
    expect((await request(app).get('/orgs')).text).toContain('class="intro"');
  });
});
