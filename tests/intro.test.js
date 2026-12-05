// C82: the DAGITAB intro plays on the first page of a visit only, and is hidden from screen readers.
const { pool, request, app, login } = require('./helpers');

afterAll(() => pool.end());

describe('DAGITAB intro (C82)', () => {
  it('the first page shows it once; the next pages of the same visit do not', async () => {
    const agent = request.agent(app);
    const first = await agent.get('/').set('Cookie', 'dagitab.welcomed=1');   // a returning visitor (C98b)
    expect(first.text).toContain('class="intro" aria-hidden="true"');
    expect((await agent.get('/orgs')).text).not.toContain('class="intro"');
    expect((await agent.get('/').set('Cookie', 'dagitab.welcomed=1')).text).not.toContain('class="intro"');
  });
  it('a new visit (new session) sees it again', async () => {
    expect((await request(app).get('/orgs')).text).toContain('class="intro"');
  });
});

describe('DAGI says hello on the first page of a visit (C90)', () => {
  it('the first page has the greeting; the next pages do not', async () => {
    const agent = request.agent(app);
    expect((await agent.get('/orgs')).text).toContain('class="dagi-hello"');
    expect((await agent.get('/calendar')).text).not.toContain('class="dagi-hello"');
  });
});

describe('logged in, the site opens on My dashboard', () => {
  it('GET / goes to the dashboard, the menu has no Home link, and the visitor still sees the front page', async () => {
    const student = await login('student');
    const res = await student.get('/');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/dashboard');
    const dash = (await student.get('/dashboard')).text;
    expect(dash).not.toMatch(/<a href="\/"[^>]*>Home<\/a>/);
    const visitorPage = await request(app).get('/').set('Cookie', 'dagitab.welcomed=1');
    expect(visitorPage.status).toBe(200);
    expect(visitorPage.text).toMatch(/<a href="\/"[^>]*>Home<\/a>/);
  });
});
