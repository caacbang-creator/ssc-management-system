// Student-facing concerns: submit (login), my concerns (owner only), public tracking
const express = require('express');
const concernModel = require('../models/concernModel');
const { requireLogin } = require('../middleware/auth');
const { rateLimit } = require('../middleware/security');   // C92 item 6
const organizationModel = require('../models/organizationModel');

const { checkRecaptcha } = require('../middleware/recaptcha');   // C73
const router = express.Router();

const CATEGORIES = ['academic', 'facilities', 'student_services', 'other'];
const REFERENCE_PATTERN = /^C-\d{4}-\d{4,}$/;

// Label, icon and example for each category (used by every concerns page)
const CATEGORY_INFO = {
  academic: { label: 'Academic', icon: 'book', hint: 'Classes, grades, faculty' },
  facilities: { label: 'Facilities', icon: 'building', hint: 'Rooms, restrooms, equipment' },
  student_services: { label: 'Student services', icon: 'users', hint: 'Registrar, clinic, library' },
  other: { label: 'Other', icon: 'chat', hint: 'Anything else on campus' }
};

router.use((req, res, next) => {
  res.locals.categoryInfo = CATEGORY_INFO;
  next();
});

// Turns '12' into 12; anything else (e.g. 'abc', '-1', '1.5') into null
function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

// ---------- Hub page (public) ----------
router.get('/', async (req, res, next) => {
  try {
    // Logged in: show their three newest named concerns (anonymous ones have no owner)
    const recent = req.user ? (await concernModel.listForUser(req.user.id)).slice(0, 3) : [];
    res.render('concerns/index', { title: 'Concerns', recent });
  } catch (err) {
    next(err);
  }
});

// ---------- Submit (login required) ----------
// C52: the student chooses the council the concern goes to (any organization the public can see).
// ?org= only pre-selects one; the server checks the choice again against the list on submit.
async function renderNew(res, status, old, errors) {
  const organizations = await organizationModel.listPublicNames();
  return res.status(status).render('concerns/new', { title: 'Submit a concern', categories: CATEGORIES, organizations, errors, old });
}

router.get('/new', requireLogin, async (req, res, next) => {
  try {
    const orgId = /^[1-9]\d{0,9}$/.test(String(req.query.org ?? '')) ? String(req.query.org) : String(organizationModel.SSC_ORG_ID);
    await renderNew(res, 200, { orgId }, []);
  } catch (err) {
    next(err);
  }
});

// C92 item 6: at most 5 concerns per 10 minutes per person (stops flooding a council's inbox)
const concernLimit = rateLimit('concerns', 5, 10);

router.post('/', requireLogin, concernLimit, async (req, res, next) => {
  try {
    const old = {
      category: String(req.body.category ?? '').trim(),
      subject: String(req.body.subject ?? '').trim(),
      message: String(req.body.message ?? '').trim(),
      anonymous: req.body.anonymous === '1',
      orgId: String(req.body.orgId ?? '').trim()
    };
    const errors = [];
    const robot = await checkRecaptcha(req);   // C73
    if (robot) errors.push(robot);
    // Allow-list: only an organization the public can see (never trust the id in the form)
    const organizations = await organizationModel.listPublicNames();
    const org = organizations.find((o) => String(o.id) === old.orgId);
    if (!org) {
      errors.push('Choose the council to send it to.');
    }
    if (!CATEGORIES.includes(old.category)) {
      errors.push('Choose a category from the list.');
    }
    if (old.subject === '' || old.subject.length > 150) {
      errors.push('Subject is required (up to 150 characters).');
    }
    if (old.message === '' || old.message.length > 5000) {
      errors.push('Message is required (up to 5,000 characters).');
    }
    if (errors.length > 0) {
      return await renderNew(res, 422, old, errors);
    }

    // Anonymous: the concern is saved WITHOUT the user's id
    const userId = old.anonymous ? null : req.user.id;
    const referenceNo = await concernModel.create({ ...old, orgId: org.id }, userId);

    req.session.flash = {
      type: 'success',
      message: old.anonymous
        ? `Anonymous concern sent to ${org.acronym}. Your reference number is ${referenceNo}. Write it down: it is the ONLY way to track this concern.`
        : `Concern sent to ${org.acronym}. Your reference number is ${referenceNo}.`
    };
    res.redirect(303, old.anonymous ? `/concerns/track?ref=${encodeURIComponent(referenceNo)}` : '/concerns/my');
  } catch (err) {
    next(err);
  }
});

// ---------- My concerns (named concerns only) ----------
router.get('/my', requireLogin, async (req, res, next) => {
  try {
    const concerns = await concernModel.listForUser(req.user.id);
    res.render('concerns/my', { title: 'My concerns', concerns });
  } catch (err) {
    next(err);
  }
});

// ---------- Public tracking: status and response only ----------
router.get('/track', async (req, res, next) => {
  try {
    const ref = String(req.query.ref ?? '').trim().toUpperCase();
    if (ref === '') {
      return res.render('concerns/track', { title: 'Track a concern', ref, concern: null, errors: [] });
    }
    if (!REFERENCE_PATTERN.test(ref)) {
      return res.status(422).render('concerns/track', {
        title: 'Track a concern', ref, concern: null,
        errors: ['Enter a reference number like C-2026-0001.']
      });
    }
    const concern = await concernModel.findForTracking(ref);
    if (!concern) {
      return res.status(404).render('concerns/track', {
        title: 'Track a concern', ref, concern: null,
        errors: ['No concern was found with that reference number.']
      });
    }
    res.render('concerns/track', { title: 'Track a concern', ref, concern, errors: [] });
  } catch (err) {
    next(err);
  }
});

// ---------- One of my concerns (owner only) ----------
router.get('/:id', requireLogin, async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    // Someone else's concern (or an anonymous one) is "not found" - never "forbidden"
    const concern = id ? await concernModel.findOwn(id, req.user.id) : null;
    if (!concern) {
      return res.status(404).render('errors/404', { title: 'Page not found' });
    }
    res.render('concerns/show', { title: `Concern ${concern.reference_no}`, concern });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
