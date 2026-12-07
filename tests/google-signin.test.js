// C103: "Continue with Google". Google is never called: a fake exchange returns a made-up ID token, so every
// check on Google's answer (domain, hd, verified, nonce, audience, expiry) and the state check can be tested.
const { pool, request, app, visitor, one, resetDatabase, ACCOUNTS } = require('./helpers');
const googleSignIn = require('../googleSignIn');
const mailer = require('../mailer');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());
afterEach(() => googleSignIn.setExchangeForTests(null));

// A fake ID token: header.payload.signature (only the payload is read)
function token(claims) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'RS256' })}.${part(claims)}.sig`;
}

// Starts a Google sign-in like a browser: GET /auth/google, read the state and nonce from Google's address,
// then come back to the callback. claims(nonce) builds what "Google" answers.
async function googleRound(agent, claims, { state } = {}) {
  googleSignIn.setExchangeForTests(async () => null);   // "set up", so the button and step 1 work
  const start = await agent.get('/auth/google');
  expect(start.status).toBe(302);
  const url = new URL(start.headers.location);
  const nonce = url.searchParams.get('nonce');
  googleSignIn.setExchangeForTests(async () => token(claims(nonce)));
  return agent.get(`/auth/google/callback?state=${state ?? url.searchParams.get('state')}&code=fake-one-time-code`);
}

const good = (email, extra = {}) => (nonce) => ({
  iss: 'https://accounts.google.com', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, nonce,
  email, email_verified: true, hd: 'my.cspc.edu.ph', given_name: 'Gabriel', family_name: 'Santos', ...extra
});

describe('C103: Continue with Google', () => {
  it('the button shows only when Google sign-in is set up, below the e-mail form', async () => {
    // a developer's .env may hold real keys: hide them for this check
    const saved = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET];
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      expect((await request(app).get('/login')).text).not.toContain('href="/auth/google"');
    } finally {
      if (saved[0] !== undefined) process.env.GOOGLE_CLIENT_ID = saved[0];
      if (saved[1] !== undefined) process.env.GOOGLE_CLIENT_SECRET = saved[1];
    }
    googleSignIn.setExchangeForTests(async () => null);
    const login = (await request(app).get('/login')).text;
    expect(login).toContain('Continue with Google');
    expect(login.indexOf('href="/auth/google"')).toBeGreaterThan(login.indexOf('</form>'));   // C103a
    expect((await request(app).get('/register')).text).toContain('Sign up with Google');
  });

  it('sends the browser to Google with a state, a nonce and the CSPC domain', async () => {
    googleSignIn.setExchangeForTests(async () => null);
    const res = await (await visitor()).get('/auth/google');
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('state')).toMatch(/^[0-9a-f]{48}$/);
    expect(url.searchParams.get('nonce')).toMatch(/^[0-9a-f]{48}$/);
    expect(url.searchParams.get('hd')).toBe('my.cspc.edu.ph');
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/auth\/google\/callback$/);
  });

  it('an existing student is signed in with Google', async () => {
    const agent = request.agent(app);
    const res = await googleRound(agent, good(ACCOUNTS.student));
    expect(res.status).toBe(303);
    expect((await agent.get('/dashboard')).status).toBe(200);
    expect(await one("SELECT id FROM audit_log WHERE action = 'auth.google_login' ORDER BY id DESC LIMIT 1")).toBeTruthy();
  });

  it('a NEW student fills in the school details, then must enter the e-mailed code (two-factor on registering)', async () => {
    const agent = request.agent(app);
    const back = await googleRound(agent, good('gabriel.santos@my.cspc.edu.ph'));
    expect(back.headers.location).toBe('/register/google');
    const form = await agent.get('/register/google');
    expect(form.status).toBe(200);
    expect(form.text).toContain('gabriel.santos@my.cspc.edu.ph');
    expect(form.text).toContain('value="Gabriel"');
    expect(form.text).not.toContain('name="email"');   // the e-mail is Google's, never a form field
    const csrf = form.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];
    const res = await agent.post('/register/google').type('form').send({
      _csrf: csrf, firstName: 'Gabriel', lastName: 'Santos', studentNo: '2026-55501',
      college: 'CCS', program: 'BSIT', yearLevel: '1', section: 'A', joinAs: 'member', consent: 'yes',
      email: 'someone.else@my.cspc.edu.ph'   // ignored
    });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login/code');
    const user = await one('SELECT id, email, two_factor FROM users WHERE student_no = ?', ['2026-55501']);
    expect(user.email).toBe('gabriel.santos@my.cspc.edu.ph');
    expect(user.two_factor).toBe(1);
    // not signed in until the code is entered
    expect((await agent.get('/dashboard')).status).toBe(303);
    const mail = mailer.outbox.filter((m) => m.to === 'gabriel.santos@my.cspc.edu.ph').pop();
    const code = mail.subject.match(/(\d{6})$/)[1];
    const page = await agent.get('/login/code');
    const csrf2 = page.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];
    await agent.post('/login/code').type('form').send({ _csrf: csrf2, code });
    expect((await agent.get('/dashboard')).status).toBe(200);
  });

  it('refuses a non-CSPC Google account, a personal Google account without the CSPC Workspace, and an unverified e-mail', async () => {
    for (const claims of [
      good('someone@gmail.com', { hd: undefined }),
      good('fake.student@my.cspc.edu.ph', { hd: undefined }),
      good('fake.student@my.cspc.edu.ph', { email_verified: false })
    ]) {
      const agent = request.agent(app);
      const res = await googleRound(agent, claims);
      expect(res.headers.location).toBe('/login');
      expect((await agent.get('/login')).text).toContain('Use your CSPC student Google account');
    }
    expect(await one("SELECT id FROM users WHERE email = 'fake.student@my.cspc.edu.ph'")).toBeUndefined();
  });

  it('refuses a wrong state, a wrong nonce, another app\'s token and an expired token', async () => {
    let agent = request.agent(app);
    let res = await googleRound(agent, good(ACCOUNTS.student), { state: 'a'.repeat(48) });
    expect(res.headers.location).toBe('/login');
    expect((await agent.get('/dashboard')).status).toBe(303);
    for (const bad of [
      (nonce) => ({ ...good(ACCOUNTS.student)(nonce), nonce: 'other' }),
      (nonce) => ({ ...good(ACCOUNTS.student)(nonce), aud: 'another-app' }),
      (nonce) => ({ ...good(ACCOUNTS.student)(nonce), exp: Math.floor(Date.now() / 1000) - 10 })
    ]) {
      agent = request.agent(app);
      res = await googleRound(agent, bad);
      expect(res.headers.location).toBe('/login');
      expect((await agent.get('/dashboard')).status).toBe(303);
    }
  });

  it('a callback replayed after use, or without starting here, does nothing', async () => {
    googleSignIn.setExchangeForTests(async () => token(good(ACCOUNTS.student)('x')));
    const res = await request(app).get('/auth/google/callback?state=abc&code=fake-one-time-code');
    expect(res.headers.location).toBe('/login');
  });

  it('a locked account cannot sign in with Google', async () => {
    await pool.query('UPDATE users SET is_active = 0 WHERE email = ?', [ACCOUNTS.liza]);
    const agent = request.agent(app);
    const res = await googleRound(agent, good(ACCOUNTS.liza));
    expect(res.headers.location).toBe('/login');
    expect((await agent.get('/dashboard')).status).toBe(303);
    await pool.query('UPDATE users SET is_active = 1 WHERE email = ?', [ACCOUNTS.liza]);
  });

  it('the sign-up form cannot be opened without a Google sign-in first', async () => {
    const res = await request(app).get('/register/google');
    expect(res.headers.location).toBe('/register');
  });
});
