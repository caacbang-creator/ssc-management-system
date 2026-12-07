// C92: two-step sign-in by e-mail code (everyone), e-mail confirmation, new sign-in alert, password again
// for sensitive actions, log out of all other devices, password rules, more rate limits, the
// administrator's "sign in once without a code", and the security view of the audit log.
const { pool, request, app, ACCOUNTS, PASSWORD, visitor, login, lastCode, enterCode, post, one, tokenIn, resetDatabase } = require('./helpers');
const { passwordProblems } = require('../passwordRules');

// C92a: in the seed only the two real-e-mail accounts have two-step on. The seed's choice is read first,
// then two-step is turned on for every account, so the code tests below can use any demo account.
let seededTwoStep;
beforeAll(async () => {
  resetDatabase();
  [seededTwoStep] = await pool.query('SELECT email FROM users WHERE two_factor = 1 ORDER BY email');
  await pool.query('UPDATE users SET two_factor = 1');
});
afterEach(() => vi.useRealTimers());
afterAll(() => pool.end());

// Step 1 only (e-mail and password), from a new browser
async function passwordStep(email, password = PASSWORD) {
  const agent = await visitor();
  const res = await agent.post('/login').type('form').send({ email, password, _csrf: agent.csrf });
  return { agent, res };
}

// The code page's CSRF token, then a code
async function sendCode(agent, code) {
  agent.csrf = tokenIn((await agent.get('/login/code')).text);
  return agent.post('/login/code').type('form').send({ code, _csrf: agent.csrf });
}

const later = (minutes) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + minutes * 60 * 1000);
};

describe('step 2: the e-mailed code', () => {
  it('the right password leads to the code page, not into the account', async () => {
    const { agent, res } = await passwordStep(ACCOUNTS.liza);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login/code');
    expect((await agent.get('/dashboard')).headers.location).toBe('/login');   // not logged in yet
    const page = (await agent.get('/login/code')).text;
    expect(page).toContain('li•••••@my.cspc.edu.ph');                          // where the code went (masked)
    expect(page).toContain('autocomplete="one-time-code"');
    expect(lastCode(ACCOUNTS.liza)).toMatch(/^\d{6}$/);
  });

  it('only an HMAC of the code is stored, never the code itself', async () => {
    const { agent } = await passwordStep(ACCOUNTS.liza);
    const code = lastCode(ACCOUNTS.liza);
    const [rows] = await pool.query('SELECT data FROM sessions WHERE data LIKE ?', [`%${code}%`]);
    expect(rows.length).toBe(0);
    expect((await sendCode(agent, code)).headers.location).toBe('/dashboard');
  });

  it('a wrong or badly typed code is 422 and says how many tries are left; it is audited', async () => {
    const { agent } = await passwordStep(ACCOUNTS.liza);
    expect((await sendCode(agent, 'abc')).status).toBe(422);
    const wrong = await sendCode(agent, lastCode(ACCOUNTS.liza) === '000000' ? '111111' : '000000');
    expect(wrong.status).toBe(422);
    expect(wrong.text).toContain('4 tries left');
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.code_failed'")).n)).toBeGreaterThan(0);
  });

  it('5 wrong codes end the sign-in; the right code no longer works after that', async () => {
    const { agent } = await passwordStep(ACCOUNTS.member);
    const code = lastCode(ACCOUNTS.member);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect((await sendCode(agent, wrong)).status).toBe(422);
    const fifth = await sendCode(agent, wrong);
    expect(fifth.headers.location).toBe('/login');
    const after = await agent.post('/login/code').type('form').send({ code, _csrf: agent.csrf });
    expect(after.headers.location).toBe('/login');
    expect((await agent.get('/dashboard')).headers.location).toBe('/login');
  });

  it('a code expires after 10 minutes', async () => {
    const { agent } = await passwordStep(ACCOUNTS.liza);
    const code = lastCode(ACCOUNTS.liza);
    agent.csrf = tokenIn((await agent.get('/login/code')).text);
    later(11);
    const res = await agent.post('/login/code').type('form').send({ code, _csrf: agent.csrf });
    expect(res.headers.location).toBe('/login');
  });

  it('a code works for the account it was made for only', async () => {
    await passwordStep(ACCOUNTS.liza);
    const lizaCode = lastCode(ACCOUNTS.liza);
    const { agent } = await passwordStep(ACCOUNTS.ctdePresident);
    if (lizaCode !== lastCode(ACCOUNTS.ctdePresident)) {
      expect((await sendCode(agent, lizaCode)).status).toBe(422);
    }
  });

  it('"Send a new code" waits a minute, replaces the old code, and stops after 3', async () => {
    const { agent } = await passwordStep(ACCOUNTS.liza);
    const first = lastCode(ACCOUNTS.liza);
    agent.csrf = tokenIn((await agent.get('/login/code')).text);
    await agent.post('/login/code/resend').type('form').send({ _csrf: agent.csrf });
    expect(lastCode(ACCOUNTS.liza)).toBe(first);                     // too soon: nothing sent
    later(2);
    await agent.post('/login/code/resend').type('form').send({ _csrf: agent.csrf });
    const second = lastCode(ACCOUNTS.liza);
    expect(second).not.toBe(first);
    if (first !== second) expect((await agent.post('/login/code').type('form').send({ code: first, _csrf: agent.csrf })).status).toBe(422);
    later(4);
    await agent.post('/login/code/resend').type('form').send({ _csrf: agent.csrf });
    later(6);
    await agent.post('/login/code/resend').type('form').send({ _csrf: agent.csrf });
    later(8);
    const fourth = await agent.post('/login/code/resend').type('form').send({ _csrf: agent.csrf });
    expect(fourth.headers.location).toBe('/login');                  // the 4th request starts over
  });

  it('"Use a different account" forgets the waiting sign-in; the code page then sends to /login', async () => {
    const { agent } = await passwordStep(ACCOUNTS.liza);
    agent.csrf = tokenIn((await agent.get('/login/code')).text);
    expect((await agent.post('/login/cancel').type('form').send({ _csrf: agent.csrf })).headers.location).toBe('/login');
    expect((await agent.get('/login/code')).headers.location).toBe('/login');
  });

  it('the code page and the code form cannot be used without step 1', async () => {
    const agent = await visitor();
    expect((await agent.get('/login/code')).headers.location).toBe('/login');
    expect((await agent.post('/login/code').type('form').send({ code: '123456', _csrf: agent.csrf })).headers.location).toBe('/login');
  });
});

describe('item 1: confirming the e-mail at registration', () => {
  const student = {
    studentNo: '2026-88001', firstName: 'Bea', lastName: 'Villanueva', email: 'bea.villanueva@my.cspc.edu.ph',
    password: 'mango river lamp 7', confirmPassword: 'mango river lamp 7', consent: 'yes',
    college: 'CCS', program: 'BSIT', yearLevel: '1', section: '1A'
  };

  it('a common password, or one with the student number, is refused (422, no account)', async () => {
    expect((await post(await visitor(), '/register', { ...student, password: 'Password123!', confirmPassword: 'Password123!' })).status).toBe(422);
    expect((await post(await visitor(), '/register', { ...student, password: 'x2026-88001x', confirmPassword: 'x2026-88001x' })).status).toBe(422);
    expect(await one('SELECT id FROM users WHERE email = ?', [student.email])).toBeUndefined();
  });

  it('registering goes to the code page; the e-mail is confirmed only by the code; no alert on the first sign-in', async () => {
    const agent = await visitor();
    const res = await post(agent, '/register', student);
    expect(res.headers.location).toBe('/login/code');
    expect((await one('SELECT email_verified_at FROM users WHERE email = ?', [student.email])).email_verified_at).toBeNull();
    const done = await enterCode(agent, student.email);
    expect(done.headers.location).toBe('/welcome');   // C98: a new account's first login opens the DAGITAB story page
    expect((await one('SELECT email_verified_at FROM users WHERE email = ?', [student.email])).email_verified_at).not.toBeNull();
    const user = await one('SELECT id FROM users WHERE email = ?', [student.email]);
    expect(Number((await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'New sign-in%'", [user.id])).n)).toBe(0);
  });
});

describe('item 2: new sign-in alert', () => {
  it('the same browser again: no alert; a browser never used before: notification, e-mail and audit', async () => {
    await login('liza');
    await login('liza');   // the helper always uses Liza's own browser
    const user = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.liza]);
    const count = async () => Number((await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'New sign-in%'", [user.id])).n);
    const before = await count();
    const { agent } = await passwordStep(ACCOUNTS.liza);          // a fresh browser (no ssc.device cookie)
    await enterCode(agent, ACCOUNTS.liza);
    expect(await count()).toBe(before + 1);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.new_device' AND target_id = ?", [user.id])).n)).toBeGreaterThan(0);
    // The browser id is never stored as is: only its 64-character hash
    const devices = (await pool.query('SELECT device_hash FROM user_devices WHERE user_id = ?', [user.id]))[0];
    expect(devices.every((d) => /^[0-9a-f]{64}$/.test(d.device_hash))).toBe(true);
  });
});

describe('item 4: log out of all other devices', () => {
  it('My profile lists the browsers; the button logs out every other session and forgets the other browsers', async () => {
    const phone = await login('ccsPresident');
    const { agent: laptop } = await passwordStep(ACCOUNTS.ccsPresident);
    await enterCode(laptop, ACCOUNTS.ccsPresident);
    laptop.csrf = tokenIn((await laptop.get('/privacy')).text);
    const profile = (await laptop.get('/profile')).text;
    expect(profile).toContain('(this browser)');
    expect(profile).toContain('Log out of all other devices');
    const res = await post(laptop, '/profile/logout-others');
    expect(res.headers.location).toBe('/profile#security');
    expect((await phone.get('/dashboard')).headers.location).toBe('/login');   // the other one is out
    laptop.csrf = tokenIn((await laptop.get('/privacy')).text);
    expect((await laptop.get('/dashboard')).status).toBe(200);                // this one stays
    const user = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.ccsPresident]);
    expect(Number((await one('SELECT COUNT(*) AS n FROM user_devices WHERE user_id = ?', [user.id])).n)).toBe(1);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.logout_others' AND target_id = ?", [user.id])).n)).toBe(1);
  });
});

describe('item 3: password again for sensitive pages and actions', () => {
  it('right after signing in, the superadmin pages open (signing in counts)', async () => {
    expect((await (await login('superadmin')).get('/admin/accounts')).status).toBe(200);
  });

  it('after 15 minutes: a page asks for the password, then comes back to itself', async () => {
    const admin = await login('superadmin');
    later(16);
    const res = await admin.get('/admin/accounts?q=liza');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/confirm-password?next=%2Fadmin%2Faccounts%3Fq%3Dliza');
    const page = await admin.get(res.headers.location);
    expect(page.text).toContain('Enter your password again');
    admin.csrf = tokenIn(page.text);
    expect((await post(admin, '/confirm-password', { password: 'wrong', next: '/admin/accounts?q=liza' })).status).toBe(422);
    const ok = await post(admin, '/confirm-password', { password: PASSWORD, next: '/admin/accounts?q=liza' });
    expect(ok.headers.location).toBe('/admin/accounts?q=liza');
    expect((await admin.get('/admin/accounts')).status).toBe(200);
  });

  it('after 15 minutes: a form is NOT carried out; it goes to the password page and back to the page it came from', async () => {
    const admin = await login('superadmin');
    const liza = await one('SELECT id, is_active FROM users WHERE email = ?', [ACCOUNTS.liza]);
    later(16);
    const res = await admin.post(`/admin/accounts/${liza.id}/lock`).type('form')
      .set('Host', 'dagitab.test').set('Referer', 'http://dagitab.test/admin/accounts').send({ _csrf: admin.csrf });
    expect(res.headers.location).toBe('/confirm-password?next=%2Fadmin%2Faccounts');
    expect((await one('SELECT is_active FROM users WHERE id = ?', [liza.id])).is_active).toBe(1);   // not locked
  });

  it('"next" can never send anyone to another site', async () => {
    const student = await login('student');
    const ok = await post(student, '/confirm-password', { password: PASSWORD, next: '//evil.example' });
    expect(ok.headers.location).toBe('/dashboard');
  });

  it('starting a new school year asks for the password after 15 minutes', async () => {
    const head = await login('sasoAdmin');
    later(16);
    const res = await post(head, '/saso/new-year/start', {});
    expect(res.headers.location).toMatch(/^\/confirm-password\?next=/);
  });
});

describe('item 5: password rules', () => {
  it('refuses common, simple and personal passwords; accepts a passphrase', () => {
    expect(passwordProblems('short')).toEqual(['The password must be 8 to 72 characters.']);
    expect(passwordProblems('Password123!').length).toBe(1);
    expect(passwordProblems('cspc2026').length).toBe(1);
    expect(passwordProblems('12345678').length).toBe(1);
    expect(passwordProblems('aaaaaaaaaa').length).toBe(1);
    expect(passwordProblems('qwertyuiop1').length).toBe(1);
    expect(passwordProblems('my aisha.mamalinta pw', { email: 'aisha.mamalinta@my.cspc.edu.ph' })).toEqual(['The password must not contain your e-mail name.']);
    expect(passwordProblems('id 2026-00002 ok', { studentNo: '2026-00002' })).toEqual(['The password must not contain your student number.']);
    expect(passwordProblems('mango river lamp 7')).toEqual([]);
    expect(passwordProblems('x'.repeat(73))).toEqual(['The password must be 8 to 72 characters.']);
  });

  it('change password uses the same rules (422)', async () => {
    const agent = await login('ctdePresident');
    const res = await post(agent, '/profile/password', { currentPassword: PASSWORD, password: 'letmein2026', confirmPassword: 'letmein2026' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('too common');
  });
});

describe('item 6: rate limits on other forms', () => {
  it('the 6th concern in 10 minutes is refused (429), and the refusal is audited once', async () => {
    const agent = await login('sscVp');   // (the member's account is still blocked by the wrong-code test above)
    for (let i = 0; i < 5; i++) expect((await post(agent, '/concerns', { subject: '' })).status).toBe(422);
    const sixth = await post(agent, '/concerns', { subject: '' });
    expect(sixth.status).toBe(429);
    expect(sixth.headers['retry-after']).toBeDefined();
    await post(agent, '/concerns', { subject: '' });
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'security.rate_limited' AND details = 'concerns'")).n)).toBe(1);
  });

  it('another person is not affected by someone else\'s limit', async () => {
    expect((await post(await login('liza'), '/concerns', { subject: '' })).status).toBe(422);
  });
});

describe('when e-mail fails: the administrator allows one sign-in without a code', () => {
  it('a student cannot do it (403); the superadmin can; it works once; both steps are audited', async () => {
    const target = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.custodian]);
    expect((await post(await login('student'), `/admin/accounts/${target.id}/allow-login`)).status).toBe(403);
    const admin = await login('superadmin');
    expect((await post(admin, `/admin/accounts/${target.id}/allow-login`)).status).toBe(303);
    expect((await admin.get('/admin/accounts?q=Ronquillo')).text).toContain('Can sign in once without a code');

    const first = await passwordStep(ACCOUNTS.custodian);
    expect(first.res.headers.location).toBe('/dashboard');            // no code this once
    const second = await passwordStep(ACCOUNTS.custodian);
    expect(second.res.headers.location).toBe('/login/code');          // used up
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.bypass_granted' AND target_id = ?", [target.id])).n)).toBe(1);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.code_skipped' AND target_id = ?", [target.id])).n)).toBe(1);
  });

  it('an unknown account is 404; the superadmin cannot allow their own account here', async () => {
    const admin = await login('superadmin');
    expect((await post(admin, '/admin/accounts/999999/allow-login')).status).toBe(404);
    const me = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.superadmin]);
    await post(admin, `/admin/accounts/${me.id}/allow-login`);
    expect((await one('SELECT login_bypass_until FROM users WHERE id = ?', [me.id])).login_bypass_until).toBeNull();
  });
});

describe('item 7: failed sign-ins for the superadmin', () => {
  it('the Accounts page shows the last 24 hours; the audit log filters sign-in and security events', async () => {
    for (let i = 0; i < 3; i++) await passwordStep(ACCOUNTS.liza, 'not-her-password');
    const admin = await login('superadmin');
    const page = (await admin.get('/admin/accounts')).text;
    expect(page).toContain('Sign-in trouble in the last 24 hours');
    expect(page).toContain('liza.ramos@my.cspc.edu.ph');               // 3 or more wrong tries
    const audit = (await admin.get('/admin/audit?type=security')).text;
    expect(audit).toContain('auth.login_failed');
    expect(audit).not.toContain('account.create');
    expect((await admin.get('/admin/audit?type=nonsense')).status).toBe(200);   // unknown filter = everything
  });

  it('the SASO head still sees only SASO decisions', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/audit')).text).not.toContain('auth.login_failed');
  });
});

describe('C92a: two-step per account (demo accounts without it)', () => {
  it('the seed turns it on only for the SASO head and the SSC President (team members\' real e-mails)', () => {
    expect(seededTwoStep.map((r) => r.email)).toEqual(['caacbang@my.cspc.edu.ph', 'jodelatorre@my.cspc.edu.ph']);
  });

  it('with two-step off, the password alone signs in (audited as "password only")', async () => {
    await pool.query('UPDATE users SET two_factor = 0 WHERE email = ?', [ACCOUNTS.student]);
    const { agent, res } = await passwordStep(ACCOUNTS.student);
    expect(res.headers.location).toBe('/dashboard');
    expect((await agent.get('/dashboard')).status).toBe(200);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.login' AND details LIKE 'password only%'")).n)).toBeGreaterThan(0);
  });

  it('a new account always has it on; the column default is on', async () => {
    const [[col]] = await pool.query("SELECT COLUMN_DEFAULT AS d FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'two_factor'");
    expect(String(col.d)).toBe('1');
    expect((await one("SELECT two_factor FROM users WHERE email = 'bea.villanueva@my.cspc.edu.ph'")).two_factor).toBe(1);
  });

  it('My profile can turn it on (never off); the next sign-in then needs the code', async () => {
    await pool.query('UPDATE users SET two_factor = 0 WHERE email = ?', [ACCOUNTS.student]);
    const agent = await login('student');
    expect((await agent.get('/profile')).text).toContain('Two-step sign-in: off');
    expect((await post(agent, '/profile/two-step')).headers.location).toBe('/profile#security');
    expect((await agent.get('/profile')).text).toContain('Two-step sign-in: on');
    expect((await one('SELECT two_factor FROM users WHERE email = ?', [ACCOUNTS.student])).two_factor).toBe(1);
    expect((await passwordStep(ACCOUNTS.student)).res.headers.location).toBe('/login/code');
    expect((await agent.post('/profile/two-step-off').type('form').send({ _csrf: agent.csrf })).status).toBe(404);   // no such route
  });

  it('the superadmin sees who has it; "No code" is offered only to accounts that need a code', async () => {
    await pool.query('UPDATE users SET two_factor = 0 WHERE email = ?', [ACCOUNTS.liza]);
    const liza = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.liza]);
    const page = (await (await login('superadmin')).get('/admin/accounts?q=Ramos')).text;
    expect(page).toContain('two-step off');
    expect(page).not.toContain(`/admin/accounts/${liza.id}/allow-login`);
  });
});

describe('the code never reaches the logs', () => {
  it('no audit row holds a 6-digit code', async () => {
    const [rows] = await pool.query("SELECT details FROM audit_log WHERE details REGEXP '[0-9]{6}'");
    expect(rows.length).toBe(0);
  });

  it('visitors see the normal login page', async () => {
    expect((await request(app).get('/login')).status).toBe(200);
  });
});

// C107: "Stay signed in for 30 days" on the login page, and the superadmin's "Turn off two-step"
describe('C107: stay signed in', () => {
  // Days until the ssc.sid cookie set by this response expires
  function sessionDays(res) {
    const cookie = (res.headers['set-cookie'] || []).find((c) => c.startsWith('ssc.sid='));
    const expires = /Expires=([^;]+)/i.exec(cookie || '');
    return expires ? (new Date(expires[1]).getTime() - Date.now()) / (24 * 60 * 60 * 1000) : null;
  }

  it('the login page offers the checkbox, with a warning for shared computers', async () => {
    const page = (await request(app).get('/login')).text;
    expect(page).toContain('name="remember" value="yes"');
    expect(page).toContain('Stay signed in for 30 days');
    expect(page).toContain('shared or library computer');
  });

  it('unticked: the session lasts 2 hours; ticked: 30 days (password-only account)', async () => {
    await pool.query('UPDATE users SET two_factor = 0 WHERE email = ?', [ACCOUNTS.student]);
    const plain = await passwordStep(ACCOUNTS.student);
    expect(plain.res.headers.location).toBe('/dashboard');
    expect(sessionDays(plain.res)).toBeLessThan(0.1);                       // about 2 hours

    const agent = await visitor();
    const res = await agent.post('/login').type('form')
      .send({ email: ACCOUNTS.student, password: PASSWORD, remember: 'yes', _csrf: agent.csrf });
    expect(res.headers.location).toBe('/dashboard');
    expect(sessionDays(res)).toBeGreaterThan(29);
    // rolling: the next page keeps the 30 days (not back to 2 hours), and the stored session matches
    const next = await agent.get('/dashboard');
    expect(next.status).toBe(200);
    expect(sessionDays(next)).toBeGreaterThan(29);
    const sid = decodeURIComponent(/ssc\.sid=([^;]+)/.exec(next.headers['set-cookie'].find((c) => c.startsWith('ssc.sid=')))[1]);
    const row = await one('SELECT expires FROM sessions WHERE session_id = ?', [sid.slice(2).split('.')[0]]);
    expect((Number(row.expires) - Date.now()) / 86400000).toBeGreaterThan(29);
  });

  it('the choice is kept through the e-mailed code step', async () => {
    await pool.query('UPDATE users SET two_factor = 1 WHERE email = ?', [ACCOUNTS.liza]);
    const agent = await visitor();
    const step1 = await agent.post('/login').type('form')
      .send({ email: ACCOUNTS.liza, password: PASSWORD, remember: 'yes', _csrf: agent.csrf });
    expect(step1.headers.location).toBe('/login/code');
    const res = await enterCode(agent, ACCOUNTS.liza);
    expect(res.headers.location).toBe('/dashboard');
    expect(sessionDays(res)).toBeGreaterThan(29);
  });

  it('a wrong password keeps the tick on the re-shown form', async () => {
    const agent = await visitor();
    const res = await agent.post('/login').type('form')
      .send({ email: ACCOUNTS.comelec, password: 'not-the-password', remember: 'yes', _csrf: agent.csrf });
    expect(res.status).toBe(401);
    expect(res.text).toMatch(/name="remember" value="yes"[^>]*checked/);
  });
});

describe('C107: the superadmin turns two-step off', () => {
  it('a student or the SASO head cannot (403); the superadmin can, and the person is told; audited', async () => {
    await pool.query('UPDATE users SET two_factor = 1, login_bypass_until = NULL WHERE email = ?', [ACCOUNTS.custodian]);
    const target = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.custodian]);
    expect((await post(await login('student'), `/admin/accounts/${target.id}/two-step-off`)).status).toBe(403);
    expect((await post(await login('sasoAdmin'), `/admin/accounts/${target.id}/two-step-off`)).status).toBe(403);

    const admin = await login('superadmin');
    expect((await admin.get('/admin/accounts?q=Ronquillo')).text).toContain(`/admin/accounts/${target.id}/two-step-off`);
    const res = await post(admin, `/admin/accounts/${target.id}/two-step-off`);
    expect(res.status).toBe(303);
    expect((await one('SELECT two_factor FROM users WHERE id = ?', [target.id])).two_factor).toBe(0);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.two_step_off' AND target_id = ?", [target.id])).n)).toBe(1);
    expect(Number((await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'The system administrator turned off two-step%'", [target.id])).n)).toBe(1);
    // the button is gone now that it is off; the password alone signs in
    expect((await admin.get('/admin/accounts?q=Ronquillo')).text).not.toContain(`/admin/accounts/${target.id}/two-step-off`);
    expect((await passwordStep(ACCOUNTS.custodian)).res.headers.location).toBe('/dashboard');
    // a second try changes nothing
    await post(admin, `/admin/accounts/${target.id}/two-step-off`);
    expect(Number((await one("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.two_step_off' AND target_id = ?", [target.id])).n)).toBe(1);
  });

  it('an unknown account is 404; not for your own account', async () => {
    const admin = await login('superadmin');
    expect((await post(admin, '/admin/accounts/999999/two-step-off')).status).toBe(404);
    const me = await one('SELECT id FROM users WHERE email = ?', [ACCOUNTS.superadmin]);
    await pool.query('UPDATE users SET two_factor = 1 WHERE id = ?', [me.id]);
    await post(admin, `/admin/accounts/${me.id}/two-step-off`);
    expect((await one('SELECT two_factor FROM users WHERE id = ?', [me.id])).two_factor).toBe(1);
  });

  it('My profile says the system administrator can turn it off', async () => {
    await pool.query('UPDATE users SET two_factor = 0 WHERE email = ?', [ACCOUNTS.student]);
    expect((await (await login('student')).get('/profile')).text).toContain('Only the system administrator can turn it off again');
  });
});
