// Public: the directory of accredited organizations (FR-OR-01/02) and one organization's profile.
// Logged-in students may ask to join an organization for this school year (FR-OR-03).
const express = require('express');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const officerModel = require('../models/officerModel');
const aboutModel = require('../models/aboutModel');
const announcementModel = require('../models/announcementModel');
const eventModel = require('../models/eventModel');
const { requireLogin, viewerOf } = require('../middleware/auth');

const collegeModel = require('../models/collegeModel');   // C75
const router = express.Router();

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

router.get('/', async (req, res, next) => {
  try {
    // Allow-list the category; an unknown value shows every category
    const category = organizationModel.CATEGORIES.includes(req.query.category) ? req.query.category : '';
    const search = String(req.query.q ?? '').trim().slice(0, 80);
    const organizations = await organizationModel.listPublic(category, search);
    const suggestions = await organizationModel.listPublicNames();   // C84: type-ahead for the search box
    res.render('organizations/index', {
      suggestions,
      title: 'Organizations',
      organizations,
      category,
      search,
      categories: organizationModel.CATEGORIES
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    // Pending (not yet accredited) and inactive organizations are hidden: 404
    const org = id ? await organizationModel.findPublicById(id) : null;
    if (!org) return res.status(404).render('errors/404', { title: 'Page not found' });
    res.locals.publicOrg = org;   // shows this organization's menu bar (nav.ejs)

    const officers = await officerModel.listAll(org.id);
    const about = await aboutModel.get(org.id);   // mission and vision from its constitution (C71)
    const announcements = (await announcementModel.listPublished(org.id, { viewer: viewerOf(req) })).slice(0, 3);
    const events = (await eventModel.listUpcoming(org.id)).slice(0, 3);
    // The visitor's own membership this year, if any (shown instead of the Join button)
    const membership = (res.locals.memberships || []).find((m) => m.org_id === org.id) || null;
    res.render('organizations/show', {
      title: org.acronym,
      org,
      officers: officers.slice(0, 8),        // a preview; the Officers page lists everyone
      officerCount: officers.length,
      about,
      announcements,
      events,
      membership,
      joinPositions: orgMemberModel.requestablePositions(org.id),   // C74
      // C75: why this student may not join (another college), or null
      joinRefusal: req.user && req.user.role === 'student' ? collegeModel.joinRefusal(org, req.user) : null
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/join', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const org = id ? await organizationModel.findPublicById(id) : null;
    if (!org) return res.status(404).render('errors/404', { title: 'Page not found' });
    // SASO accounts and the superadmin work for the office, not as members (C32)
    if (req.user.role !== 'student') {
      return res.status(403).render('errors/403', { title: 'Access denied' });
    }
    // C66: a suspended organization takes no new members until SASO lifts the suspension
    if (org.status === 'suspended') {
      req.session.flash = { type: 'error', message: `${org.acronym} is suspended by SASO and is not taking new members right now.` };
      return res.redirect(303, `/orgs/${org.id}`);
    }
    // C75: an organization tied to a college takes only that college's students
    const refusal = collegeModel.joinRefusal(org, req.user);
    if (refusal) {
      req.session.flash = { type: 'error', message: refusal };
      return res.redirect(303, `/orgs/${org.id}`);
    }
    // C74: 'member', or an officer position this organization has (allow-list; never 'president')
    const joinAs = String(req.body.joinAs ?? '').trim() || 'member';
    const requested = joinAs === 'member' ? null : joinAs;
    if (requested && !orgMemberModel.requestablePositions(org.id).includes(requested)) {
      req.session.flash = { type: 'error', message: 'Choose a position from the list.' };
      return res.redirect(303, `/orgs/${org.id}`);
    }
    try {
      await orgMemberModel.requestJoin(org.id, req.user.id, req.app.locals.schoolYearOf(), requested);
      const head = req.app.locals.positionTitle('president', org);
      const asked = requested ? ` and decide on the ${req.app.locals.positionTitle(requested, org)} position` : '';
      req.session.flash = { type: 'success', message: `Request sent. The ${org.acronym} ${head} will review it${asked}.` };
    } catch (err) {
      // UNIQUE (org_id, user_id, school_year): a second request this school year is refused
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      // C93e: an active plain member (the SSC, through their council) may still ask for an officer position
      if (requested && (await orgMemberModel.askPosition(org.id, req.user.id, req.app.locals.schoolYearOf(), requested))) {
        const head = req.app.locals.positionTitle('president', org);
        req.session.flash = { type: 'success', message: `Request sent. The ${org.acronym} ${head} will decide on the ${req.app.locals.positionTitle(requested, org)} position.` };
      } else {
        req.session.flash = { type: 'error', message: `You already have a ${org.acronym} membership or request this school year.` };
      }
    }
    res.redirect(303, `/orgs/${org.id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
