// Load settings from .env into process.env before anything else reads them
require('dotenv').config();

const express = require('express');
const session = require('express-session');
const path = require('path');
const crypto = require('crypto');
const { heldUploads } = require('./middleware/heldUploads');
const { loadUser, requireLogin, requireRole, requireOrgRole, requireSscRole, requireLendingRole, refuseWhenSuspended, requireRecentPassword } = require('./middleware/auth');
const { securityHeaders, csrfToken, verifyCsrf } = require('./middleware/security');
const authRoutes = require('./routes/auth');
const organizationRoutes = require('./routes/organizations');
const manageMemberRoutes = require('./routes/manageMembers');
const manageAccreditationRoutes = require('./routes/manageAccreditation');
const sasoRoutes = require('./routes/saso');
const sasoOrganizationRoutes = require('./routes/sasoOrganizations');
const sasoStudentRoutes = require('./routes/sasoStudents');   // C106
const sasoAccreditationRoutes = require('./routes/sasoAccreditations');
const sasoTrackerRoutes = require('./routes/sasoTracker');
const sasoViolationRoutes = require('./routes/sasoViolations');
const sasoActivityReportRoutes = require('./routes/sasoActivityReports');
const sasoBudgetRoutes = require('./routes/sasoBudgets');
const sasoStatisticsRoutes = require('./routes/sasoStatistics');
const manageViolationRoutes = require('./routes/manageViolations');
const sasoReviewRoutes = require('./routes/sasoReviews');
const adminRoutes = require('./routes/adminAccounts');
const adminSystemRoutes = require('./routes/adminSystem');
const adminUploadRoutes = require('./routes/adminUploads');           // C112
const uploadReportRoutes = require('./routes/uploadReports').router;  // C112
const systemModel = require('./models/systemModel');
const aboutRoutes = require('./routes/about');
const officerRoutes = require('./routes/officers');
const manageAboutRoutes = require('./routes/manageAbout');
const manageCommitteeRoutes = require('./routes/manageCommittees');
const manageOfficerRoutes = require('./routes/manageOfficers');
const announcementRoutes = require('./routes/announcements');
const manageAnnouncementRoutes = require('./routes/manageAnnouncements');
const eventRoutes = require('./routes/events');
const manageEventRoutes = require('./routes/manageEvents');
const managePartnerEventRoutes = require('./routes/managePartnerEvents');
const concernRoutes = require('./routes/concerns');
const manageConcernRoutes = require('./routes/manageConcerns');
const transactionRoutes = require('./routes/transactions');
const itemRoutes = require('./routes/items');
const { sscOrg } = require('./middleware/publicOrg');
const manageTransactionRoutes = require('./routes/manageTransactions');
const manageItemRoutes = require('./routes/manageItems');
const manageDutyRoutes = require('./routes/manageDuty');
const officeRoutes = require('./routes/office');
const documentRoutes = require('./routes/documents');
const manageFinancialReportRoutes = require('./routes/manageFinancialReports');
const manageResolutionRoutes = require('./routes/manageResolutions');
const manageDocumentRoutes = require('./routes/manageDocuments');
const dashboardRoutes = require('./routes/dashboard');
const notificationRoutes = require('./routes/notifications');
const calendarRoutes = require('./routes/calendar');
const venueRoutes = require('./routes/venues');
const complianceRoutes = require('./routes/compliance');
const sasoMemoRoutes = require('./routes/sasoMemos');
const manageMemoRoutes = require('./routes/manageMemos');
const sasoReportRoutes = require('./routes/sasoReport');
const sasoVenueRoutes = require('./routes/sasoVenues');
const formRoutes = require('./routes/forms');
const manageDuesRoutes = require('./routes/manageDues');
const sasoArchiveRoutes = require('./routes/sasoArchive');
const sasoTransitionRoutes = require('./routes/sasoTransition');   // C80
const sasoExamRoutes = require('./routes/sasoExams');               // C86
const sasoSafetyReportRoutes = require('./routes/sasoSafetyReports');   // C89a
const electionRoutes = require('./routes/elections');               // C93: officer elections
const manageElectionRoutes = require('./routes/manageElections');
const sasoElectionRoutes = require('./routes/sasoElections');
const dagiRoutes = require('./routes/dagi');                           // C90: DAGI, the help assistant
const sasoDagiRoutes = require('./routes/sasoDagi');
const manageOrgProfileRoutes = require('./routes/manageOrgProfile');
const themeRoutes = require('./routes/theme');
const eventModel = require('./models/eventModel');
const orgMemberModel = require('./models/orgMemberModel');
const organizationModel = require('./models/organizationModel');
const { SSC_ORG_ID } = organizationModel;
const MySQLSessionStore = require('./models/sessionModel');   // sessions in MySQL (PR #2, deployment)

// A short secret can be guessed, and then anyone could sign a session cookie (W12)
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('SESSION_SECRET is missing or shorter than 32 characters in .env. See .env.example.');
  process.exit(1);
}

const app = express();
const isProduction = process.env.NODE_ENV === 'production';

// On the hosting service the app runs behind a proxy that handles HTTPS (W16). trust proxy makes
// req.secure, req.ip and secure cookies use the proxy's headers. Only the first proxy is trusted,
// so a visitor cannot fake their IP address (the login limit counts per IP).
if (isProduction) app.set('trust proxy', 1);

// Do not announce "X-Powered-By: Express"; send the security headers on every response
app.disable('x-powered-by');
app.use(securityHeaders);

// EJS view engine; pages live in /views
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Used in views: '2026-10-01 14:30:00' -> 'October 1, 2026'.
// The text is split by hand so no time-zone shift can change the day.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
app.locals.formatDate = (value) => {
  if (!value) return '';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}`;
};

// Used for the calendar badge on event cards: '2026-10-01' -> { month: 'Oct', day: 1 }
app.locals.dateBadge = (value) => {
  const [, month, day] = String(value).slice(0, 10).split('-');
  return { month: MONTHS[Number(month) - 1].slice(0, 3), day: Number(day) };
};

// System role names (keys match the users.role ENUM, C32)
app.locals.roleLabels = {
  student: 'Student',
  saso_moderator: 'SASO Moderator',
  saso_admin: 'SASO Administrator',
  superadmin: 'System Administrator'
};

// Position names inside an organization (keys match the org_members.position ENUM, C28)
app.locals.positionLabels = {
  member: 'Member',
  president: 'President',
  vp_internal: 'Vice President for Internal Affairs',
  pro: 'Public Relations Officer',
  treasurer: 'Treasurer',
  secretary: 'Secretary',
  property_custodian: 'Property Custodian',
  auditor: 'Auditor'
};

// C71: college student councils call their head "Governor" (their Constitutions and By-Laws). Same
// permissions underneath; only the displayed title changes. org = any row with id / org_id and
// category / org_category. The SSC and every other kind of organization keep the labels above.
// "Jester Carl SJ. Sumpay" -> "JS": first letter of the first and the last word (officer cards)
app.locals.initials = (name) => {
  const words = String(name).split(' ').filter(Boolean);
  return words.length === 0 ? '?' : (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
};

const GOVERNOR_TITLES = { president: 'Governor', vp_internal: 'Vice-Governor for Internal Affairs' };
// C75: names of a college and a program for the views
const collegeModel = require('./models/collegeModel');
app.locals.collegeName = collegeModel.collegeName;
app.locals.activityTypes = require('./models/eventDocumentModel').TYPES;   // C86
app.locals.programName = collegeModel.programName;
app.locals.positionTitle = (position, org) => {
  const id = org ? (org.org_id ?? org.id) : null;
  const category = org ? (org.org_category ?? org.category) : null;
  if (id && id !== SSC_ORG_ID && category === 'student_government' && GOVERNOR_TITLES[position]) {
    return GOVERNOR_TITLES[position];
  }
  return app.locals.positionLabels[position] || position;
};

// Organization labels (keys match the organizations ENUMs)
app.locals.orgCategoryLabels = {
  student_government: 'Student government',
  academic: 'Academic',
  non_academic: 'Non-academic'
};
app.locals.orgStatusLabels = {
  pending: 'Pending accreditation',
  active: 'Active',
  probation: 'On probation',
  suspended: 'Suspended',
  inactive: 'Inactive'
};

// Used in views: '12350.5' -> '₱12,350.50' and '-500' -> '-₱500.00'
// Bar widths and heights (office duty charts) as a CSS class, e.g. 47 -> 'pct-45'.
// The Content-Security-Policy forbids inline style="" attributes, so style.css has a class per 5%.
app.locals.pctClass = (value) => `pct-${Math.round(Math.min(100, Math.max(0, Number(value) || 0)) / 5) * 5}`;

// The post-activity report's due date: the event date + REPORT_DUE_DAYS ('YYYY-MM-DD')
app.locals.reportDueDate = (eventDate) => {
  const [y, m, d] = String(eventDate).slice(0, 10).split('-').map(Number);
  const due = new Date(y, m - 1, d + eventModel.REPORT_DUE_DAYS);
  return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
};

app.locals.formatMoney = (value) => {
  const amount = Number(value);
  const text = Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (amount < 0 ? '-₱' : '₱') + text;
};

// The school year a date falls in, e.g. '2026-2027' (one definition, in orgMemberModel)
app.locals.schoolYearOf = orgMemberModel.schoolYearOf;
app.locals.SSC_ORG_ID = SSC_ORG_ID;
app.locals.googleSignIn = require('./googleSignIn').configured;   // C103: the Google button shows only when set up

// The three request types (decision C11). The keys match the ENUM in schema.sql and
// are also the allow-list the routes check against.
app.locals.transactionTypes = {
  clearance_appointment: 'Clearance appointment',
  item_borrowing: 'Item borrowing',
  ssc_appointment: 'SSC appointment'
};

// Used in views: '13:30:00' -> '1:30 PM'
// '[mon,tue,...]' -> 'Monday to Saturday' (C64)
app.locals.venueDays = require('./models/venueModel').daysLabel;

app.locals.formatTime = (value) => {
  if (!value) return '';
  const [hours, minutes] = String(value).split(':').map(Number);
  const suffix = hours < 12 ? 'AM' : 'PM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
};

// The address as it may be written to the log: a password-reset code is a secret, so it is hidden
function loggableUrl(req) {
  return req.originalUrl.replace(/(\/reset-password\/)[^/?]+/, '$1[hidden]');
}

// Request logger: prints method, URL, status code and time taken once the response is sent
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`${new Date().toISOString()} ${req.method} ${loggableUrl(req)} ${res.statusCode} ${ms}ms`);
  });
  next();
});

// Read HTML form posts into req.body
app.use(express.urlencoded({ extended: false }));

// C112: held or deleted uploads are never served (checked before the static files)
app.use(heldUploads);

// Serve CSS and images from /public
app.use(express.static(path.join(__dirname, 'public')));

// Sessions: the browser keeps only a signed cookie with a random id; the data stays in MySQL
// (models/sessionModel.js), so a restart or a new deployment does not log everyone out.
// "trust proxy" for the host's HTTPS proxy is set near the top, in production only.
app.use(session({
  name: 'ssc.sid',
  secret: process.env.SESSION_SECRET,
  store: new MySQLSessionStore(),
  resave: false,
  saveUninitialized: false,
  rolling: true,              // the 2 hours count from the LAST request, so only inactivity logs you out
  cookie: {
    httpOnly: true,           // JavaScript in the page cannot read the cookie
    sameSite: 'lax',          // not sent on form posts from other websites
    secure: isProduction,     // deployed: the cookie travels only over HTTPS
    maxAge: 2 * 60 * 60 * 1000 // 2 hours
  }
}));
// (Expired sessions are deleted by the session store itself, models/sessionModel.js)

// CSRF: every session gets a token for its forms; a POST without the right token is refused (403)
app.locals.csrfToken = '';   // fallback for a page rendered before the session exists
app.use(csrfToken);
// C98b: a browser's FIRST visit to the front page (/) opens the DAGITAB story (/welcome); its "Go to Home" leads
// back to /. Seeing /welcome leaves a small cookie (no personal data, one year), so later visits go straight
// to Home. Only the front page is redirected: a shared link to an event or organization opens as usual.
// It runs before the intro below, so the thunder intro plays on /welcome.
const WELCOMED_COOKIE = 'dagitab.welcomed';
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  if (req.path === '/welcome') {
    res.cookie(WELCOMED_COOKIE, '1', {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 24 * 60 * 60 * 1000
    });
  } else if (req.path === '/' && !req.session.userId && !/(?:^|;\s*)dagitab\.welcomed=1(?:;|$)/.test(req.headers.cookie || '')) {
    return res.redirect(302, '/welcome');
  }
  next();
});

// C82: the DAGITAB intro (CSS only) plays once per visit: on the first page a browser opens in a
// session, never again until the session ends. File downloads do not use up the intro.
app.use((req, res, next) => {
  res.locals.showIntro = false;
  // C98: visitors only; a logged-in person gets the DAGITAB story page (/welcome) on their first login instead
  if (req.method === 'GET' && !req.session.introShown && !req.session.userId && req.accepts('html') && !/\/file|\.pdf$|\/data$/.test(req.path)) {
    res.locals.showIntro = true;
    req.session.introShown = true;
  }
  next();
});
app.use(require('./middleware/recaptcha').recaptchaLocals);   // C73: shows the robot check when keys are set
app.use(verifyCsrf);

// Values every view can use: the current path and a one-time flash message
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.currentUrl = req.originalUrl;   // path + query, so the Menu button returns to the same view
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  // Light or dark theme (C54): only a saved, allowed value; null = nothing chosen, so the CSS
  // follows the computer's own setting (prefers-color-scheme)
  res.locals.theme = themeRoutes.THEMES.includes(req.session.theme) ? req.session.theme : null;
  // DAGI (C90): the last answers (session only) and whether the floating panel opens this once
  res.locals.dagiTurns = req.session.dagi || [];
  res.locals.dagiOpen = Boolean(req.session.dagiOpen);
  delete req.session.dagiOpen;
  next();
});

// C101: the superadmin's site-wide notice (e.g. planned maintenance), shown on top of every page until it ends.
// Kept in memory for 30 seconds (systemModel), so it is not one more query on every page. If reading it fails,
// the page still opens without it.
app.use(async (req, res, next) => {
  try {
    res.locals.siteNotice = await systemModel.currentNotice();
  } catch (err) {
    res.locals.siteNotice = null;
  }
  next();
});

// C81: the school year the SASO head started (one small query per request, so every page agrees)
app.use(require('./models/schoolYearModel').refreshMiddleware);
app.use(loadUser);

// C93f: every logged-in user has the header's Menu button and the left sidebar (their own pages, plus
// officer and office tools), on every page (nav.ejs opens the layout, foot.ejs closes it). Cosmetic only:
// the routers check positions. On phones the pinned "My tools" box stays on the officer and office pages.
app.use((req, res, next) => {
  const toolPage = req.path === '/dashboard' || /^\/(manage|office|saso|admin)(\/|$)/.test(req.path);
  const isOfficer = Boolean(req.org) || orgMemberModel.OFFICER_POSITIONS.includes(req.sscPosition);
  const isOffice = Boolean(req.user && req.user.role !== 'student');   // SASO staff and administrators
  res.locals.showSidebar = Boolean(req.user);
  // C95: lists and dashboards that change while open reload themselves every 60 s (public/js/app.js):
  // only a GET page of a logged-in user (a POST answer must never be sent again), and not a form to
  // create or edit. The view turns it off when the page shows form errors (they would be lost).
  res.locals.autoRefresh = Boolean(req.user && req.method === 'GET'
    && /^\/(dashboard|notifications|elections|saso|manage)(\/|$)/.test(req.path)
    && !/\/(new|edit)(\/|$)/.test(req.path));
  res.locals.phoneTools = Boolean(req.user && (isOfficer || isOffice) && toolPage);
  // Shown or hidden with the header's Menu button (POST /preferences/sidebar); hidden by default
  res.locals.sidebarOpen = Boolean(req.session.sidebarOpen);
  next();
});

// Routes
// Home (SASO's front page): every recognized organization, then the next events and the newest news
// from all of them, so the most useful information is on the first page
app.get('/', async (req, res, next) => {
  try {
    // Logged in: opening the site goes straight to your own dashboard (SASO and the administrator are
    // sent on from there to their office home). The public front page is for visitors.
    if (req.user) return res.redirect('/dashboard');
    // SASO's front page: the organizations only. Their news and events are inside each one (C46).
    // C99: the organizations grouped by kind, and three real totals for the banner
    const organizations = await organizationModel.listPublic();
    res.render('home', { title: 'Home', organizations, numbers: await organizationModel.storyNumbers() });
  } catch (err) {
    next(err);
  }
});

app.use('/', authRoutes);

// Privacy notice (RA 10173 right to be informed, FR-PRV-01)
app.get('/privacy', (req, res) => res.render('privacy', { title: 'Privacy notice' }));
// C98: what DAGITAB is, as a scrolling story. Opens by itself on an account's first login; anyone can read it.
app.get('/welcome', async (req, res, next) => {
  try {
    res.render('welcome', { title: 'Welcome to DAGITAB', numbers: await organizationModel.storyNumbers() });
  } catch (err) {
    next(err);
  }
});

// The header's light / dark button (C54). Works with or without login.
app.use('/theme', themeRoutes.router);

// Public pages (no login)
app.use('/about', aboutRoutes);
app.use('/officers', officerRoutes);
app.use('/announcements', announcementRoutes);
app.use('/events', eventRoutes);
app.use('/forms', formRoutes.publicForms);   // SASO's blank forms (FR-FRM-01)
app.use('/calendar', calendarRoutes);   // every organization's events by month (FR-CAL-01)
app.use('/venues', venueRoutes);   // each campus venue's days, hours and bookings (C64)
app.use('/concerns', concernRoutes); // every council's (C52); submit and "my concerns" need login; tracking is public
app.use('/documents', documentRoutes);
app.use('/orgs', organizationRoutes);  // directory and organization pages; joining needs login (inside)

// Logged-in pages
app.use('/transactions', requireLogin, sscOrg, transactionRoutes);
app.use('/items', requireLogin, itemRoutes);   // C111: the SSC's or a council's list (?org=), see routes/items.js
app.use('/office', requireLogin, officeRoutes);   // officers only (requireOfficer inside)
app.use('/notifications', requireLogin, notificationRoutes);
app.use('/reports', requireLogin, uploadReportRoutes);   // C112: report a photo, video or file
app.use('/elections', requireLogin, electionRoutes);   // C93: members of that organization only (inside)
app.use('/dagi', dagiRoutes);   // C90: anyone asks; passing a question to SASO needs login (inside)
app.use(['/dashboard', '/profile', '/settings', '/preferences', '/my-organizations'], requireLogin);
app.use('/', dashboardRoutes);

// Organization officer pages. The position check is attached here, so every route inside is
// protected, and it is the position in the ACTIVE organization (req.org, see middleware/auth.js).
// Every query inside uses req.org.id, so another organization's record is not found (404).
app.use('/manage/members', requireOrgRole('president'), manageMemberRoutes);
app.use('/manage/elections', requireOrgRole('president', 'secretary'), manageElectionRoutes);   // C93a: the Secretary helps enter
// C76: every officer uploads the documents; only the President starts and submits (checked inside)
app.use('/manage/accreditation', requireOrgRole(...orgMemberModel.OFFICER_POSITIONS), manageAccreditationRoutes);
app.use('/manage/compliance', requireOrgRole('president'), complianceRoutes.organization);
app.use('/manage/memos', requireOrgRole('president'), manageMemoRoutes);
app.use('/manage/violations', requireOrgRole('president'), manageViolationRoutes);   // own organization only, read-only (C67)
app.use('/manage/org-profile', requireOrgRole('president'), manageOrgProfileRoutes);   // before multer (C13)
app.use('/manage/dues', requireOrgRole('treasurer', 'president'), manageDuesRoutes);
app.use('/manage/about', requireOrgRole('president'), manageAboutRoutes);
app.use('/manage/committees', requireOrgRole('pro', 'president'), manageCommitteeRoutes);
app.use('/manage/officers', requireOrgRole('pro', 'president'), manageOfficerRoutes);
// C66: a suspended organization may not create or send news, events or financial reports. Finishing
// a past event (its post-activity report, documentation, photos and videos) is still allowed.
const FINISH_PAST_EVENT = /^\/\d+\/(complete|documentation|photos|videos)(\/|$)/;
app.use('/manage/announcements', requireOrgRole('pro', 'vp_internal', 'president'), refuseWhenSuspended(), manageAnnouncementRoutes);
app.use('/manage/events', requireOrgRole('pro', 'vp_internal', 'president'), refuseWhenSuspended(FINISH_PAST_EVENT), manageEventRoutes);
// Events of other organizations that invited this one to co-host (C59); answering is VP / President inside
app.use('/manage/partner-events', requireOrgRole('pro', 'vp_internal', 'president'), refuseWhenSuspended(), managePartnerEventRoutes);
app.use('/manage/financial-reports', requireOrgRole('treasurer', 'vp_internal', 'president', 'auditor'), refuseWhenSuspended(), manageFinancialReportRoutes);
app.use('/manage/resolutions', requireOrgRole('secretary', 'vp_internal', 'president'), manageResolutionRoutes);
app.use('/manage/documents', requireOrgRole('secretary', 'president'), manageDocumentRoutes);

// SSC campus services (C29): the position in the SSC counts, whatever organization is active
app.use('/manage/concerns', requireOrgRole('pro', 'vp_internal', 'president'), manageConcernRoutes);   // own council (C52)
// C111: the SSC's, or the active student council's, items and requests (middleware/auth.js requireLendingRole)
app.use('/manage/transactions', requireLendingRole('pro', 'vp_internal', 'president'), manageTransactionRoutes);
app.use('/manage/items', requireLendingRole('property_custodian', 'president'), manageItemRoutes);
app.use('/manage/duty', requireSscRole('president'), manageDutyRoutes);

// SASO office (C30, C32): staff and head. Admin-only actions add requireRole('saso_admin') inside.
const sasoStaff = requireRole('saso_moderator', 'saso_admin');
app.use('/saso/organizations', sasoStaff, sasoOrganizationRoutes);
app.use('/saso/students', sasoStaff, sasoStudentRoutes);   // C106: school details
app.use('/saso/accreditations', sasoStaff, sasoAccreditationRoutes);
app.use('/saso/tracker', sasoStaff, sasoTrackerRoutes);   // missing / expired documents, deadline (C65)
app.use('/saso/violations', sasoStaff, sasoViolationRoutes);   // record (staff), lift (head only, inside) (C67)
app.use('/saso/activity-reports', sasoStaff, sasoActivityReportRoutes);   // return (staff), verify (head only, inside) (C68)
app.use('/saso/budgets', sasoStaff, sasoBudgetRoutes);   // return (staff), approve (head only, inside) (C69)
app.use('/saso/statistics', sasoStaff, sasoStatisticsRoutes);   // statistics, ranking, CSV / PDF (C70)
app.use('/saso/reviews', sasoStaff, sasoReviewRoutes);
app.use('/saso/compliance', sasoStaff, complianceRoutes.saso);
app.use('/saso/memos', sasoStaff, sasoMemoRoutes);
app.use('/saso/exams', sasoStaff, sasoExamRoutes);   // C86: no activities during exams or the week before
app.use('/saso/safety-reports', sasoStaff, sasoSafetyReportRoutes);   // C89a: read-only
app.use('/saso/dagi', sasoStaff, sasoDagiRoutes);   // C90: replies and the FAQ DAGI answers from
app.use('/saso/elections', sasoStaff, sasoElectionRoutes);   // C93: proclaim = SASO head only (inside)
app.use('/saso/new-year', sasoStaff, sasoTransitionRoutes);   // C80: year-end hand-over; changes: SASO head only (inside)
app.use('/saso/archive', sasoStaff, sasoArchiveRoutes);   // closing a year: SASO head only (inside)
app.use('/saso/report', sasoStaff, sasoReportRoutes);   // SASO head and moderators (C62)
app.use('/saso/venues', requireRole('saso_admin'), sasoVenueRoutes);
app.use('/saso/forms', requireRole('saso_admin'), formRoutes.saso);   // role checked before multer (C13)
app.use('/saso', sasoStaff, sasoRoutes);

// System administrator (C32): accounts and the audit log only, never organization records
app.use('/admin', requireRole('superadmin'), requireRecentPassword, adminRoutes);   // C92: password again after 15 minutes
app.use('/admin', requireRole('superadmin'), requireRecentPassword, adminSystemRoutes);
app.use('/admin', requireRole('superadmin'), requireRecentPassword, adminUploadRoutes);   // C112: flagged uploads   // C101: System health, site notice

// 404 handler: runs only when no route above matched
app.use((req, res) => {
  res.status(404).render('errors/404', { title: 'Page not found' });
});

// Error handler: 4 parameters so Express knows it handles errors. Registered LAST.
// The details (stack, SQL message) go to the server log with a short reference id; the page shows
// only the id, so a user can report it and we can find the log line, without seeing any internals.
app.use((err, req, res, next) => {
  const ref = crypto.randomBytes(4).toString('hex').toUpperCase();
  console.error(`[error ${ref}] ${req.method} ${loggableUrl(req)}\n${err.stack}`);
  if (res.headersSent) {
    return next(err);
  }
  // A form that is too large (body-parser) is the visitor's mistake, not ours
  const status = err.type === 'entity.too.large' ? 413 : 500;
  res.status(status).render('errors/500', { title: 'Something went wrong', ref });
});

// server.js starts the app; the automated tests use it without opening a port (C38)
module.exports = app;
