// Light / dark theme button (C54): POST /theme saves an allowed value in the session and comes back.
const { pool, app, request, ACCOUNTS, visitor, login, post, resetDatabase } = require('./helpers');

// Its own fresh database: other test files change the demo student's password (reset, change password)
beforeAll(() => resetDatabase());

afterAll(() => pool.end());

describe('theme toggle (POST /theme)', () => {
  it('with no choice saved, <html> has no data-theme (the CSS follows the computer)', async () => {
    const res = await request(app).get('/login');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/<html lang="en">/);
  });

  it('light: saved in the session, 303 back to the same page, then written on <html>', async () => {
    const agent = await visitor();
    const res = await post(agent, '/theme', { theme: 'light', returnTo: '/calendar?month=2026-12' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/calendar?month=2026-12');
    const page = await agent.get('/login');
    expect(page.text).toContain('<html lang="en" data-theme="light">');
  });

  it('dark: switches back', async () => {
    const agent = await visitor();
    await post(agent, '/theme', { theme: 'light', returnTo: '/login' });
    await post(agent, '/theme', { theme: 'dark', returnTo: '/login' });
    expect((await agent.get('/login')).text).toContain('data-theme="dark"');
  });

  it('a value outside the allow-list is refused (400) and nothing is saved', async () => {
    const agent = await visitor();
    for (const theme of ['blue', '"><script>', '', 'LIGHT']) {
      expect((await post(agent, '/theme', { theme, returnTo: '/login' })).status).toBe(400);
    }
    expect((await agent.get('/login')).text).toMatch(/<html lang="en">/);
  });

  it('only returns to a path on this site (no open redirect)', async () => {
    const agent = await visitor();
    for (const returnTo of ['//evil.example', 'https://evil.example/', 'javascript:alert(1)', '']) {
      const res = await post(agent, '/theme', { theme: 'light', returnTo });
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe('/');
    }
  });

  it('needs the CSRF token like every other form', async () => {
    const agent = await visitor();
    const res = await agent.post('/theme').type('form').send({ theme: 'light' });
    expect(res.status).toBe(403);
  });

  it('the choice survives logging in, although login starts a new session', async () => {
    const agent = await visitor();
    await post(agent, '/theme', { theme: 'light', returnTo: '/login' });
    const res = await post(agent, '/login', { email: ACCOUNTS.student, password: process.env.SEED_PASSWORD });
    expect(res.status).toBe(303);
    expect((await agent.get('/dashboard')).text).toContain('data-theme="light"');
  });

  it('a logged-in user can switch too', async () => {
    const agent = await login('student');
    await post(agent, '/theme', { theme: 'light', returnTo: '/dashboard' });
    expect((await agent.get('/dashboard')).text).toContain('data-theme="light"');
  });
});
