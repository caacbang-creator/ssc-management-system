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
const { loginLimiter } = require('../middleware/security');
const { destroyUserSessions } = require('../models/sessionModel');

const { checkRecaptcha } = require('../middleware/recaptcha');   // C73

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
// C74: the registration form can also send one join request (member or officer position).
// The organizations for its drop-down are given to the form on every render.
async function orgChoices(req, res, next) {
  try {
    res.locals.orgChoices = await organizationModel.listPublicNames();
    res.locals.officerChoices = ['vp_internal', 'secretary', 'treasurer', 'auditor', 'pro'];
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

router.post('/register', redirectIfLoggedIn, orgChoices, async (req, res, next) => {
  try {
    const old = {
      orgId: String(req.body.orgId ?? '').trim(),
      joinAs: String(req.body.joinAs ?? '').trim() || 'member',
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
    if (!STUDENT_NO_PATTERN.test(old.studentNo)) {
      errors.push('Student number is required (4-20 letters, numbers or hyphens).');
    }
    if (old.firstName === '' || old.firstName.length > 60) {
      errors.push('First name is required (up to 60 characters).');
    }
    if (old.lastName === '' || old.lastName.length > 60) {
      errors.push('Last name is required (up to 60 characters).');
    }
    if (old.email.length > 120 || !EMAIL_PATTERN.test(old.email)) {
      errors.push('Use your CSPC student e-mail (ending in @my.cspc.edu.ph).');
    }
    // bcrypt only uses the first 72 bytes, so longer passwords are refused
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      errors.push('Password must be 8 to 72 characters.');
    }
    if (password !== confirmPassword) {
      errors.push('Passwords do not match.');
    }
    // RA 10173: the user must be told what is collected and agree before an account exists (FR-PRV-01)
    if (!old.consent) {
      errors.push('Please read the privacy notice and tick the box to agree.');
    }
    errors.push(...collegeModel.validateAcademic(old));   // C75
    // C74: optional organization. Only one the public can see and not suspended; the position must be
    // one that organization has (allow-list, never 'president'). Never trust the ids in the form.
    let joinOrg = null;
    if (old.orgId !== '') {
      joinOrg = /^[1-9]\d*$/.test(old.orgId) ? await organizationModel.findPublicById(Number(old.orgId)) : null;
      if (!joinOrg || joinOrg.status === 'suspended') {
        errors.push('Choose an organization from the list, or "None for now".');
        joinOrg = null;
      } else if (collegeModel.isCollege(old.college) && collegeModel.joinRefusal(joinOrg, { college: old.college })) {
        errors.push(collegeModel.joinRefusal(joinOrg, { college: old.college }));   // C75
      } else if (old.joinAs !== 'member' && !orgMemberModel.requestablePositions(joinOrg.id).includes(old.joinAs)) {
        errors.push('Choose a position from the list.');
      }
    } else if (old.joinAs !== 'member') {
      errors.push('Choose the organization you want to be an officer of.');
    }

    if (errors.length === 0) {
      const duplicates = await userModel.findDuplicate(old.studentNo, old.email);
      if (duplicates.some((u) => u.student_no === old.studentNo)) {
        errors.push('That student number is already registered.');
      }
      if (duplicates.some((u) => u.email === old.email)) {
        errors.push('That e-mail is already registered.');
      }
    }

    if (errors.length > 0) {
      return res.status(422).render('auth/register', { title: 'Create an account', errors, old });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const userId = await userModel.create({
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
      // C74: the join request waits for that organization's President (or Governor)
      if (joinOrg) {
        await orgMemberModel.requestJoin(joinOrg.id, userId, req.app.locals.schoolYearOf(), old.joinAs === 'member' ? null : old.joinAs);
      }
    } catch (err) {
      // Two sign-ups at the same moment: the UNIQUE key is the final check
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(422).render('auth/register', {
          title: 'Create an account',
          errors: ['That student number or e-mail is already registered.'],
          old
        });
      }
      throw err;
    }

    req.session.flash = {
      type: 'success',
      message: joinOrg
        ? `Account created. You can log in now. Your request to join ${joinOrg.acronym} waits for its ${req.app.locals.positionTitle('president', joinOrg)}; until then you use the system as a student.`
        : 'Account created. You can log in now, then join your organizations from the Organizations page.'
    };
    res.redirect(303, '/login');
  } catch (err) {
    next(err);
  }
});

// ---------- Login ----------
router.get('/login', redirectIfLoggedIn, (req, res) => {
  res.render('auth/login', { title: 'Log in', errors: [], old: {} });
});

router.post('/login', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const old = { email: String(req.body.email ?? '').trim().toLowerCase() };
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
    loginLimiter.succeed(req, old.email);

    // New session id on login prevents session fixation. regenerate() empties the session,
    // so the page to return to (and the light/dark choice, C54) is read first.
    const returnTo = safeReturnTo(req.session.returnTo);
    const theme = req.session.theme;
    req.session.regenerate(async (err) => {
      if (err) return next(err);
      try {
        req.session.userId = user.id;
        if (theme) req.session.theme = theme;   // a display preference only, not a secret
        req.session.introShown = true;          // C82: the DAGITAB intro does not play again after logging in
        req.session.flash = { type: 'success', message: 'You are now logged in.' };
        await auditModel.record({ user, ip: req.ip }, 'auth.login', { targetType: 'user', targetId: user.id });
        // A marker only (no id, no secret): if it is still here when the session is gone, the
        // session timed out and the login page can say so (FR-SES-01). Removed at logout.
        res.cookie('ssc.seen', '1', {
          httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 24 * 60 * 60 * 1000
        });
        res.redirect(303, returnTo);
      } catch (auditErr) {
        next(auditErr);
      }
    });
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
    if (!(await findReset(token))) return res.status(410).render('auth/reset-expired', { title: 'Link expired' });
    const password = String(req.body.password ?? '');
    const errors = [];
    if (password.length < 8 || password.length > 72) errors.push('The new password must be 8 to 72 characters.');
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
