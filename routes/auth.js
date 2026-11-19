// Registration, login and logout
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { loginLimiter } = require('../middleware/security');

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
router.get('/register', redirectIfLoggedIn, (req, res) => {
  res.render('auth/register', { title: 'Create an account', errors: [], old: {} });
});

router.post('/register', redirectIfLoggedIn, async (req, res, next) => {
  try {
    const old = {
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
      await userModel.create({
        studentNo: old.studentNo,
        firstName: old.firstName,
        lastName: old.lastName,
        email: old.email,
        passwordHash
      });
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
      message: 'Account created. You can log in now, then join your organizations from the Organizations page.'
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
    // so the page to return to is read first.
    const returnTo = safeReturnTo(req.session.returnTo);
    req.session.regenerate(async (err) => {
      if (err) return next(err);
      try {
        req.session.userId = user.id;
        req.session.flash = { type: 'success', message: 'You are now logged in.' };
        await auditModel.record({ user, ip: req.ip }, 'auth.login', { targetType: 'user', targetId: user.id });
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
  // regenerate() destroys the old session (userId, CSRF token, everything) and starts an empty one
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.flash = { type: 'success', message: 'You have been logged out.' };
    res.redirect(303, '/');
  });
});

module.exports = router;
