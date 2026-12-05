// C95: lists and dashboards reload themselves every 60 s (public/js/app.js). The server decides which pages
// may: GET pages of a logged-in user under /dashboard, /notifications, /elections, /saso and /manage, never a
// create or edit form and never a page showing form errors. The footer has the off switch.
const { pool, request, app, login, post, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const MARK = 'data-auto-refresh="60"';

describe('C95: auto-refresh', () => {
  it('the dashboard, notifications, elections and officer and SASO lists refresh, with the off switch', async () => {
    const mika = await login('ccsPresident');
    for (const page of ['/dashboard', '/notifications', '/elections', '/manage/events', '/manage/members']) {
      const text = (await mika.get(page)).text;
      expect(text, page).toContain(MARK);
      expect(text, page).toContain('Turn off auto-refresh');
    }
    expect((await (await login('sasoModerator')).get('/saso/elections')).text).toContain(MARK);
  });

  it('forms to create or edit, public pages and visitors do not refresh', async () => {
    const mika = await login('ccsPresident');
    expect((await mika.get('/manage/events/new')).text).not.toContain(MARK);
    expect((await mika.get('/orgs')).text).not.toContain(MARK);
    expect((await mika.get('/settings')).text).not.toContain(MARK);
    const visitorPage = (await request(app).get('/orgs')).text;
    expect(visitorPage).not.toContain(MARK);
    expect(visitorPage).not.toContain('Turn off auto-refresh');
  });

  it('a page showing form errors (422) never refreshes, so the typed values are not lost', async () => {
    const head = await login('sasoAdmin');
    const res = await post(head, '/saso/elections', { orgId: '', votingStarts: '', votingEnds: '' });
    expect(res.status).toBe(422);
    expect(res.text).not.toContain(MARK);
  });
});
