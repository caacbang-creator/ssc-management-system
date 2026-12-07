// Dashboard and profile for logged-in users.
// Mounted in app.js with requireLogin.
const express = require('express');
const bcrypt = require('bcrypt');
const dashboardModel = require('../models/dashboardModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { loginLimiter } = require('../middleware/security');
const { destroyUserSessions } = require('../models/sessionModel');
const duesModel = require('../models/duesModel');
const announcementModel = require('../models/announcementModel');
const eventModel = require('../models/eventModel');
const organizationModel = require('../models/organizationModel');
const { viewerOf, requireRecentPassword } = require('../middleware/auth');
const deviceModel = require('../models/deviceModel');           // C92 item 4
const { passwordProblems } = require('../passwordRules');      // C92 item 5
const collegeModel = require('../models/collegeModel');
const electionModel = require('../models/electionModel');   // C93
const invitationModel = require('../models/invitationModel');   // C105
const { notify } = require('../notify');
const { singlePhotoUpload, isRealImage, removeFiles, removeUploadedPhoto } = require('../middleware/upload');   // C112

// C112: one profile picture per account, in public/uploads/avatars/ (C13 rules: JPG/PNG/WebP, 5 MB, real
// image bytes, a server-chosen name). Login is checked before multer reads the form (app.js: /settings).
const avatarUpload = singlePhotoUpload('avatars');

const router = express.Router();

// What each officer should act on: [label, count field, link].
// ORG_TASKS: by position in the ACTIVE organization (counts use that organization only).
// SSC_TASKS: by position in the SSC, for the campus services (C29).
// The links lead to pages that check the position again on the server.
const ORG_TASKS = {
  pro: [
    ['New concerns to review', 'concerns_submitted', '/manage/concerns?status=submitted'],
    ['Concerns waiting for a response', 'concerns_under_review', '/manage/concerns?status=under_review'],
    ['Announcement drafts', 'announcements_draft', '/manage/announcements?status=draft'],
    ['Event drafts', 'events_draft', '/manage/events?status=draft'],
    ['Post-activity reports to file', 'events_to_complete', '/manage/events?status=published']
  ],
  vp_internal: [
    ['Announcements to approve', 'announcements_pending', '/manage/announcements?status=pending'],
    ['Events to approve', 'events_pending', '/manage/events?status=pending'],
    ['New concerns to review', 'concerns_submitted', '/manage/concerns?status=submitted'],
    ['Concerns waiting for a response', 'concerns_under_review', '/manage/concerns?status=under_review']
  ],
  treasurer: [
    ['Financial report drafts', 'financial_draft', '/manage/financial-reports?status=draft'],
    ['Reports waiting for the President', 'financial_pending', '/manage/financial-reports?status=pending']
  ],
  secretary: [
    ['Resolution drafts', 'resolutions_draft', '/manage/resolutions?status=draft'],
    ['Document drafts', 'documents_draft', '/manage/documents?status=draft'],
    ['Resolutions waiting for the President', 'resolutions_pending', '/manage/resolutions?status=pending'],
    ['Documents waiting for the President', 'documents_pending', '/manage/documents?status=pending']
  ],
  president: [
    ['Students to confirm', 'members_pending', '/manage/members'],
    ['Memos from SASO to acknowledge', 'memos_unacknowledged', '/manage/memos'],
    ['Financial reports to send to SASO', 'financial_pending', '/manage/financial-reports?status=pending'],
    ['Resolutions to publish', 'resolutions_pending', '/manage/resolutions?status=pending'],
    ['Documents to publish', 'documents_pending', '/manage/documents?status=pending'],
    ['Announcements to approve', 'announcements_pending', '/manage/announcements?status=pending'],
    ['Events to approve', 'events_pending', '/manage/events?status=pending'],
    ['New concerns to review', 'concerns_submitted', '/manage/concerns?status=submitted']
  ]
};

const SSC_TASKS = {
  pro: [
    ['New requests to review', 'transactions_pending', '/manage/transactions?status=pending'],
    ['Approved requests to complete', 'transactions_approved', '/manage/transactions?status=approved']
  ],
  vp_internal: [
    ['Requests to approve or reject', 'transactions_under_review', '/manage/transactions?status=under_review']
  ],
  property_custodian: [
    ['Approved requests to hand over', 'loans_to_release', '/manage/items/loans'],
    ['Overdue returns', 'loans_overdue', '/manage/items/loans'],
    ['Items out on loan', 'loans_out', '/manage/items/loans']
  ],
  president: [
    ['Requests to approve or reject', 'transactions_under_review', '/manage/transactions?status=under_review']
  ]
};

// Turns a task list into [{ label, count, href }]
function toTasks(list, counts) {
  return (list || []).map(([label, field, href]) => ({ label, count: Number(counts[field]), href }));
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "Good morning" / "Good afternoon" / "Good evening" by the server's local time
function greeting(date) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

// 'YYYY-MM-DD' in local time (toISOString would give the UTC date: yesterday before 8 AM here)
function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Whole days from today to 'YYYY-MM-DD' (0 = today). Both dates at midnight, so no time-of-day error.
function daysUntil(dateText) {
  const [y, m, d] = String(dateText).slice(0, 10).split('-').map(Number);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(y, m - 1, d) - today) / 86400000);
}

router.get('/dashboard', async (req, res, next) => {
  try {
    // Office accounts have their own home page: SASO staff the SASO office, the superadmin the accounts
    if (['saso_moderator', 'saso_admin'].includes(req.user.role)) return res.redirect(303, '/saso');
    if (req.user.role === 'superadmin') return res.redirect(303, '/admin/accounts');
    const summary = await dashboardModel.getStudentSummary(req.user.id);
    // Only the student's own organizations (C46): the SSC (every student's council) and the ones they are an active member of
    const myOrgIds = new Set([organizationModel.SSC_ORG_ID,
      ...(res.locals.memberships || []).filter((m) => m.status === 'active').map((m) => m.org_id)]);
    const announcements = (await announcementModel.listPublished(null, { viewer: viewerOf(req) }))
      .filter((a) => myOrgIds.has(a.org_id)).slice(0, 3);
    const events = (await eventModel.listUpcoming()).filter((e) => e.status === 'published' && myOrgIds.has(e.org_id));

    // The soonest event gets a spotlight card; is this user already registered?
    const nextEvent = events[0] || null;
    if (nextEvent) {
      nextEvent.days_left = daysUntil(nextEvent.event_date);
      nextEvent.registered = await eventModel.isRegistered(nextEvent.id, req.user.id);
    }

    // C93: elections of the student's organizations (an open ballot they have not voted on comes first)
    const elections = (await electionModel.listForMember(req.user.id, req.app.locals.schoolYearOf()))
      .filter((e) => e.phase !== 'closed' || (e.is_comelec && !e.certified_at));

    const now = new Date();

    // Officer section: the active organization's tasks for this position, then the SSC
    // service tasks for the SSC position. Only what needs doing (count above 0) is shown.
    let tasks = [];
    if (req.org && ORG_TASKS[req.org.position]) {
      const counts = await dashboardModel.getOrgCounts(req.org.id, req.app.locals.schoolYearOf());
      tasks = tasks.concat(toTasks(ORG_TASKS[req.org.position], counts));
    }
    // C111: a student council's own borrowing work (its Custodian, PRO, VP Internal and President)
    if (req.org && req.org.id !== organizationModel.SSC_ORG_ID && req.org.category === 'student_government' && SSC_TASKS[req.org.position]) {
      const counts = await dashboardModel.getSscServiceCounts(req.org.id);
      tasks = tasks.concat(toTasks(SSC_TASKS[req.org.position], counts).filter((task) => !tasks.some((x) => x.href === task.href)));
    }
    if (SSC_TASKS[req.sscPosition]) {
      const counts = await dashboardModel.getSscServiceCounts(organizationModel.SSC_ORG_ID);
      // A task with the same link is listed once (e.g. a President of the SSC)
      tasks = tasks.concat(toTasks(SSC_TASKS[req.sscPosition], counts).filter((task) => !tasks.some((x) => x.href === task.href)));
    }

    res.render('dashboard/index', {
      title: 'Dashboard',
      summary,
      announcements,
      nextEvent,
      hello: greeting(now),
      elections,
      todayText: `${DAYS[now.getDay()]}, ${res.app.locals.formatDate(localDate(now))}`,
      tasks
    });
  } catch (err) {
    next(err);
  }
});

// The header's "Menu" button: show or hide the officer sidebar. The choice is kept in the
// session, so it stays the same on every page until changed (no JavaScript, no cookie code).
router.post('/preferences/sidebar', (req, res) => {
  req.session.sidebarOpen = req.body.show === '1';
  // Back to the page the button was on. Only a path on THIS site is accepted ('/manage/...');
  // anything else ('//evil.example', 'https://...') goes to the dashboard (no open redirect).
  const back = String(req.body.returnTo ?? '');
  const safe = /^\/(?!\/)[A-Za-z0-9/_\-.?=&%]*$/.test(back) ? back : '/dashboard';
  res.redirect(303, safe);
});

// The header's organization switcher: which organization's officer pages to work in.
// Only an organization where the user is an officer RIGHT NOW is accepted; anything else
// (another organization's id, a typed value) is refused. loadUser checks it again on every request.
router.post('/preferences/organization', (req, res) => {
  const orgId = Number(req.body.orgId);
  const officerOrgs = res.locals.officerOrgs;
  const choice = officerOrgs.find((m) => m.org_id === orgId);
  if (!choice) return res.status(403).render('errors/403', { title: 'Access denied' });
  req.session.orgId = choice.org_id;
  req.session.flash = { type: 'success', message: `You are now working in ${choice.org_name}.` };
  res.redirect(303, '/dashboard');
});

// ---------- My organizations (C48): every membership this school year, with each one's latest news ----------
// Only the student's own memberships (loadUser reads them with user_id = ?); nothing comes from the address.
router.get('/my-organizations', async (req, res, next) => {
  try {
    const organizations = [];
    for (const m of res.locals.memberships || []) {
      const org = await organizationModel.findPublicById(m.org_id);
      if (!org) continue;   // a pending (not yet accredited) organization has no public page
      const news = m.status === 'active' ? (await announcementModel.listPublished(org.id, { limit: 2, viewer: viewerOf(req) })) : [];
      organizations.push({ org, membership: m, news });
    }
    // C105: invitations waiting for this student's answer (only their own: user_id = ? in the SQL)
    const invitations = req.user.role === 'student'
      ? await invitationModel.listOpenForUser(req.user.id, req.app.locals.schoolYearOf()) : [];
    res.render('dashboard/my-organizations', { title: 'My organizations', organizations, invitations });
  } catch (err) {
    next(err);
  }
});

// ---------- Invitations (C105): the student accepts or declines ----------
// The invitation is found with id AND user_id = the logged-in student, so someone else's is a 404.
function invitationId(value) {
  return /^[1-9]d*$/.test(String(value)) ? Number(value) : null;
}

router.post('/my-organizations/invitations/:id/accept', async (req, res, next) => {
  try {
    if (req.user.role !== 'student') return res.status(403).render('errors/403', { title: 'Access denied' });
    const id = invitationId(req.params.id);
    const result = id ? await invitationModel.accept(id, req.user.id, req.app.locals.schoolYearOf()) : null;
    if (!result) return res.status(404).render('errors/404', { title: 'Page not found' });
    if (result.refusal) {
      req.session.flash = { type: 'error', message: result.refusal };
      return res.redirect(303, '/my-organizations');
    }
    const inv = result.invitation;
    const title = inv.position === 'member' ? 'a member' : req.app.locals.positionTitle(inv.position, inv);
    await auditModel.record(req, 'org.invitation.accept', { targetType: 'org_invitation', targetId: id, orgId: inv.org_id, details: inv.position });
    await notify(inv.invited_by, `${req.user.first_name} ${req.user.last_name} accepted your invitation and is now ${title} of ${inv.org_acronym}.`,
      inv.from_saso ? `/saso/organizations/${inv.org_id}` : '/manage/members');
    req.session.flash = { type: 'success', message: `You are now ${title} of ${inv.org_acronym}.` };
    res.redirect(303, '/my-organizations');
  } catch (err) {
    next(err);
  }
});

router.post('/my-organizations/invitations/:id/decline', async (req, res, next) => {
  try {
    if (req.user.role !== 'student') return res.status(403).render('errors/403', { title: 'Access denied' });
    const id = invitationId(req.params.id);
    const inv = id ? await invitationModel.decline(id, req.user.id) : null;
    if (!inv) return res.status(404).render('errors/404', { title: 'Page not found' });
    const title = inv.position === 'member' ? 'a member' : req.app.locals.positionTitle(inv.position, inv);
    await auditModel.record(req, 'org.invitation.decline', { targetType: 'org_invitation', targetId: id, orgId: inv.org_id, details: inv.position });
    await notify(inv.invited_by, `${req.user.first_name} ${req.user.last_name} declined your invitation to be ${title} of ${inv.org_acronym}.`,
      inv.from_saso ? `/saso/organizations/${inv.org_id}` : '/manage/members');
    req.session.flash = { type: 'success', message: `You declined the invitation from ${inv.org_acronym}.` };
    res.redirect(303, '/my-organizations');
  } catch (err) {
    next(err);
  }
});

// This browser's random id from the ssc.device cookie (set at sign-in, C92), or null
function deviceIdOf(req) {
  const m = /(?:^|;\s*)ssc\.device=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}

router.get('/profile', async (req, res, next) => {
  try {
    // req.user comes from loadUser and never includes the password hash.
    // The member's own dues this school year (FR-DUE-01): only user_id = ? in the SQL
    const dues = await duesModel.listForUser(req.user.id, req.app.locals.schoolYearOf());
    // C92 item 4: the browsers this account signed in with (only its own: user_id = ?)
    const devices = await deviceModel.listForUser(req.user.id, deviceIdOf(req));
    res.render('dashboard/profile', { title: 'My profile', dues, devices });
  } catch (err) {
    next(err);
  }
});

// ---------- My data (FR-PRV-02): a copy of everything stored about me, as a file ----------
// A download for the user to keep, not an API: the browser saves it as my-data.json.
router.get('/profile/data', async (req, res, next) => {
  try {
    const data = await userModel.exportOwnData(req.user.id);
    await auditModel.record(req, 'privacy.data_export', { targetType: 'user', targetId: req.user.id });
    res.set('Content-Disposition', 'attachment; filename="my-data.json"');
    res.set('Cache-Control', 'no-store');   // personal data: the browser must not keep a cached copy
    res.type('application/json').send(JSON.stringify(data, null, 2));
  } catch (err) {
    next(err);
  }
});

// ---------- Change password (FR-ACC-01) ----------
// ---------- Settings (C75, C106): a student edits their own NAME; school details are shown, not edited ----------
// Only their own row (id = req.user.id); the student number and e-mail never change here.
function renderSettings(res, status, old, errors, photoErrors = []) {
  return res.status(status).render('dashboard/settings', {
    title: 'Settings', old, errors, photoErrors, colleges: collegeModel.COLLEGES, yearLevels: collegeModel.YEAR_LEVELS
  });
}

// What the Settings form shows for this user (their saved name)
function savedName(user) {
  return { firstName: user.first_name, lastName: user.last_name };
}

// C112: upload or replace the profile picture. Every account may have one. C113: anyone logged in may report
// it; after 3 different reports it shows "Under review" until the superadmin decides.
router.post('/settings/photo', avatarUpload, async (req, res, next) => {
  try {
    let problem = null;
    if (req.uploadError) problem = req.uploadError;
    else if (req.skippedFiles) problem = 'The photo must be a JPG, PNG or WebP image.';
    else if (!req.file) problem = 'Choose a photo to upload.';
    else if (!isRealImage(req.file.path)) problem = 'That file is not a real JPG, PNG or WebP image.';
    if (problem) {
      removeFiles([req.file]);
      return renderSettings(res, 422, savedName(req.user), [], [problem]);
    }
    const previous = await userModel.setPhoto(req.user.id, `/uploads/avatars/${req.file.filename}`);
    if (previous) removeUploadedPhoto(previous);
    await auditModel.record(req, 'profile.photo', { targetType: 'user', targetId: req.user.id });
    req.session.flash = { type: 'success', message: 'Profile picture updated.' };
    res.redirect(303, '/settings#photo');
  } catch (err) {
    removeFiles([req.file]);
    next(err);
  }
});

router.post('/settings/photo/remove', async (req, res, next) => {
  try {
    const previous = await userModel.setPhoto(req.user.id, null);
    if (previous) removeUploadedPhoto(previous);
    req.session.flash = { type: 'success', message: previous ? 'Profile picture removed. Your initials show instead.' : 'You have no profile picture.' };
    res.redirect(303, '/settings#photo');
  } catch (err) {
    next(err);
  }
});

router.get('/settings', (req, res) => {
  const u = req.user;
  renderSettings(res, 200, {
    firstName: u.first_name, lastName: u.last_name, college: u.college || '', program: u.program || '',
    yearLevel: u.year_level ? String(u.year_level) : '', section: u.section || ''
  }, []);
});

router.post('/settings', async (req, res, next) => {
  try {
    // Office accounts have no school details; their names are managed by the superadmin
    if (req.user.role !== 'student') return res.status(403).render('errors/403', { title: 'Access denied' });
    // C106: only the name is read from the form. Department, program, year level and section are changed by SASO
    // or the superadmin, so a student cannot move to another college's organizations by themselves.
    const old = {
      firstName: String(req.body.firstName ?? '').trim(),
      lastName: String(req.body.lastName ?? '').trim()
    };
    const errors = [];
    if (old.firstName === '' || old.firstName.length > 60) errors.push('First name is required (up to 60 characters).');
    if (old.lastName === '' || old.lastName.length > 60) errors.push('Last name is required (up to 60 characters).');
    if (errors.length > 0) return renderSettings(res, 422, old, errors);

    await userModel.updateName(req.user.id, old.firstName, old.lastName);
    await auditModel.record(req, 'user.settings', { targetType: 'user', targetId: req.user.id });
    req.session.flash = { type: 'success', message: 'Your settings are saved.' };
    res.redirect(303, '/settings');
  } catch (err) {
    next(err);
  }
});

function renderPassword(res, status, errors) {
  return res.status(status).render('dashboard/password', { title: 'Change password', errors });
}

router.get('/profile/password', (req, res) => renderPassword(res, 200, []));

router.post('/profile/password', async (req, res, next) => {
  try {
    const current = String(req.body.currentPassword ?? '');
    const password = String(req.body.password ?? '');
    const confirm = String(req.body.confirmPassword ?? '');

    // Guessing the current password counts toward the same limit as the login page
    if (loginLimiter.blockedMinutes(req, req.user.email) > 0) {
      return renderPassword(res, 429, ['Too many wrong tries. Please wait a few minutes and try again.']);
    }
    // C92 item 5: the same password rules as registration
    const errors = passwordProblems(password, { email: req.user.email, studentNo: req.user.student_no });
    if (password !== confirm) errors.push('The two new passwords do not match.');
    if (password === current) errors.push('Choose a new password that is different from the current one.');
    // Checked last, so a wrong current password is never confused with a short new one
    const hash = await userModel.findPasswordHash(req.user.id);
    if (!hash || !(await bcrypt.compare(current, hash))) {
      loginLimiter.fail(req, req.user.email);
      errors.unshift('Your current password is not correct.');
    }
    // The password fields are never sent back to the form
    if (errors.length > 0) return renderPassword(res, 422, errors);

    await userModel.setPassword(req.user.id, await bcrypt.hash(password, 12));
    await auditModel.record(req, 'auth.password_change', { targetType: 'user', targetId: req.user.id });
    // Every OTHER device is logged out; this one gets a new session id (like a login)
    await destroyUserSessions(req.user.id, req.sessionID);
    const userId = req.user.id;
    const theme = req.session.theme;
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = userId;
      req.session.introShown = true;   // C82
      req.session.passwordConfirmedAt = Date.now();   // C92: the current password was just entered
      if (theme) req.session.theme = theme;
      req.session.flash = { type: 'success', message: 'Password changed. Other devices were logged out.' };
      res.redirect(303, '/profile');
    });
  } catch (err) {
    next(err);
  }
});

// ---------- C92a: turn on two-step sign-in for my own account ----------
// Only ON: there is no route that turns it off. Asks for the password again after 15 minutes.
router.post('/profile/two-step', requireRecentPassword, async (req, res, next) => {
  try {
    if (await userModel.enableTwoFactor(req.user.id)) {
      await auditModel.record(req, 'auth.two_step_on', { targetType: 'user', targetId: req.user.id });
    }
    req.session.flash = { type: 'success', message: `Two-step sign-in is on. Next time you sign in, we will e-mail a code to ${req.user.email}.` };
    res.redirect(303, '/profile#security');
  } catch (err) {
    next(err);
  }
});

// ---------- C92 item 4: log out of all other devices ----------
// Every other session of this account ends at once (they are in the sessions table), and the other
// browsers are forgotten, so signing in from one of them again sends the new sign-in alert. This one
// gets a new session id. Asks for the password again after 15 minutes (item 3).
router.post('/profile/logout-others', requireRecentPassword, async (req, res, next) => {
  try {
    const userId = req.user.id;
    await destroyUserSessions(userId, req.sessionID);
    await deviceModel.forgetOthers(userId, deviceIdOf(req));
    await auditModel.record(req, 'auth.logout_others', { targetType: 'user', targetId: userId });
    const confirmedAt = req.session.passwordConfirmedAt;
    const theme = req.session.theme;
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = userId;
      req.session.introShown = true;
      req.session.passwordConfirmedAt = confirmedAt;
      if (theme) req.session.theme = theme;
      req.session.flash = { type: 'success', message: 'Every other device was logged out.' };
      res.redirect(303, '/profile#security');
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
