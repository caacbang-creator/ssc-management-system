// C98: the DAGITAB story page. An account's first login opens /welcome (once); later logins go Home as before.
// The thunder intro (C82) plays for visitors only.
const { pool, request, app, login, visitor, post, one, resetDatabase, ACCOUNTS, PASSWORD } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

describe('C98: the DAGITAB story page', () => {
  it('the first login opens the story page, with "Go to Home"; it is recorded so it happens once', async () => {
    await pool.query('UPDATE users SET welcome_seen_at = NULL WHERE email = ?', [ACCOUNTS.student]);
    const first = await login('student');
    const page = await first.get('/welcome');
    expect(page.status).toBe(200);
    expect(page.text).toContain('id="story-title"');
    expect(page.text).toContain('href="/dashboard">Go to Home');
    expect(page.text).toContain('Skip the story: go to my dashboard');
    const row = await one('SELECT welcome_seen_at FROM users WHERE email = ?', [ACCOUNTS.student]);
    expect(row.welcome_seen_at).not.toBeNull();
  });

  it('where login lands: /welcome the first time, Home after that', async () => {
    await pool.query('UPDATE users SET welcome_seen_at = NULL WHERE email = ?', [ACCOUNTS.student]);
    const v1 = await visitor();
    const firstTime = await v1.post('/login').type('form').send({ email: ACCOUNTS.student, password: PASSWORD, _csrf: v1.csrf });
    expect(firstTime.headers.location).toBe('/welcome');
    const v2 = await visitor();
    const again = await v2.post('/login').type('form').send({ email: ACCOUNTS.student, password: PASSWORD, _csrf: v2.csrf });
    expect(again.headers.location).toBe('/dashboard');
  });

  it('anyone can read it again from "About DAGITAB"; a visitor: Go to Home leads to the public front page', async () => {
    const res = await (await visitor()).get('/welcome');
    expect(res.status).toBe(200);
    expect(res.text).toContain('href="/">Go to Home');
    expect(res.text).toContain('href="/welcome">About DAGITAB');
    expect((await (await login('student')).get('/dashboard')).text).toContain('href="/welcome"');
  });

  it('C114: the promo video plays from this site, never by itself, with a transcript', async () => {
    const res = await (await visitor()).get('/welcome');
    expect(res.text).toContain('<source src="/video/dagitab-promo.mp4" type="video/mp4">');
    expect(res.text).toMatch(/<video controls preload="none"/);
    expect(res.text).not.toMatch(/<video[^>]*autoplay/);
    expect(res.text).toContain('Read the transcript');
    const file = await (await visitor()).get('/video/dagitab-promo.mp4').set('Range', 'bytes=0-99');
    expect([200, 206]).toContain(file.status);
    expect(file.headers['content-type']).toBe('video/mp4');
  });

  it('C98b: a first visit to the front page opens the story, with the thunder intro; then Home stays Home', async () => {
    const browser = request.agent(app);
    const first = await browser.get('/');
    expect(first.status).toBe(302);
    expect(first.headers.location).toBe('/welcome');
    const story = await browser.get('/welcome');
    expect(story.text).toContain('class="intro" aria-hidden="true"');   // the thunder plays here
    expect(story.headers['set-cookie'].join(';')).toMatch(/dagitab\.welcomed=1;.*HttpOnly/);
    const home = await browser.get('/');
    expect(home.status).toBe(200);
    expect(home.text).not.toContain('class="intro"');
  });

  it('C98b: a shared link to another page is never redirected', async () => {
    expect((await request(app).get('/orgs')).status).toBe(200);
  });

  it('C98c: the numbers scene shows the real totals (they count up with app.js); the pictures are hidden from screen readers', async () => {
    // C121: the same totals as the public sees (accredited organizations, this school year's members)
    const n = await require('../models/organizationModel').storyNumbers();
    expect(Number(n.orgs)).toBe((await require('../models/organizationModel').listPublic()).length);
    expect(n.show).toBe(Number(n.members) >= 100);
    const text = (await (await visitor()).get('/welcome')).text;
    expect(text).toContain('class="scene-visual chaos" aria-hidden="true"');
    // C126: the demo data has fewer than 100 members, so a sentence takes the place of the totals
    expect(text).not.toContain('data-count-to=');
    expect(text).toContain('every accredited organization of CSPC');
    // ... and with a college-sized count the real totals appear
    const organizationModel = require('../models/organizationModel');
    const real = organizationModel.storyNumbers;
    organizationModel.storyNumbers = async () => ({ orgs: 12, members: 1450, events: 37, show: true });
    try {
      const big = (await (await visitor()).get('/welcome')).text;
      expect(big).toContain('data-count-to="1450">1450</span>');
    } finally {
      organizationModel.storyNumbers = real;
    }
  });

  it('the thunder intro plays for visitors, never for someone logged in', async () => {
    expect((await request(app).get('/orgs')).text).toContain('class="intro"');
    const student = await login('student');
    expect((await student.get('/orgs')).text).not.toContain('class="intro"');
  });
});

describe('C99: the public front page', () => {
  it('shows the six services, the three steps, the organizations by kind and help', async () => {
    const res = await request(app).get('/').set('Cookie', 'dagitab.welcomed=1');
    expect(res.status).toBe(200);
    // C122: the demo data has fewer than 100 members, so the totals strip stays hidden;
    // the hero has no second "Log in" link (the header already has one)
    expect(res.text).not.toContain('class="home-stats');
    expect(res.text).not.toContain('Already registered?');
    for (const href of ['/orgs', '/calendar', '/forms', '/venues', '/concerns', '/dagi', '/privacy']) {
      expect(res.text).toContain(`href="${href}"`);
    }
    expect(res.text).toContain('Get started in three steps');
    expect(res.text).toContain('Student government <span class="home-group-count">');
    expect(res.text.match(/class="btn btn-primary"/g)).toHaveLength(1);   // one main action per page
  });

  it('C122: shows the totals strip once there are at least 100 members', async () => {
    const organizationModel = require('../models/organizationModel');
    const real = organizationModel.storyNumbers;
    organizationModel.storyNumbers = async () => ({ orgs: 12, members: 1450, events: 37, show: true });
    try {
      const res = await request(app).get('/').set('Cookie', 'dagitab.welcomed=1');
      expect(res.text).toContain('<span class="home-stat-number">1450</span>');
      expect(res.text).toContain('<span class="home-stat-number">37</span>');
    } finally {
      organizationModel.storyNumbers = real;
    }
  });
});

describe('C125: accessibility fixes on the story page', () => {
  it('the title is written once, the main logo is described, labels are separated and the video has captions', async () => {
    const text = (await (await visitor()).get('/welcome')).text;
    expect(text).not.toContain('<span class="visually-hidden">DAGITAB</span>');
    expect(text).toContain('aria-label="DAGITAB"');
    expect(text).toContain('alt="DAGITAB logo: a gold lightning bolt and a silver letter D"');
    expect(text).not.toMatch(/<\/span><span class="(path-note|number-label)">/);
    expect(text).toContain('<track kind="captions" src="/video/dagitab-promo.en.vtt" srclang="en" label="English">');
    expect(text).toContain('Download the promo video (MP4, 12 MB)</a>');
    expect(text).not.toContain('Skip to Home');
    const vtt = await request(app).get('/video/dagitab-promo.en.vtt');
    expect(vtt.status).toBe(200);
    expect(vtt.text.startsWith('WEBVTT')).toBe(true);
  });

  it('once a theme is chosen, only the button that applies is in the page', async () => {
    const v = await visitor();
    const before = (await v.get('/orgs')).text;
    expect(before).toContain('Switch to light mode');   // no choice yet: both, CSS shows one
    expect(before).toContain('Switch to dark mode');
    await post(v, '/theme', { theme: 'light', returnTo: '/orgs' });
    const after = (await v.get('/orgs')).text;
    expect(after).toContain('Switch to dark mode');
    expect(after).not.toContain('Switch to light mode');
  });
});

describe('C126: story page wording', () => {
  it('the eyebrow is just "Welcome" and the officer path names both approvals', async () => {
    const text = (await (await visitor()).get('/welcome')).text;
    expect(text).not.toContain('This is</p>');
    expect(text).toContain('<span class="path-label">President approves</span>');
    expect(text).toContain('<span class="path-label">SASO head approves</span>');
  });
});
