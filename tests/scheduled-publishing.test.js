// Scheduled publishing (C56): an approved announcement with a future publish_at stays hidden
// (not listed, 404 by URL) until that moment; officers see it as "Scheduled".
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');

// A local date and time `days` from now, in the two forms the app uses
function at(days, hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const two = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return { form: `${date}T${two(hour)}:00`, db: `${date} ${two(hour)}:00:00`, date };
}
const today = at(0).date;

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

async function draft(agent, title, publishAt) {
  return post(agent, '/manage/announcements', {
    title, category: 'general', audience: 'all', body: 'Fake test text.', news_date: today, publish_at: publishAt
  });
}

describe('scheduled publishing', () => {
  it('a future post is approved but hidden from students until its time', async () => {
    const pro = await login('sscPro');
    expect((await draft(pro, 'Scheduled sports fest news', at(3).form)).status).toBe(303);
    const saved = await one("SELECT id, publish_at FROM announcements WHERE title = 'Scheduled sports fest news'");
    expect(saved.publish_at).toBe(at(3).db);
    await post(pro, `/manage/announcements/${saved.id}/submit`);
    const president = await login('sscPresident');
    const approved = await post(president, `/manage/announcements/${saved.id}/approve`);
    expect(approved.status).toBe(303);
    expect((await one('SELECT status FROM announcements WHERE id = ?', [saved.id])).status).toBe('published');

    // Students: not in the list, and 404 by its address
    expect((await request(app).get('/announcements?org=1')).text).not.toContain('Scheduled sports fest news');
    expect((await request(app).get(`/announcements/${saved.id}`)).status).toBe(404);
    // Officers: shown as scheduled
    const page = await president.get(`/manage/announcements/${saved.id}`);
    expect(page.text).toContain('Scheduled');
    expect(page.text).toContain('hidden from students until then');
  });

  it('once the time has passed, the post appears', async () => {
    const row = await one("SELECT id FROM announcements WHERE title = 'Scheduled sports fest news'");
    await pool.query('UPDATE announcements SET publish_at = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [row.id]);
    expect((await request(app).get(`/announcements/${row.id}`)).status).toBe(200);
    expect((await request(app).get('/announcements?org=1')).text).toContain('Scheduled sports fest news');
  });

  it('an empty field publishes as soon as it is approved (as before)', async () => {
    const pro = await login('sscPro');
    await draft(pro, 'Unscheduled news', '');
    expect((await one("SELECT publish_at FROM announcements WHERE title = 'Unscheduled news'")).publish_at).toBeNull();
  });

  it.each([
    ['a time in the past', at(-1).form, 'must be in the future'],
    ['an impossible date', '2026-02-30T10:00', 'Enter the publishing date and time in full'],
    ['not a date at all', 'next week', 'Enter the publishing date and time in full']
  ])('refuses %s: 422, nothing saved', async (label, value, message) => {
    const pro = await login('sscPro');
    const res = await draft(pro, `Bad schedule ${label}`, value);
    expect(res.status).toBe(422);
    expect(res.text).toContain(message);
    expect(await one('SELECT id FROM announcements WHERE title = ?', [`Bad schedule ${label}`])).toBeUndefined();
  });

  it('a scheduled post may carry its publishing day as the news date, but not a later one', async () => {
    const pro = await login('sscPro');
    const ok = await post(pro, '/manage/announcements', {
      title: 'News dated on its publishing day', category: 'general', audience: 'all', body: 'Fake test text.',
      news_date: at(2).date, publish_at: at(2).form
    });
    expect(ok.status).toBe(303);
    const late = await post(pro, '/manage/announcements', {
      title: 'News dated after publishing', category: 'general', audience: 'all', body: 'Fake test text.',
      news_date: at(5).date, publish_at: at(2).form
    });
    expect(late.status).toBe(422);
    expect(late.text).toContain('cannot be after the publishing date');
  });
});
