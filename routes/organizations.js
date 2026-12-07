// Public: the directory of accredited organizations (FR-OR-01/02) and one organization's profile.
// C105: nobody asks to join any more. Members and officers are invited (models/invitationModel.js); an open
// invitation to this organization shows here with Accept / Decline (the forms post to /my-organizations).
const express = require('express');
const organizationModel = require('../models/organizationModel');
const officerModel = require('../models/officerModel');
const aboutModel = require('../models/aboutModel');
const announcementModel = require('../models/announcementModel');
const eventModel = require('../models/eventModel');
const { viewerOf } = require('../middleware/auth');
const invitationModel = require('../models/invitationModel');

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
      // C105: this student's open invitation from this organization, if any
      invitation: req.user && req.user.role === 'student'
        ? (await invitationModel.listOpenForUser(req.user.id, req.app.locals.schoolYearOf())).find((i) => i.org_id === org.id) || null
        : null
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
