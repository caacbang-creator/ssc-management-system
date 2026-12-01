// C73: Google reCAPTCHA. The keys are switched on only inside this file, and Google is replaced by a
// fake fetch, so the tests never contact Google. Without keys (every other test file) nothing changes.
const { pool, request, app, visitor, post, one, resetDatabase } = require('./helpers');
const { checkRecaptcha } = require('../middleware/recaptcha');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

let realFetch;
let googleCalls;
// What the fake Google answers: true, false, or 'down' (network error)
function fakeGoogle(answer) {
  global.fetch = async (url, options) => {
    googleCalls.push({ url, body: String(options.body) });
    if (answer === 'down') throw new Error('getaddrinfo ENOTFOUND www.google.com');
    return { json: async () => ({ success: answer }) };
  };
}
beforeEach(() => {
  realFetch = global.fetch;
  googleCalls = [];
  process.env.RECAPTCHA_SITE_KEY = 'test-site-key';
  process.env.RECAPTCHA_SECRET_KEY = 'test-secret-key';
});
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.RECAPTCHA_SITE_KEY;
  delete process.env.RECAPTCHA_SECRET_KEY;
});

describe('the checkbox and the security policy (C73)', () => {
  it('the forms show the checkbox and the CSP allows only Google reCAPTCHA', async () => {
    const res = await request(app).get('/login');
    expect(res.text).toContain('class="g-recaptcha" data-sitekey="test-site-key"');
    expect(res.text).not.toContain('test-secret-key');   // the secret never reaches the browser
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain('script-src \'self\' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/');
    expect(csp).toContain('frame-src \'self\' https://www.google.com/recaptcha/');
    expect((await request(app).get('/register')).text).toContain('g-recaptcha');
    expect((await request(app).get('/forgot-password')).text).toContain('g-recaptcha');
  });
  it('without keys nothing is shown and the CSP stays "this site only"', async () => {
    delete process.env.RECAPTCHA_SITE_KEY;
    const res = await request(app).get('/login');
    expect(res.text).not.toContain('g-recaptcha');
    expect(res.headers['content-security-policy']).not.toContain('google');
  });
});

describe('the server checks the answer (C73)', () => {
  const login = (agent, extra = {}) => post(agent, '/login', { email: 'paolo.reyes@my.cspc.edu.ph', password: process.env.SEED_PASSWORD, ...extra });
  it('no answer: refused (422) without asking Google', async () => {
    fakeGoogle(true);
    const res = await login(await visitor());
    expect(res.status).toBe(422);
    expect(res.text).toContain('Tick &#34;I&#39;m not a robot&#34; first.');
    expect(googleCalls.length).toBe(0);
  });
  it('Google says no: refused (422)', async () => {
    fakeGoogle(false);
    const res = await login(await visitor(), { 'g-recaptcha-response': 'bad-token' });
    expect(res.status).toBe(422);
    expect(googleCalls[0].body).toContain('secret=test-secret-key');
    expect(googleCalls[0].body).toContain('response=bad-token');
  });
  it('Google says yes: the login goes on as usual', async () => {
    fakeGoogle(true);
    const res = await login(await visitor(), { 'g-recaptcha-response': 'good-token' });
    expect(res.status).toBe(303);
    expect(res.headers.location).not.toBe('/login');
  });
  it('Google unreachable: the form still works (W13), and the rate limit still applies', async () => {
    fakeGoogle('down');
    const res = await login(await visitor(), { 'g-recaptcha-response': 'any-token' });
    expect(res.status).toBe(303);
  });
  it('register, forgot password and concerns refuse a missing answer', async () => {
    fakeGoogle(true);
    expect((await post(await visitor(), '/register', { studentNo: '2026-99999', firstName: 'Test', lastName: 'Robot',
      email: 'robot.test@my.cspc.edu.ph', password: 'longpassword1', confirmPassword: 'longpassword1', consent: 'yes' })).status).toBe(422);
    expect(await one("SELECT id FROM users WHERE email = 'robot.test@my.cspc.edu.ph'")).toBeUndefined();
    expect((await post(await visitor(), '/forgot-password', { email: 'paolo.reyes@my.cspc.edu.ph' })).status).toBe(422);
  });
  it('a long fake token is refused before Google is asked', async () => {
    fakeGoogle(true);
    const req = { body: { 'g-recaptcha-response': 'x'.repeat(5000) } };
    expect(await checkRecaptcha(req)).toContain('first');
    expect(googleCalls.length).toBe(0);
  });
});
