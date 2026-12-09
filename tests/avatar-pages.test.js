// C128: the avatar partial is called two ways (C112's `cls`, and the office-duty pages' `size` + `duty`).
// After C112 the second way crashed, so Office check-in and the duty pages showed the error page (500).
const path = require('path');
const ejs = require('ejs');
const { login, pool, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const AVATAR = path.join(__dirname, '..', 'views', 'partials', 'avatar.ejs');
const person = { first_name: 'Rowan', last_name: 'Dizon', photo_path: null };

describe('avatar partial (C128)', () => {
  it('works with a class chosen by the page (C112)', async () => {
    const html = await ejs.renderFile(AVATAR, { person, cls: 'avatar-large' });
    expect(html).toContain('<span class="avatar-large" aria-hidden="true">RD</span>');
  });

  it('works with size and duty (office-duty pages)', async () => {
    const html = await ejs.renderFile(AVATAR, { person, size: 'lg', duty: true });
    expect(html).toContain('class="avatar avatar-lg avatar-duty"');
    expect(await ejs.renderFile(AVATAR, { person, size: '', duty: false })).toContain('class="avatar"');
  });

  it('a picture is decorative (the name is written beside it)', async () => {
    const html = await ejs.renderFile(AVATAR, { person: { ...person, photo_path: '/uploads/profiles/x.jpg' }, size: 'sm', duty: false });
    expect(html).toContain('class="avatar avatar-sm avatar-photo"');
    expect(html).toContain('alt=""');
  });
});

describe('the pages that use it open (C128)', () => {
  it('Office check-in, for an SSC officer', async () => {
    const res = await (await login('sscTreasurer')).get('/office/check-in');
    expect(res.status).toBe(200);
    expect(res.text).toContain('class="avatar avatar-lg');
  });

  it('the President\'s duty pages', async () => {
    const president = await login('sscPresident');
    expect((await president.get('/manage/duty/now')).status).toBe(200);
    expect((await president.get('/manage/duty/performance')).status).toBe(200);
  });
});
