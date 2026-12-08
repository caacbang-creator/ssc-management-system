// Announcement audience (C55): "members only" posts are read only by that organization's active
// members (officers included) and SASO staff. Everyone else gets 404, as if the post did not exist.
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');

let ctde;
let membersPost;
let allPost;

beforeAll(async () => {
  await resetDatabase();
  ctde = await one("SELECT id FROM organizations WHERE acronym = 'CTDE-SC'");
  // C119: its public page (with the news list) exists only once it is accredited this school year
  await pool.query("UPDATE accreditations SET status = 'approved' WHERE org_id = ?", [ctde.id]);
  const author = await one("SELECT user_id FROM org_members WHERE org_id = ? AND position = 'president' LIMIT 1", [ctde.id]);
  const add = async (title, audience) => {
    const [r] = await pool.query(
      `INSERT INTO announcements (org_id, title, category, audience, body, news_date, status, created_by, published_at)
       VALUES (?, ?, 'general', ?, 'Fake test text.', CURDATE(), 'published', ?, NOW())`,
      [ctde.id, title, audience, author.user_id]
    );
    return r.insertId;
  };
  membersPost = await add('CTDE members-only assembly', 'members');
  allPost = await add('CTDE open seminar', 'all');
});
afterAll(() => pool.end());

describe('members-only posts', () => {
  it('a visitor (not logged in) does not see it in the list and gets 404 by its URL', async () => {
    const list = await request(app).get(`/announcements?org=${ctde.id}`);
    expect(list.text).toContain('CTDE open seminar');
    expect(list.text).not.toContain('CTDE members-only assembly');
    expect((await request(app).get(`/announcements/${membersPost}`)).status).toBe(404);
    expect((await request(app).get(`/announcements/${allPost}`)).status).toBe(200);
  });

  it('a logged-in student who is not a CTDE member gets 404 too', async () => {
    const student = await one("SELECT id FROM users WHERE email = 'aisha.mamalinta@my.cspc.edu.ph'");
    const membership = await one(
      "SELECT id FROM org_members WHERE org_id = ? AND user_id = ? AND status = 'active'", [ctde.id, student.id]
    );
    expect(membership).toBeUndefined();   // the test's own precondition
    const agent = await login('student');
    expect((await agent.get(`/announcements/${membersPost}`)).status).toBe(404);
    expect((await agent.get(`/orgs/${ctde.id}`)).text).not.toContain('CTDE members-only assembly');
  });

  it('an active CTDE member (here its President) reads it, with a "Members only" tag', async () => {
    const agent = await login('ctdePresident');
    const res = await agent.get(`/announcements/${membersPost}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Members only');
    expect((await agent.get(`/announcements?org=${ctde.id}`)).text).toContain('CTDE members-only assembly');
  });

  it('a student whose membership is only pending cannot read it', async () => {
    const agent = await login('liza');   // her SSC membership is pending in the seed
    const ssc = await one("SELECT id FROM announcements WHERE title = 'Members meeting: officer reports'");
    expect((await agent.get(`/announcements/${ssc.id}`)).status).toBe(404);
  });

  it('SASO staff read every post', async () => {
    const agent = await login('sasoModerator');
    expect((await agent.get(`/announcements/${membersPost}`)).status).toBe(200);
  });
});

describe('the officer form', () => {
  it('saves the audience the officer chose', async () => {
    const agent = await login('sscPro');
    const res = await post(agent, '/manage/announcements', {
      title: 'Members-only test draft', category: 'general', audience: 'members',
      body: 'Fake test text.', news_date: new Date().toISOString().slice(0, 10)
    });
    expect(res.status).toBe(303);
    const saved = await one("SELECT audience FROM announcements WHERE title = 'Members-only test draft'");
    expect(saved.audience).toBe('members');
  });

  it.each(['everyone', '', 'MEMBERS'])('refuses an audience outside the list (%s): 422, nothing saved', async (audience) => {
    const agent = await login('sscPro');
    const res = await post(agent, '/manage/announcements', {
      title: `Bad audience ${audience}`, category: 'general', audience,
      body: 'Fake test text.', news_date: new Date().toISOString().slice(0, 10)
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Choose who can read this post');
    expect(await one('SELECT id FROM announcements WHERE title = ?', [`Bad audience ${audience}`])).toBeUndefined();
  });
});
