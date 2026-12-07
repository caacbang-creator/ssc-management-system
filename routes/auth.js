// Registration, login and logout
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const collegeModel = require('../models/collegeModel');
const auditModel = require('../models/auditModel');
const passwordResetModel = require('../models/passwordResetModel');
const mailer = require('../mailer');
const { loginLimiter, rateLimit } = require('../middleware/security');
const { requireLogin } = require('../middleware/auth');
const deviceModel = require('../models/deviceModel');
const { notify } = require('../notify');
const { passwordProblems } = require('../passwordRules');   // C92 item 5
const { destroyUserSessions } = require('../models/sessionModel');

const { checkRecaptcha } = require('../middleware/recaptcha');   // C73
const googleSignIn = require('../googleSignIn');   // C103

const router = express.Router();

// Compared against when the e-mail is unknown, so every login takes about the same time.
// It is the hash of random bytes made at start-up: no password can ever match it.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@my\.cspc\.edu\.ph$/;
const STUDENT_NO_PATTERN = /^[A-Za-z0-9-]{4,20}$/;

// After login, go back to the page the user was sent away from (FR-SES-01), but only to a
// path on THIS site: '//evil.example' or 'https://...' would be an open redirect.
function safeReturnTo(value) {
  const path = String(value ?? '');
  return /^\/(?!\/)[A-Za-z0-9\/_.?=&%-]*$/.test(path) ? path : '/dashboard';
}

// Already logged in? Login and register pages are not needed.
function redirectIfLoggedIn(req, res, next) {
  if (req.user) {
    return res.redirect('/dashboard');
  }
  next();
}

// ---------- Register ----------
// C105: registering places the student in the council of the department they chose (CCS -> CCS-CSC) as
// PENDING; its Governor confirms they are from that department, which also makes them an SSC member. Nobody asks
// for an officer position or to join a club: those come only by invitation. The councils are listed on the form
// so the student sees which council will confirm them.
async function orgChoices(req, res, next) {
  try {
    res.locals.councils = await organizationModel.listCollegeCouncils();
    res.locals.colleges = collegeModel.COLLEGES;   // C75
    res.locals.yearLevels = collegeModel.YEAR_LEVELS;
    next();
  } catch (err) {
    next(err);
  }
}

router.get('/register', redirectIfLoggedIn, orgChoices, (req, res) => {
  res.render('auth/register', { title: 'Create an account', errors: [], old: {} });
});

// C92 item 6: 30 sign-ups an hour from one address (generous: a whole campus can share one address)
const registerLimit = rateLimit('register', 30, 60);

router.post('/register', redirectIfLoggedIn, registerLimit, orgChoices, async (req, res, next) => {
  try {
    const old = {
      college: String(req.body.college ?? '').trim(),
      program: String(req.body.program ?? '').trim(),
      yearLevel: String(req.body.yearLevel ?? '').trim(),
      section: String(req.body.section ?? '').trim().toUpperCase(),
      studentNo: String(req.body.studentNo ?? '').trim(),
      firstName: String(req.body.firstName ?? '').trim(),
      lastName: String(req.body.lastName ?? '').trim(),
      email: String(req.body.email ?? '').trim().toLowerCase(),
      consent: req.body.consent === 'yes'
    };
    // Passwords are NOT trimmed and NOT sent back to the form
    const password = String(req.body.password ?? '');
    const confirmPassword = String(req.body.confirmPassword ?? '');

    const errors = [];
    const robot = await checkRecaptcha(req);   // C73
    if (robot) errors.push(robot);
    if (old.email.length > 120 || !EMAIL_PATTERN.test(old.email)) {
      errors.push('Use your CSPC student e-mail (ending in @my.cspc.edu.ph).');
    }
    // C92 item 5: length (bcrypt uses only 72 bytes), not common, not their e-mail name or student number
    errors.push(...passwordProblems(password, { email: old.email, studentNo: old.studentNo }));
    if (password !== confirmPassword) {
      errors.push('Passwords do not match.');
    }
    const { errors: shared, joinOrg } = signUpChecks(res, old);
    errors.push(...shared);
    const renderErrors = (list) => res.status(422).render('auth/register', { title: 'Create an account', errors: list, old });
    if (errors.length > 0) return renderErrors(errors);
    await createStudent(req, res, old, await bcrypt.hash(password, 12), joinOrg, renderErrors);
  } catch (err) {
    next(err);
  }
});

// C103: the checks both sign-up forms share (the password form above and "Continue with Google"): student
// number, names, the privacy consent, the school details and the officer position asked for.
// Returns { errors, joinOrg }: joinOrg is the council of the chosen department (never an id from the form).
function signUpChecks(res, old) {
  const errors = [];
  if (!STUDENT_NO_PATTERN.test(old.studentNo)) {
    errors.push('Student number is required (4-20 letters, numbers or hyphens).');
  }
  if (old.firstName === '' || old.firstName.length > 60) {
    errors.push('First name is required (up to 60 characters).');
  }
  if (old.lastName === '' || old.lastName.length > 60) {
    errors.push('Last name is required (up to 60 characters).');
  }
  // RA 10173: the user must be told what is collected and agree before an account exists (FR-PRV-01)
  if (!old.consent) {
    errors.push('Please read the privacy notice and tick the box to agree.');
  }
  errors.push(...collegeModel.validateAcademic(old));   // C75
  // C93: the organization is NOT chosen in the form: it is the council of the department chosen above
  // (no id is trusted from the form)
  const joinOrg = res.locals.councils.find((c) => c.college === old.college) || null;
  return { errors, joinOrg };
}

// C103: creates the student account (both sign-up forms), joins the college council and the SSC (C93e),
// then e-mails the 6-digit code: the account is used only after the right code (C92, two-factor on
// registering). renderErrors(list) shows the form again with a 422.
async function createStudent(req, res, old, passwordHash, joinOrg, renderErrors) {
  const duplicates = await userModel.findDuplicate(old.studentNo, old.email);
  const errors = [];
  if (duplicates.some((u) => u.student_no === old.studentNo)) errors.push('That student number is already registered.');
  if (duplicates.some((u) => u.email === old.email)) errors.push('That e-mail is already registered.');
  if (errors.length > 0) return renderErrors(errors);

  let userId;
  try {
    userId = await userModel.create({
      studentNo: old.studentNo,
      firstName: old.firstName,
      lastName: old.lastName,
      email: old.email,
      passwordHash,
      college: old.college,
      program: old.program,
      yearLevel: Number(old.yearLevel),
      section: old.section
    });
    // C105: a PENDING member of the council until its Governor confirms the department
    if (joinOrg) await orgMemberModel.joinAtSignUp(joinOrg.id, userId, req.app.locals.schoolYearOf());
  } catch (err) {
    // Two sign-ups at the same moment: the UNIQUE key is the final check
    if (err.code === 'ER_DUP_ENTRY') return renderErrors(['That student number or e-mail is already registered.']);
    throw err;
  }

  // C92 item 1: confirm the e-mail now. The same code page as signing in; the first right code proves
  // the mailbox is theirs and logs them in.
  const head = joinOrg ? req.app.locals.positionTitle('president', joinOrg) : '';
  const welcome = joinOrg
    ? `E-mail confirmed. Welcome! The ${head} of ${joinOrg.acronym} will confirm that you are from ${old.college}; then you are a member of ${joinOrg.acronym} and of the SSC.`
    : 'E-mail confirmed. Welcome! Organizations invite their members and officers; invitations appear in your notifications.';
  if (joinOrg) {
    // Tell the council's Governor that someone waits for confirmation
    for (const p of await orgMemberModel.listPresidents([joinOrg.id], req.app.locals.schoolYearOf())) {
      await notify(p.user_id, `${old.firstName} ${old.lastName} (${old.program} ${old.yearLevel}-${old.section}) signed up and waits for you to confirm they are a ${joinOrg.acronym} member.`, '/manage/members');
    }
  }
  const newUser = { id: userId, email: old.email, first_name: old.firstName };
  await startPending(req, newUser, '/dashboard', welcome);
  if (!(await sendCode(req, newUser))) {
    delete req.session.pendingLogin;
    req.session.flash = { type: 'error', message: 'Account created, but we could not e-mail your confirmation code. Log in later to get a new one.' };
    return res.redirect(303, '/login');
  }
  req.session.flash = { type: 'success', message: 'Account created. Enter the code we e-mailed you to confirm your address.' };
  return res.redirect(303, '/login/code');
}

// ---------- Login, step 1 of 2: e-mail and password ----------
// C92: every account signs in in two steps. After the right password, a 6-digit code is e-mailed;
// the person is logged in only after typing it (step 2, /login/code). Until then the session holds only
// "pendingLogin": who is signing in and an HMAC of the code (never the code itself), not userId.
const CODE_MINUTES = 10;          // a code works this long
const MAX_CODE_TRIES = 5;         // wrong codes before the sign-in must start again
const MAX_RESENDS = 3;            // "Send a new code" per sign-in
const RESEND_WAIT_MS = 60 * 1000; // ... at most once a minute
const DEVICE_COOKIE = 'ssc.device';
const DEVICE_PATTERN = /(?:^|;\s*)ssc\.device=([0-9a-f]{64})(?:;|$)/;
const CODE_NOT_SENT = 'We could not e-mail your sign-in code just now. Please try again in a few minutes. '
  + 'If it keeps failing, ask the system administrator to let you sign in once without a code.';

// HMAC with the server's secret: the stored value is useless without the secret, and the user id inside
// it means a code made for one account never works for another
function codeHash(userId, code) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET).update(`${userId}:${code}`).digest('hex');
}

function sameHash(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);   // same time whatever the code
}

// "aisha.mamalinta@my.cspc.edu.ph" -> "ai•••••@my.cspc.edu.ph" (the page confirms where the code went)
function maskEmail(email) {
  const [name, domain] = String(email).split('@');
  return `${name.slice(0, 2)}${'•'.repeat(5)}@${domain}`;
}

// req.session.regenerate() as a promise: a new session id, the old session's data gone
function regenerate(req) {
  return new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
}

// A new session that remembers only who is signing in (and the light/dark choice, C54)
async function startPending(req, user, returnTo, welcome, remember = false) {
  const theme = req.session.theme;
  await regenerate(req);
  if (theme) req.session.theme = theme;
  req.session.introShown = true;   // C82
  req.session.pendingLogin = { userId: user.id, email: user.email, returnTo, welcome, resends: 0, remember };
}

// Makes a code, keeps only its HMAC in the session and e-mails it. Returns false when the mail server
// failed. Without a mail server (demo, tests) the code is printed in the server log; never in production.
async function sendCode(req, user) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  Object.assign(req.session.pendingLogin, {
    codeHash: codeHash(user.id, code), expiresAt: Date.now() + CODE_MINUTES * 60 * 1000, tries: 0, sentAt: Date.now()
  });
  const sent = await mailer.send(user.email, `Your DAGITAB sign-in code: ${code}`, [
    `Hi ${user.first_name},`,
    `Your sign-in code is ${code}. It works for ${CODE_MINUTES} minutes and only once. Never share it with anyone, not even SASO staff.`,
    'If you did not try to sign in, someone knows your password. Change it now with "Forgot your password?" on the login page.'
  ]);
  if (!mailer.configured && process.env.NODE_ENV !== 'production') {
    console.log(`[dev] sign-in code for ${user.email}: ${code}`);
  }
  await auditModel.record(req, 'auth.code_sent', { targetType: 'user', targetId: user.id });
  // Without a mail server the code only reaches the server log, which is fine on your own computer but
  // NOT online: in production that counts as "not sent", so the page says so instead of waiting for a
  // code that will never come.
  return sent || (!mailer.configured && process.env.NODE_ENV !== 'production');
}

// Step 2 done (or skipped by the administrator): the person is now logged in
// C107: remember = "Stay signed in for 30 days" was ticked
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
async function completeLogin(req, res, user, returnTo, message, remember = false) {
  const theme = req.session.theme;
  const deviceMatch = DEVICE_PATTERN.exec(req.headers.cookie || '');
  const deviceId = deviceMatch ? deviceMatch[1] : crypto.randomBytes(32).toString('hex');
  // New session id again: the one used during step 2 is thrown away (session fixation)
  await regenerate(req);
  req.session.userId = user.id;
  // C107: a longer life for THIS session only. The cookie and the stored session both get 30 days;
  // rolling (app.js) keeps counting from the last request, so 30 days without a visit signs out.
  if (remember) req.session.cookie.maxAge = REMEMBER_MS;
  if (theme) req.session.theme = theme;   // a display preference only, not a secret
  req.session.introShown = true;          // C82: the DAGITAB intro does not play again after logging in
  req.session.passwordConfirmedAt = Date.now();   // C92 item 3: signing in counts as entering the password
  req.session.flash = { type: 'success', message };
  // C98: the first login of an account opens the DAGITAB story page; its "Go to Home" button leads on
  if (await userModel.markWelcomed(user.id)) returnTo = '/welcome';
  await auditModel.record({ user, ip: req.ip }, 'auth.login', {
    targetType: 'user', targetId: user.id, details: user.two_factor ? null : 'password only (two-step off)'
  });
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' };
  // A marker only (no id, no secret): if it is still here when the session is gone, the
  // session timed out and the login page can say so (FR-SES-01). Removed at logout.
  res.cookie('ssc.seen', '1', { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
  // C92 item 2: this browser's random id (one year). Only its hash is stored, in user_devices.
  res.cookie(DEVICE_COOKIE, deviceId, { ...cookieOptions, maxAge: 365 * 24 * 60 * 60 * 1000 });
  const device = await deviceModel.recordSignIn(user.id, deviceId, req.get('User-Agent'));
  if (device.isNew && !device.isFirst) {
    await auditModel.record({ user, ip: req.ip }, 'auth.new_device', { targetType: 'user', targetId: user.id, details: device.label });
    await notify(user.id, `New sign-in to your account from ${device.label}.`, '/profile#security', [
      `When: ${new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}.`,
      'If this was you, there is nothing to do.',
      'If it was not you: change your password now, then press "Log out of all other devices" on My profile.'
    ]);
  }
  res.redirect(303, returnTo);
}

router.get('/login', redirectIfLoggedIn, (req, res) => {
  res.render('auth/login', { title: 'Log in', errors: [], old: {} });
});

router.post('/login', redirectIfLoggedIn, async (req, res, next) => {
  try {
    // C107: "Stay signed in for 30 days" (a checkbox; anything but "yes" means no)
    const old = { email: String(req.body.email ?? '').trim().toLowerCase(), remember: req.body.remember === 'yes' };
    const password = String(req.body.password ?? '');

    if (old.email === '' || password === '') {
      return res.status(422).render('auth/login', {
        title: 'Log in',
        errors: ['Enter your e-mail and password.'],
        old
      });
    }

    // Too many wrong tries (W12): refuse before even checking the password
    const waitMinutes = loginLimiter.blockedMinutes(req, old.email);
    if (waitMinutes > 0) {
      await auditModel.record(req, 'auth.login_blocked');
      return res.status(429).render('auth/login', {
        title: 'Log in',
        errors: [`Too many tries. Please wait ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'} and try again.`],
        old
      });
    }

    // C73: "I'm not a robot" (only when the keys are set)
    const robot = await checkRecaptcha(req);
    if (robot) return res.status(422).render('auth/login', { title: 'Log in', errors: [robot], old });

    const user = await userModel.findByEmailForLogin(old.email);
    // bcrypt runs even when the e-mail does not exist, so the answer takes the same time
    // and its speed does not tell anyone which e-mails are registered
    const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

    // Same message for "no such e-mail", "wrong password" and "locked account", so the page
    // never tells anyone which e-mails exist (account enumeration)
    if (!user || !passwordOk || !user.is_active) {
      loginLimiter.fail(req, old.email);
      // The e-mail typed is not logged (it may be someone's password typed in the wrong box)
      await auditModel.record(req, 'auth.login_failed', { targetType: user ? 'user' : null, targetId: user ? user.id : null });
      return res.status(401).render('auth/login', {
        title: 'Log in',
        errors: ['Incorrect e-mail or password.'],
        old
      });
    }

    // regenerate() empties the session, so the page to return to is read first
    const returnTo = safeReturnTo(req.session.returnTo);

    // C92a: this account signs in with the password only (a demo account; new accounts always need the code)
    if (!user.two_factor) {
      loginLimiter.succeed(req, old.email);
      return await completeLogin(req, res, user, returnTo, 'You are now logged in.', old.remember);
    }

    // C92: the administrator allowed this account ONE sign-in without the code (e-mail was failing).
    // useLoginBypass() clears it in the same UPDATE, so it works once.
    if (user.can_skip_code && (await userModel.useLoginBypass(user.id)) === 1) {
      loginLimiter.succeed(req, old.email);
      await auditModel.record({ user, ip: req.ip }, 'auth.code_skipped', { targetType: 'user', targetId: user.id });
      return await completeLogin(req, res, user, returnTo, 'You are now logged in (without a code this once).', old.remember);
    }

    await startPending(req, user, returnTo, 'You are now logged in.', old.remember);
    if (!(await sendCode(req, user))) {
      delete req.session.pendingLogin;
      await auditModel.record(req, 'auth.code_not_sent', { targetType: 'user', targetId: user.id });
      return res.status(503).render('auth/login', { title: 'Log in', errors: [CODE_NOT_SENT], old });
    }
    res.redirect(303, '/login/code');
  } catch (err) {
    next(err);
  }
});

// ---------- C103: "Continue with Google" ----------
// Login and registration through CSPC's Google accounts (googleSignIn.js explains the protocol). Strict:
// only a verified @my.cspc.edu.ph account of CSPC's Google Workspace. An existing account is signed in
// (Google has proven the person owns the mailbox); a NEW account fills in its school details, then must
// still enter the 6-digit code DAGITAB e-mails (two-factor on registering, as with the password form).
const GOOGLE_MINUTES = 10;   // how long a started Google sign-in, or its unfinished sign-up form, is kept

function googleError(req, res, message, to = '/login') {
  req.session.flash = { type: 'error', message };
  return res.redirect(303, to);
}

// Step 1: off to Google's own sign-in page, with a fresh random state and nonce kept in the session
router.get('/auth/google', redirectIfLoggedIn, (req, res) => {
  if (!googleSignIn.configured()) return googleError(req, res, 'Signing in with Google is not available yet. Use your e-mail and password.');
  const state = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  req.session.googleAuth = { state, nonce, startedAt: Date.now() };
  res.redirect(302, googleSignIn.authUrl(state, nonce));
});

// Step 2: Google sends the person back here with a one-time code
router.get('/auth/google/callback', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const started = req.session.googleAuth;
    delete req.session.googleAuth;   // one attempt per state: a replayed callback finds nothing
    const fresh = started && Date.now() - started.startedAt < GOOGLE_MINUTES * 60 * 1000;
    // DEFENSE NOTE: the state must be the one THIS browser was given in step 1. Otherwise someone could
    // send a victim a callback link with the attacker's own code and sign them in as the attacker.
    if (!fresh || !sameHash(String(req.query.state ?? ''), started.state)) {
      return googleError(req, res, 'That Google sign-in expired or did not start here. Please try again.');
    }
    if (req.query.error) return googleError(req, res, 'Google sign-in was cancelled.');

    const result = await googleSignIn.finish(String(req.query.code ?? ''), started.nonce);
    if (!result.ok) {
      await auditModel.record(req, 'auth.google_refused', { details: result.reason });
      return googleError(req, res, result.reason === 'domain'
        ? 'Use your CSPC student Google account (ending in @my.cspc.edu.ph).'
        : 'Google sign-in did not work. Please try again, or use your e-mail and password.');
    }

    const user = await userModel.findByEmailForLogin(result.email);
    if (user) {
      if (!user.is_active) {
        await auditModel.record(req, 'auth.login_failed', { targetType: 'user', targetId: user.id, details: 'Google, locked account' });
        return googleError(req, res, 'This account cannot sign in now. Please contact SASO.');
      }
      const returnTo = safeReturnTo(req.session.returnTo);
      await auditModel.record({ user, ip: req.ip }, 'auth.google_login', { targetType: 'user', targetId: user.id });
      return await completeLogin(req, res, user, returnTo, 'You are now logged in with Google.');
    }

    // A new student: Google's verified e-mail and names wait in the session while they fill in the rest
    req.session.googleSignup = { email: result.email, firstName: result.firstName, lastName: result.lastName, startedAt: Date.now() };
    res.redirect(303, '/register/google');
  } catch (err) {
    next(err);
  }
});

// The sign-up form after Google: the e-mail is Google's (shown, never a form field), names are filled in
function googleSignup(req) {
  const g = req.session.googleSignup;
  return g && Date.now() - g.startedAt < GOOGLE_MINUTES * 60 * 1000 ? g : null;
}

function renderGoogleSignup(res, status, google, old, errors) {
  return res.status(status).render('auth/register-google', { title: 'Finish creating your account', google, old, errors });
}

router.get('/register/google', redirectIfLoggedIn, orgChoices, (req, res) => {
  const google = googleSignup(req);
  if (!google) return googleError(req, res, 'Please start again with "Continue with Google".', '/register');
  renderGoogleSignup(res, 200, google, { firstName: google.firstName, lastName: google.lastName }, []);
});

router.post('/register/google', redirectIfLoggedIn, registerLimit, orgChoices, async (req, res, next) => {
  try {
    const google = googleSignup(req);
    if (!google) return googleError(req, res, 'Please start again with "Continue with Google".', '/register');
    const old = {
      college: String(req.body.college ?? '').trim(),
      program: String(req.body.program ?? '').trim(),
      yearLevel: String(req.body.yearLevel ?? '').trim(),
      section: String(req.body.section ?? '').trim().toUpperCase(),
      studentNo: String(req.body.studentNo ?? '').trim(),
      firstName: String(req.body.firstName ?? '').trim(),
      lastName: String(req.body.lastName ?? '').trim(),
      email: google.email,   // from Google, never from the form
      consent: req.body.consent === 'yes'
    };
    const { errors, joinOrg } = signUpChecks(res, old);
    const renderErrors = (list) => renderGoogleSignup(res, 422, google, old, list);
    if (errors.length > 0) return renderErrors(errors);
    // No password is chosen: the account signs in with Google. Its stored hash is of random bytes nobody
    // knows; "Forgot your password?" can set a real one later.
    const unusableHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    await createStudent(req, res, old, unusableHash, joinOrg, renderErrors);
  } catch (err) {
    next(err);
  }
});

// ---------- Login, step 2 of 2: the e-mailed code ----------
function renderCode(req, res, status, errors) {
  const p = req.session.pendingLogin;
  return res.status(status).render('auth/code', {
    title: 'Enter your sign-in code',
    errors,
    maskedEmail: maskEmail(p.email),
    minutes: CODE_MINUTES,
    canResend: p.resends < MAX_RESENDS,
    isNewAccount: p.welcome !== 'You are now logged in.'
  });
}

// No sign-in waiting (or it ran out): back to step 1 with a message
function startAgain(req, res, message) {
  delete req.session.pendingLogin;
  req.session.flash = { type: 'error', message };
  return res.redirect(303, '/login');
}

router.get('/login/code', redirectIfLoggedIn, (req, res) => {
  if (!req.session.pendingLogin) return res.redirect('/login');
  renderCode(req, res, 200, []);
});

router.post('/login/code', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const p = req.session.pendingLogin;
    if (!p) return startAgain(req, res, 'Please log in first.');
    if (Date.now() > p.expiresAt) return startAgain(req, res, 'That code has expired. Please log in again to get a new one.');
    const code = String(req.body.code ?? '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) return renderCode(req, res, 422, ['Enter the 6-digit code from the e-mail.']);

    if (!sameHash(codeHash(p.userId, code), p.codeHash)) {
      p.tries += 1;
      // Each wrong code also counts toward the login limit, so a stolen password cannot be used to guess
      // codes again and again
      loginLimiter.fail(req, p.email);
      await auditModel.record(req, 'auth.code_failed', { targetType: 'user', targetId: p.userId });
      if (p.tries >= MAX_CODE_TRIES || loginLimiter.blockedMinutes(req, p.email) > 0) {
        return startAgain(req, res, 'Too many wrong codes. Please log in again.');
      }
      const left = MAX_CODE_TRIES - p.tries;
      return renderCode(req, res, 422, [`That code is not correct. ${left} ${left === 1 ? 'try' : 'tries'} left.`]);
    }

    const user = await userModel.findForLogin(p.userId);
    if (!user || !user.is_active) return startAgain(req, res, 'Please log in again.');
    await userModel.markEmailVerified(user.id);   // C92 item 1: the mailbox is theirs
    loginLimiter.succeed(req, p.email);
    await completeLogin(req, res, user, p.returnTo, p.welcome, p.remember === true);
  } catch (err) {
    next(err);
  }
});

router.post('/login/code/resend', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const p = req.session.pendingLogin;
    if (!p) return startAgain(req, res, 'Please log in first.');
    if (p.resends >= MAX_RESENDS) {
      return startAgain(req, res, 'You asked for a new code too many times. Please log in again.');
    }
    if (Date.now() - p.sentAt < RESEND_WAIT_MS) {
      req.session.flash = { type: 'error', message: 'Please wait a minute before asking for a new code. Check your spam folder too.' };
      return res.redirect(303, '/login/code');
    }
    const user = await userModel.findForLogin(p.userId);
    if (!user || !user.is_active) return startAgain(req, res, 'Please log in again.');
    p.resends += 1;
    const sent = await sendCode(req, user);
    req.session.flash = sent
      ? { type: 'success', message: 'A new code was sent. The old code no longer works.' }
      : { type: 'error', message: CODE_NOT_SENT };
    res.redirect(303, '/login/code');
  } catch (err) {
    next(err);
  }
});

// "Use a different account": forget the sign-in that was waiting
router.post('/login/cancel', (req, res) => {
  delete req.session.pendingLogin;
  res.redirect(303, '/login');
});

// ---------- Enter your password again (C92 item 3) ----------
// middleware/auth.js requireRecentPassword sends people here before a sensitive page or action when the
// password was last entered more than 15 minutes ago. "next" goes back to that page (a path of this site only).
function renderConfirm(res, status, nextUrl, errors) {
  return res.status(status).render('auth/confirm-password', { title: 'Enter your password again', nextUrl, errors });
}

router.get('/confirm-password', requireLogin, (req, res) => {
  renderConfirm(res, 200, safeReturnTo(req.query.next), []);
});

router.post('/confirm-password', requireLogin, async (req, res, next) => {
  try {
    const nextUrl = safeReturnTo(req.body.next);
    // Guessing counts toward the same limit as the login page
    if (loginLimiter.blockedMinutes(req, req.user.email) > 0) {
      return renderConfirm(res, 429, nextUrl, ['Too many wrong tries. Please wait a few minutes and try again.']);
    }
    const hash = await userModel.findPasswordHash(req.user.id);
    if (!hash || !(await bcrypt.compare(String(req.body.password ?? ''), hash))) {
      loginLimiter.fail(req, req.user.email);
      await auditModel.record(req, 'auth.confirm_failed', { targetType: 'user', targetId: req.user.id });
      return renderConfirm(res, 422, nextUrl, ['That password is not correct.']);
    }
    req.session.passwordConfirmedAt = Date.now();
    res.redirect(303, nextUrl);
  } catch (err) {
    next(err);
  }
});

// ---------- Logout (POST, because it changes state) ----------
router.post('/logout', async (req, res, next) => {
  if (req.user) {
    try {
      await auditModel.record(req, 'auth.logout', { targetType: 'user', targetId: req.user.id });
    } catch (err) {
      return next(err);
    }
  }
  // regenerate() destroys the old session (userId, CSRF token, everything) and starts an empty one.
  // Only the light/dark choice (C54) is carried over, so the page does not change colour on logout.
  const theme = req.session.theme;
  req.session.regenerate((err) => {
    if (err) return next(err);
    if (theme) req.session.theme = theme;
    req.session.introShown = true;   // C82: no intro again right after logging out
    res.clearCookie('ssc.seen');   // logged out on purpose: no "session expired" message later
    req.session.flash = { type: 'success', message: 'You have been logged out.' };
    res.redirect(303, '/');
  });
});

// ---------- Forgot password (FR-ACC-02) ----------
// The page ALWAYS says the same thing, whether or not the e-mail has an account (no account
// enumeration). The link carries a random code; only its SHA-256 hash is stored.
const RESET_SENT = 'If that e-mail has an account, a link to choose a new password was sent to it. The link works for 30 minutes.';
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

router.get('/forgot-password', redirectIfLoggedIn, (req, res) => {
  res.render('auth/forgot', { title: 'Forgot password', errors: [], old: {}, sent: false });
});

router.post('/forgot-password', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const old = { email: String(req.body.email ?? '').trim().toLowerCase() };
    if (old.email === '' || old.email.length > 120) {
      return res.status(422).render('auth/forgot', { title: 'Forgot password', errors: ['Enter your e-mail.'], old, sent: false });
    }
    const robot = await checkRecaptcha(req);   // C73
    if (robot) {
      return res.status(422).render('auth/forgot', { title: 'Forgot password', errors: [robot], old, sent: false });
    }
    // Shares the login limit, so the page cannot be used to flood someone's mailbox
    const key = `reset:${old.email}`;
    if (loginLimiter.blockedMinutes(req, key) > 0) {
      return res.status(429).render('auth/forgot', { title: 'Forgot password', errors: ['Too many requests. Please wait a few minutes.'], old, sent: false });
    }
    loginLimiter.fail(req, key);

    const user = await userModel.findByEmailForLogin(old.email);
    if (user && user.is_active) {
      const token = crypto.randomBytes(32).toString('hex');
      await passwordResetModel.create(user.id, sha256(token));
      await auditModel.record(req, 'auth.reset_requested', { targetType: 'user', targetId: user.id });
      const link = `/reset-password/${token}`;
      mailer.notify(old.email, 'Choose a new password', [
        'Someone (hopefully you) asked to reset the password of this account.',
        `Open the link below within ${passwordResetModel.VALID_MINUTES} minutes. If it was not you, ignore this e-mail.`
      ], link);
      // On your own computer without a mail server, the link is shown in the server log so the
      // feature can be tried. Never in production: there it only travels by e-mail.
      if (!mailer.configured && process.env.NODE_ENV !== 'production') {
        console.log(`[dev] password reset link for ${old.email}: ${link}`);
      }
    }
    res.render('auth/forgot', { title: 'Forgot password', errors: [], old: {}, sent: true, message: RESET_SENT });
  } catch (err) {
    next(err);
  }
});

// The code must be 64 hex characters; anything else is the same "expired" page (no detail given)
async function findReset(token) {
  return /^[0-9a-f]{64}$/.test(token) ? passwordResetModel.findValid(sha256(token)) : null;
}

function renderReset(res, status, token, errors) {
  return res.status(status).render('auth/reset', { title: 'Choose a new password', token, errors });
}

router.get('/reset-password/:token', redirectIfLoggedIn, async (req, res, next) => {
  try {
    if (!(await findReset(req.params.token))) return res.status(410).render('auth/reset-expired', { title: 'Link expired' });
    renderReset(res, 200, req.params.token, []);
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password/:token', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const { token } = req.params;
    const reset = await findReset(token);
    if (!reset) return res.status(410).render('auth/reset-expired', { title: 'Link expired' });
    const password = String(req.body.password ?? '');
    const owner = await userModel.findAnyById(reset.user_id);
    const errors = passwordProblems(password, { email: owner && owner.email, studentNo: owner && owner.student_no });
    if (password !== String(req.body.confirmPassword ?? '')) errors.push('The two passwords do not match.');
    if (errors.length > 0) return renderReset(res, 422, token, errors);

    const userId = await passwordResetModel.resetPassword(sha256(token), await bcrypt.hash(password, 12));
    if (!userId) return res.status(410).render('auth/reset-expired', { title: 'Link expired' });
    // Whoever may have been logged in with the old password is logged out everywhere
    await destroyUserSessions(userId);
    await auditModel.record({ user: { id: userId }, ip: req.ip }, 'auth.reset_done', { targetType: 'user', targetId: userId });
    req.session.flash = { type: 'success', message: 'Password changed. Log in with your new password.' };
    res.redirect(303, '/login');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
