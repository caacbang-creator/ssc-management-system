// Login, role and organization checks.
//
// Two kinds of permission (C28, C32):
//   system role  - users.role: student, saso_moderator, saso_admin, superadmin  -> requireRole
//   position     - org_members.position in ONE organization (president, treasurer, ...)
//                  -> requireOrgRole (the organization the officer is working in)
//                  -> requireSscRole (the SSC, which runs the campus services, C29)
const userModel = require('../models/userModel');
const orgMemberModel = require('../models/orgMemberModel');
const notificationModel = require('../models/notificationModel');
const { SSC_ORG_ID } = require('../models/organizationModel');

function forbidden(res) {
  return res.status(403).render('errors/403', { title: 'Access denied' });
}

// The marker cookie set at login (routes/auth.js): its presence without a session means the
// session ran out, not that the visitor never logged in (FR-SES-01)
const SEEN_COOKIE = /(?:^|;\s*)ssc\.seen=1(?:;|$)/;

function toLogin(req, res) {
  const expired = SEEN_COOKIE.test(req.headers.cookie || '');
  if (expired) res.clearCookie('ssc.seen');
  req.session.flash = expired
    ? { type: 'error', message: 'You were logged out after 2 hours without activity. Please log in again.' }
    : { type: 'error', message: 'Please log in to continue.' };
  // Come back here after logging in. Only GET pages: a POST cannot be repeated by a redirect.
  if (req.method === 'GET') req.session.returnTo = req.originalUrl;
  return res.redirect(303, '/login');
}

// Runs on every request. Loads the logged-in user and their memberships FRESH from the
// database, so an approved membership, a new position or a locked account applies at once.
//
// The ACTIVE organization (req.org) is the one whose officer pages the user is working in.
// It is stored in the session as an id only, and it is used ONLY if the user is an officer
// of that organization right now (checked here, on every request). A form or URL can never
// choose it, so an officer of organization A can never act inside organization B.
async function loadUser(req, res, next) {
  req.user = null;
  req.org = null;
  req.sscPosition = null;
  req.sscOrg = null;
  req.memberOrgIds = [];   // organizations where the user is an ACTIVE member (C55)
  res.locals.currentUser = null;
  res.locals.memberships = [];
  res.locals.officerOrgs = [];
  res.locals.activeOrg = null;
  res.locals.orgPosition = null;
  res.locals.sscPosition = null;
  res.locals.unreadCount = 0;
  try {
    if (!req.session.userId) return next();
    const user = await userModel.findById(req.session.userId);
    if (!user) {
      // The account no longer exists or was locked: forget it
      delete req.session.userId;
      delete req.session.orgId;
      return next();
    }
    const memberships = await orgMemberModel.listForUser(user.id, orgMemberModel.schoolYearOf());
    const active = memberships.filter((m) => m.status === 'active');
    const officerOrgs = active.filter((m) => m.position !== 'member');

    const current = officerOrgs.find((m) => m.org_id === req.session.orgId) || officerOrgs[0] || null;
    if (current) {
      req.org = {
        id: current.org_id, name: current.org_name, acronym: current.org_acronym, position: current.position,
        status: current.org_status, statusReason: current.org_status_reason,   // C66: suspended or not
        category: current.org_category   // C71: college councils show "Governor"
      };
      req.session.orgId = current.org_id;
    } else {
      delete req.session.orgId;
    }
    const ssc = active.find((m) => m.org_id === SSC_ORG_ID);
    req.sscPosition = ssc ? ssc.position : null;
    req.sscOrg = ssc ? { id: ssc.org_id, name: ssc.org_name, acronym: ssc.org_acronym, position: ssc.position, category: ssc.org_category } : null;
    req.memberOrgIds = active.map((m) => m.org_id);

    req.user = user;
    res.locals.currentUser = user;
    res.locals.memberships = memberships;
    res.locals.officerOrgs = officerOrgs;
    res.locals.activeOrg = req.org;
    res.locals.orgPosition = req.org ? req.org.position : null;
    res.locals.sscPosition = req.sscPosition;
    // The number beside Notifications in the header (FR-NOT-02)
    res.locals.unreadCount = await notificationModel.countUnread(user.id);
    next();
  } catch (err) {
    next(err);
  }
}

// Not logged in -> send to the login page
function requireLogin(req, res, next) {
  if (!req.user) return toLogin(req, res);
  next();
}

// System roles (C32). Logged in but the wrong role -> 403 Forbidden.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return toLogin(req, res);
    if (!roles.includes(req.user.role)) return forbidden(res);
    next();
  };
}

// A position in the ACTIVE organization (see loadUser). The route then uses req.org.id in
// every query, so records of other organizations are not found (404).
function requireOrgRole(...positions) {
  return (req, res, next) => {
    if (!req.user) return toLogin(req, res);
    if (!req.org || !positions.includes(req.org.position)) return forbidden(res);
    next();
  };
}

// A position in the SSC, whatever organization is active: the SSC campus services (C29).
function requireSscRole(...positions) {
  return (req, res, next) => {
    if (!req.user) return toLogin(req, res);
    if (!positions.includes(req.sscPosition)) return forbidden(res);
    next();
  };
}

// C111: organizations that lend items: the SSC and every student council (college councils, Buhi Campus)
function lendsItems(org) {
  return Boolean(org) && (org.id === SSC_ORG_ID || org.category === 'student_government');
}

// C111: Items and Item Borrowing requests. The officer acts for the ACTIVE organization when it lends items
// and they hold one of these positions there (C34); otherwise for the SSC when they hold one there (as before
// C111, so an SSC officer whose active organization is another one keeps their SSC desk). Sets req.lendOrg;
// every query on those pages is limited to req.lendOrg.id. Never read from a form or the address.
function requireLendingRole(...positions) {
  return (req, res, next) => {
    if (!req.user) return toLogin(req, res);
    if (lendsItems(req.org) && positions.includes(req.org.position)) req.lendOrg = req.org;
    else if (req.sscOrg && positions.includes(req.sscPosition)) req.lendOrg = req.sscOrg;
    else return forbidden(res);
    res.locals.lendOrg = req.lendOrg;
    next();
  };
}

// The narrower check inside those pages (e.g. only the VP Internal or President approve), on req.lendOrg
function requireLendingPosition(...positions) {
  return (req, res, next) => {
    if (!req.lendOrg || !positions.includes(req.lendOrg.position)) return forbidden(res);
    next();
  };
}

// Any SSC officer (office check-in, C25): members, students, SASO and superadmin are refused.
const requireOfficer = requireSscRole(...orgMemberModel.OFFICER_POSITIONS);

const SASO_ROLES = ['saso_moderator', 'saso_admin'];

// Who is looking at members-only content (C55). Read fresh on every request by loadUser,
// never from a form or URL. A visitor who is not logged in is a member of nothing.
function viewerOf(req) {
  return {
    isSaso: Boolean(req.user && SASO_ROLES.includes(req.user.role)),
    memberOrgIds: req.memberOrgIds || []
  };
}

// C66: while SASO has suspended the active organization, its officers may look but not send:
// every POST on the router is refused (403) except the paths in allowPattern (finishing an
// activity that already happened, e.g. its post-activity report and photos).
function refuseWhenSuspended(allowPattern = null) {
  return (req, res, next) => {
    if (req.method !== 'POST' || !req.org || req.org.status !== 'suspended') return next();
    if (allowPattern && allowPattern.test(req.path)) return next();
    return res.status(403).render('errors/403', {
      title: 'Organization suspended',
      reason: `SASO has suspended ${req.org.acronym}${req.org.statusReason ? `: ${req.org.statusReason}` : '.'} ` +
        'You can still view your records and finish the reports of past activities, but nothing new can be created or sent until SASO lifts the suspension.'
    });
  };
}

// C92 item 3: a sensitive page or action (the superadmin pages, starting or closing a school year,
// "Log out of all other devices") needs the password entered within the last 15 minutes. Signing in
// counts. Otherwise the person is sent to /confirm-password and then back: a page comes back to itself;
// a form comes back to the page it was sent from, so the action is never repeated by itself.
const RECENT_PASSWORD_MS = 15 * 60 * 1000;

// The page a form was sent from, only when it is a page of this site
function localReferer(req) {
  try {
    const url = new URL(req.get('Referer') || '');
    return url.host === req.get('host') ? url.pathname + url.search : null;
  } catch (err) {
    return null;
  }
}

function requireRecentPassword(req, res, next) {
  if (!req.user) return toLogin(req, res);
  if (Date.now() - (req.session.passwordConfirmedAt || 0) < RECENT_PASSWORD_MS) return next();
  const back = req.method === 'GET' ? req.originalUrl : (localReferer(req) || '/dashboard');
  return res.redirect(303, `/confirm-password?next=${encodeURIComponent(back)}`);
}

module.exports = { loadUser, requireLogin, requireRole, requireOrgRole, requireSscRole, requireOfficer, lendsItems, requireLendingRole, requireLendingPosition, viewerOf, SASO_ROLES, refuseWhenSuspended, requireRecentPassword };
