// Superadmin: office accounts and account locks (C32, FR-SU-01..05), and the full audit log.
// Mounted in app.js with requireRole('superadmin'). The superadmin manages ACCOUNTS only; there is
// no route here that reads or changes an organization's records (separation of duties).
const express = require('express');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { schoolYearOf } = require('../models/orgMemberModel');
const userModel = require('../models/userModel');
const { notify } = require('../notify');
const auditModel = require('../models/auditModel');
const collegeModel = require('../models/collegeModel');
const { schoolDetailsFrom, saveSchoolDetails } = require('./sasoStudents');   // C106: the same rules as SASO
const { destroyUserSessions, countByUser } = require('../models/sessionModel');
const { passwordProblems } = require('../passwordRules');   // C92 item 5

const router = express.Router();
const OFFICE_ROLES = ['saso_moderator', 'saso_admin', 'superadmin'];
// Office accounts use a CSPC e-mail: the staff domain or, since C100, a student-domain address too (a student
// assistant, or an officer who became SASO staff). Students always use @my.cspc.edu.ph (C10).
const STAFF_EMAIL_PATTERN = /^[a-z0-9._%+-]+@(my\.)?cspc\.edu\.ph$/;
const STUDENT_EMAIL_PATTERN = /^[a-z0-9._%+-]+@my\.cspc\.edu\.ph$/;
const STUDENT_NO_PATTERN = /^[A-Za-z0-9-]{4,20}$/;   // the same rule as registration (routes/auth.js)
const PAGE_SIZE = 50;

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

const STUDENT_LIST_SIZE = 100;
const BYPASS_MINUTES = 30;   // C92: how long a "sign in once without a code" allowance lasts

// An account the superadmin can act on: it exists and was not deleted (C102). A deleted one is a 404.
async function findTarget(id) {
  const target = id ? await userModel.findAnyById(id) : null;
  return target && !target.deleted_at ? target : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/accounts', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim().slice(0, 80);
    const staff = await userModel.listStaff();
    // C79: without a search, the newest student accounts are listed, each with its Lock button
    const results = q ? await userModel.search(q) : await userModel.listStudents(STUDENT_LIST_SIZE);
    const security = await auditModel.securitySummary();   // C92 item 7: the last 24 hours
    const sessions = await countByUser();   // C101: signed-in devices per account
    res.render('admin/accounts', { title: 'Accounts', staff, results, q, roles: OFFICE_ROLES, listSize: STUDENT_LIST_SIZE, security, bypassMinutes: BYPASS_MINUTES, sessions });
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
    if (old.email.length > 120 || !STAFF_EMAIL_PATTERN.test(old.email)) errors.push('Use a CSPC e-mail ending in @cspc.edu.ph or @my.cspc.edu.ph.');
    if (!OFFICE_ROLES.includes(old.role)) errors.push('Choose a role from the list.');
    errors.push(...passwordProblems(password, { email: old.email }));   // C92 item 5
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
    const target = await findTarget(id);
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

// ---------- C100: edit and delete any account ----------
// The superadmin corrects the details of an account (a misspelled name, a changed e-mail, a wrong student
// number). Roles, positions and passwords are NOT edited here: roles have their own form above, positions
// belong to each organization's President, and a password is reset by its owner ("Forgot password").

// "event_registrations" -> "event registrations" (for the "why it cannot be deleted" list)
function tableLabel(table) {
  return table.replace(/_/g, ' ');
}

async function renderEdit(res, status, target, old, errors) {
  const blockers = await userModel.deleteBlockers(target.id);
  return res.status(status).render('admin/edit-account', {
    colleges: collegeModel.COLLEGES, yearLevels: collegeModel.YEAR_LEVELS,   // C106: a student's school details
    title: `Edit ${target.first_name} ${target.last_name}`,
    target,
    old,
    errors,
    blockers: blockers.map((b) => ({ label: tableLabel(b.table), count: b.count })),
    isSelf: target.id === res.locals.currentUser.id
  });
}

router.get('/accounts/:id/edit', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    const old = { firstName: target.first_name, lastName: target.last_name, email: target.email, studentNo: target.student_no || '' };
    if (target.role === 'student') {   // C106
      const s = await userModel.findStudentForSaso(id);
      Object.assign(old, { college: s.college || '', program: s.program || '', yearLevel: s.year_level ? String(s.year_level) : '', section: s.section || '' });
    }
    await renderEdit(res, 200, target, old, []);
  } catch (err) {
    next(err);
  }
});

router.post('/accounts/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    const isStudent = target.role === 'student';
    const old = {
      firstName: String(req.body.firstName ?? '').trim(),
      lastName: String(req.body.lastName ?? '').trim(),
      email: String(req.body.email ?? '').trim().toLowerCase(),
      // An office account never has a student number, whatever the form sends
      studentNo: isStudent ? String(req.body.studentNo ?? '').trim() : '',
      ...(isStudent ? schoolDetailsFrom(req.body) : {})   // C106
    };
    const errors = [];
    if (old.firstName === '' || old.firstName.length > 60) errors.push('First name is required (up to 60 characters).');
    if (old.lastName === '' || old.lastName.length > 60) errors.push('Last name is required (up to 60 characters).');
    if (isStudent) {
      if (old.email.length > 120 || !STUDENT_EMAIL_PATTERN.test(old.email)) errors.push('A student account uses a CSPC student e-mail ending in @my.cspc.edu.ph.');
      if (!STUDENT_NO_PATTERN.test(old.studentNo)) errors.push('Student number: 4 to 20 letters, digits or dashes.');
    } else if (old.email.length > 120 || !STAFF_EMAIL_PATTERN.test(old.email)) {
      errors.push('Use a CSPC e-mail ending in @cspc.edu.ph or @my.cspc.edu.ph.');
    }
    if (errors.length === 0) {
      const others = await userModel.findOtherWith(id, old.email, old.studentNo || null);
      if (others.some((u) => u.email === old.email)) errors.push('Another account already uses this e-mail.');
      if (isStudent && others.some((u) => u.student_no === old.studentNo)) errors.push('Another account already uses this student number.');
    }
    // C106: only when a school field is filled in (an old account with none can still have its name fixed)
    const withSchool = isStudent && Boolean(old.college || old.program || old.yearLevel || old.section);
    if (withSchool) errors.push(...collegeModel.validateAcademic(old));
    if (errors.length > 0) return renderEdit(res, 422, target, old, errors);

    // C106: school details first (it may be refused: an officer of an old-college organization), then the account
    let schoolNote = '';
    if (withSchool) {
      const school = await saveSchoolDetails(req, await userModel.findStudentForSaso(id), old);
      if (school.errors) return renderEdit(res, 422, target, old, school.errors);
      if (school.message !== 'Nothing was changed.') schoolNote = ` ${school.message}`;
    }
    await userModel.updateAccount(id, { ...old, studentNo: isStudent ? old.studentNo : null });
    // Which fields changed, never their values (data minimisation in the log)
    const changed = [
      old.firstName !== target.first_name || old.lastName !== target.last_name ? 'name' : null,
      old.email !== target.email ? 'e-mail' : null,
      isStudent && old.studentNo !== target.student_no ? 'student number' : null
    ].filter(Boolean);
    await auditModel.record(req, 'account.edit', { targetType: 'user', targetId: id, details: changed.join(', ') || 'no change' });
    req.session.flash = {
      type: 'success',
      message: changed.length
        ? `Saved ${old.firstName} ${old.lastName}'s account (${changed.join(', ')}).${changed.includes('e-mail') ? ' The new e-mail is confirmed by their next sign-in code.' : ''}`
        : 'Nothing was changed.'
    };
    if (schoolNote) req.session.flash.message = (changed.length ? req.session.flash.message : '') + schoolNote;
    res.redirect(303, '/admin/accounts');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      req.session.flash = { type: 'error', message: 'Another account already uses this e-mail or student number.' };
      return res.redirect(303, '/admin/accounts');
    }
    next(err);
  }
});

// Delete any account (C100, C102). Unused: removed for good. With records: erased (login and personal details
// wiped, shown as "Deleted account"), so the records other people rely on stay true (userModel.deleteAccount).
// Your own account and the last superadmin can never be deleted.
router.post('/accounts/:id/delete', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    // C102a: from the Accounts list (q = its search) go back there; from the Edit page, back to the list too
    const back = String(req.body.q ?? '').trim().slice(0, 80);
    const backUrl = back ? `/admin/accounts?q=${encodeURIComponent(back)}` : '/admin/accounts';
    if (target.id === req.user.id) {
      req.session.flash = { type: 'error', message: 'You cannot delete your own account.' };
      return res.redirect(303, backUrl);
    }
    // A password nobody knows (random, never shown or kept), so the erased row can never be signed in to
    const unusableHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    const outcome = await userModel.deleteAccount(id, { unusableHash, schoolYear: schoolYearOf() });
    if (outcome === 'not_found') return notFound(res);
    if (outcome === 'last_superadmin') {
      req.session.flash = { type: 'error', message: 'Not deleted: the last active superadmin must stay.' };
      return res.redirect(303, backUrl);
    }
    // The log keeps who was deleted (role and name), because the account no longer shows it
    await auditModel.record(req, 'account.delete', {
      targetType: 'user',
      targetId: id,
      details: `${target.role}: ${target.first_name} ${target.last_name}${outcome === 'erased' ? ' (records kept)' : ''}`
    });
    await destroyUserSessions(id);   // signed out everywhere at once
    req.session.flash = {
      type: 'success',
      message: outcome === 'erased'
        ? `${target.first_name} ${target.last_name}'s account was deleted. Their records stay, shown as "Deleted account".`
        : `${target.first_name} ${target.last_name}'s account was deleted.`
    };
    res.redirect(303, backUrl);
  } catch (err) {
    next(err);
  }
});

// Lock / unlock any account. A locked user is logged out on their next request (loadUser).
async function setActive(req, res, next, active) {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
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

// C92: when e-mail is failing, let ONE account sign in once without the e-mailed code (for 30 minutes).
// The allowance is used up by that sign-in (userModel.useLoginBypass) and both steps are in the audit log.
router.post('/accounts/:id/allow-login', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    const back = String(req.body.q ?? '').trim().slice(0, 80);
    const backUrl = back ? `/admin/accounts?q=${encodeURIComponent(back)}` : '/admin/accounts';
    if (target.id === req.user.id || (await userModel.allowLoginWithoutCode(id, BYPASS_MINUTES)) === 0) {
      req.session.flash = { type: 'error', message: 'Not changed: only another active account can be allowed.' };
      return res.redirect(303, backUrl);
    }
    await auditModel.record(req, 'auth.bypass_granted', { targetType: 'user', targetId: id, details: `${BYPASS_MINUTES} minutes` });
    req.session.flash = {
      type: 'success',
      message: `${target.first_name} ${target.last_name} can sign in once without a code in the next ${BYPASS_MINUTES} minutes. Tell them in person or by phone.`
    };
    res.redirect(303, backUrl);
  } catch (err) {
    next(err);
  }
});

// C107: turn two-step sign-in off for one account (the person cannot get the e-mailed code for a while).
// Not for your own account. The person is told by notification and e-mail and can turn it on again in
// My profile.
router.post('/accounts/:id/two-step-off', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    const back = String(req.body.q ?? '').trim().slice(0, 80);
    const backUrl = back ? `/admin/accounts?q=${encodeURIComponent(back)}` : '/admin/accounts';
    if (target.id === req.user.id || (await userModel.disableTwoFactor(id)) === 0) {
      req.session.flash = { type: 'error', message: 'Not changed: two-step sign-in is already off for that account, or it is your own.' };
      return res.redirect(303, backUrl);
    }
    await auditModel.record(req, 'auth.two_step_off', { targetType: 'user', targetId: id });
    await notify(id, 'The system administrator turned off two-step sign-in for your account. You now sign in with your password only.',
      '/profile#security', ['You can turn it on again in My profile, under "Sign-in and security".',
        'If you did not ask for this, contact the SASO office.']);
    req.session.flash = {
      type: 'success',
      message: `Two-step sign-in is now off for ${target.first_name} ${target.last_name}. They were told by notification and e-mail.`
    };
    res.redirect(303, backUrl);
  } catch (err) {
    next(err);
  }
});

// C101: sign one account out of every device (a lost phone, a shared computer) WITHOUT locking it:
// the person can sign in again at once with their password and code. Your own sessions stay.
router.post('/accounts/:id/sign-out', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const target = await findTarget(id);
    if (!target) return notFound(res);
    const back = String(req.body.q ?? '').trim().slice(0, 80);
    const backUrl = back ? `/admin/accounts?q=${encodeURIComponent(back)}` : '/admin/accounts';
    if (target.id === req.user.id) {
      req.session.flash = { type: 'error', message: 'To sign yourself out, use Log out.' };
      return res.redirect(303, backUrl);
    }
    const devices = await destroyUserSessions(id);
    await auditModel.record(req, 'account.sign_out', { targetType: 'user', targetId: id, details: `${devices} device(s)` });
    req.session.flash = {
      type: 'success',
      message: devices > 0
        ? `${target.first_name} ${target.last_name} was signed out of ${devices} device${devices === 1 ? '' : 's'}.`
        : `${target.first_name} ${target.last_name} was not signed in anywhere.`
    };
    res.redirect(303, backUrl);
  } catch (err) {
    next(err);
  }
});

router.post('/accounts/:id/lock', (req, res, next) => setActive(req, res, next, false));
router.post('/accounts/:id/unlock', (req, res, next) => setActive(req, res, next, true));

// C92 item 7: ?type=security shows only sign-in and security events (allow-listed, never part of the SQL)
const AUDIT_FILTERS = { all: '', security: ['auth.', 'security.'] };

const CSV_LIMIT = 5000;

// C101: the filter form's values, checked. A value that does not pass is ignored (and shown as an error),
// never put into the SQL. Dates must be real calendar dates.
function realDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function auditFilters(query) {
  const type = Object.hasOwn(AUDIT_FILTERS, query.type) ? query.type : 'all';
  const raw = {
    action: String(query.action ?? '').trim().toLowerCase().slice(0, 60),
    who: String(query.who ?? '').trim().slice(0, 80),
    from: String(query.from ?? '').trim(),
    to: String(query.to ?? '').trim()
  };
  const errors = [];
  const filters = { who: raw.who };
  if (raw.action) {
    if (/^[a-z_.]+$/.test(raw.action)) filters.action = raw.action;
    else errors.push('Action: letters, dots and underscores only (for example account. or auth.login).');
  }
  if (raw.from) {
    if (realDate(raw.from)) filters.from = raw.from;
    else errors.push('"From" is not a valid date.');
  }
  if (raw.to) {
    if (realDate(raw.to)) filters.to = raw.to;
    else errors.push('"To" is not a valid date.');
  }
  if (filters.from && filters.to && filters.from > filters.to) errors.push('"From" must be on or before "To".');
  // The same filters again as a query string, for the page links and the CSV link
  const qs = new URLSearchParams(Object.entries({ type: type === 'all' ? '' : type, ...raw }).filter(([, v]) => v)).toString();
  return { type, raw, filters, errors, qs };
}

router.get('/audit', async (req, res, next) => {
  try {
    const page = /^[1-9]\d{0,4}$/.test(req.query.page) ? Number(req.query.page) : 1;
    const { type, raw, filters, errors, qs } = auditFilters(req.query);
    const { rows, hasNext } = await auditModel.list(AUDIT_FILTERS[type], page, PAGE_SIZE, filters);
    res.status(errors.length ? 422 : 200).render('audit/index', {
      title: 'Audit log', rows, page, hasNext, base: '/admin/audit', type, filters: true,
      search: raw, errors, qs, csvLimit: CSV_LIMIT
    });
  } catch (err) {
    next(err);
  }
});

// C101: a spreadsheet cell that starts with = + - @ (or a tab / return) could run as a formula when the file is
// opened in Excel ("CSV injection"), so such a cell gets a leading apostrophe. Quotes are doubled.
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

router.get('/audit.csv', async (req, res, next) => {
  try {
    const { type, filters, errors } = auditFilters(req.query);
    if (errors.length) {
      req.session.flash = { type: 'error', message: errors.join(' ') };
      return res.redirect(303, '/admin/audit');
    }
    const rows = await auditModel.exportRows(AUDIT_FILTERS[type], filters, CSV_LIMIT);
    const header = ['When', 'Who', 'E-mail', 'Role', 'Action', 'Record type', 'Record id', 'Organization', 'Details', 'IP address'];
    const lines = [header.map(csvCell).join(',')];
    rows.forEach((r) => {
      lines.push([r.created_at, r.actor_name || 'Not logged in', r.actor_email, r.actor_role, r.action, r.target_type,
        r.target_id, r.org_acronym, r.details, r.ip].map(csvCell).join(','));
    });
    // The download itself is recorded too (who took a copy of the log, with which filters)
    await auditModel.record(req, 'system.audit_export', { details: `${rows.length} rows` });
    const day = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="audit-log-${day}.csv"`);
    res.send(`﻿${lines.join('\r\n')}\r\n`);   // the BOM makes Excel read the names as UTF-8
  } catch (err) {
    next(err);
  }
});

module.exports = router;
