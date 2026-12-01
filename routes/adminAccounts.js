// Superadmin: office accounts and account locks (C32, FR-SU-01..05), and the full audit log.
// Mounted in app.js with requireRole('superadmin'). The superadmin manages ACCOUNTS only; there is
// no route here that reads or changes an organization's records (separation of duties).
const express = require('express');
const bcrypt = require('bcrypt');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { destroyUserSessions } = require('../models/sessionModel');

const router = express.Router();
const OFFICE_ROLES = ['saso_moderator', 'saso_admin', 'superadmin'];
// Office accounts use the CSPC staff domain (students use @my.cspc.edu.ph, C10)
const STAFF_EMAIL_PATTERN = /^[a-z0-9._%+-]+@cspc\.edu\.ph$/;
const PAGE_SIZE = 50;

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

const STUDENT_LIST_SIZE = 100;

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/accounts', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim().slice(0, 80);
    const staff = await userModel.listStaff();
    // C79: without a search, the newest student accounts are listed, each with its Lock button
    const results = q ? await userModel.search(q) : await userModel.listStudents(STUDENT_LIST_SIZE);
    res.render('admin/accounts', { title: 'Accounts', staff, results, q, roles: OFFICE_ROLES, listSize: STUDENT_LIST_SIZE });
  } catch (err) {
    next(err);
  }
});

function renderNew(res, status, old, errors) {
  return res.status(status).render('admin/new-account', { title: 'New office account', old, errors, roles: OFFICE_ROLES });
}

router.get('/accounts/new', (req, res) => renderNew(res, 200, {}, []));

router.post('/accounts', async (req, res, next) => {
  try {
    const old = {
      firstName: String(req.body.firstName ?? '').trim(),
      lastName: String(req.body.lastName ?? '').trim(),
      email: String(req.body.email ?? '').trim().toLowerCase(),
      role: String(req.body.role ?? '').trim()
    };
    const password = String(req.body.password ?? '');
    const confirmPassword = String(req.body.confirmPassword ?? '');
    const errors = [];
    if (old.firstName === '' || old.firstName.length > 60) errors.push('First name is required (up to 60 characters).');
    if (old.lastName === '' || old.lastName.length > 60) errors.push('Last name is required (up to 60 characters).');
    if (old.email.length > 120 || !STAFF_EMAIL_PATTERN.test(old.email)) errors.push('Use a CSPC staff e-mail ending in @cspc.edu.ph.');
    if (!OFFICE_ROLES.includes(old.role)) errors.push('Choose a role from the list.');
    if (password.length < 8 || password.length > 72) errors.push('The first password must be 8 to 72 characters.');
    if (password !== confirmPassword) errors.push('The two passwords do not match.');
    if (errors.length === 0 && await userModel.emailExists(old.email)) errors.push('An account with this e-mail already exists.');
    if (errors.length > 0) return renderNew(res, 422, old, errors);

    const passwordHash = await bcrypt.hash(password, 12);
    const id = await userModel.createStaff({ ...old, passwordHash });
    // The password is never written to the log; only who created which account
    await auditModel.record(req, 'account.create', { targetType: 'user', targetId: id, details: old.role });
    req.session.flash = { type: 'success', message: `Account created for ${old.firstName} ${old.lastName}. Give them the first password in person.` };
    res.redirect(303, '/admin/accounts');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      req.session.flash = { type: 'error', message: 'An account with this e-mail already exists.' };
      return res.redirect(303, '/admin/accounts');
    }
    next(err);
  }
});

router.post('/accounts/:id/role', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const role = String(req.body.role ?? '').trim();
    const target = id ? await userModel.findAnyById(id) : null;
    if (!target) return notFound(res);
    if (!OFFICE_ROLES.includes(role)) {
      req.session.flash = { type: 'error', message: 'Choose a role from the list.' };
      return res.redirect(303, '/admin/accounts');
    }
    if (target.id === req.user.id) {
      req.session.flash = { type: 'error', message: 'You cannot change your own role. Ask another administrator.' };
      return res.redirect(303, '/admin/accounts');
    }
    const changed = await userModel.setStaffRole(id, role);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Not changed: student accounts keep the student role, and the last superadmin must stay.' };
      return res.redirect(303, '/admin/accounts');
    }
    await auditModel.record(req, 'account.role', { targetType: 'user', targetId: id, details: `${target.role} -> ${role}` });
    req.session.flash = { type: 'success', message: `${target.first_name} ${target.last_name} is now: ${req.app.locals.roleLabels[role]}.` };
    res.redirect(303, '/admin/accounts');
  } catch (err) {
    next(err);
  }
});

// Lock / unlock any account. A locked user is logged out on their next request (loadUser).
async function setActive(req, res, next, active) {
  try {
    const id = parseId(req.params.id);
    const target = id ? await userModel.findAnyById(id) : null;
    if (!target) return notFound(res);
    if (target.id === req.user.id) {
      req.session.flash = { type: 'error', message: 'You cannot lock your own account.' };
      return res.redirect(303, '/admin/accounts');
    }
    const changed = await userModel.setActive(id, active);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Not changed: the last active superadmin cannot be locked.' };
      return res.redirect(303, '/admin/accounts');
    }
    await auditModel.record(req, active ? 'account.unlock' : 'account.lock', { targetType: 'user', targetId: id });
    // A locked person is logged out on every device at once, not only on their next click
    if (!active) await destroyUserSessions(id);
    req.session.flash = { type: 'success', message: `${target.first_name} ${target.last_name}'s account is ${active ? 'unlocked' : 'locked'}.` };
    const back = String(req.body.q ?? '').trim().slice(0, 80);
    res.redirect(303, back ? `/admin/accounts?q=${encodeURIComponent(back)}` : '/admin/accounts');
  } catch (err) {
    next(err);
  }
}

router.post('/accounts/:id/lock', (req, res, next) => setActive(req, res, next, false));
router.post('/accounts/:id/unlock', (req, res, next) => setActive(req, res, next, true));

router.get('/audit', async (req, res, next) => {
  try {
    const page = /^[1-9]\d{0,4}$/.test(req.query.page) ? Number(req.query.page) : 1;
    const { rows, hasNext } = await auditModel.list('', page, PAGE_SIZE);
    res.render('audit/index', { title: 'Audit log', rows, page, hasNext, base: '/admin/audit' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
