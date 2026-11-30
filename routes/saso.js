// SASO home: what is waiting for the office, and the SASO decisions log.
// Mounted in app.js with requireRole('saso_moderator', 'saso_admin').
const express = require('express');
const nominationModel = require('../models/nominationModel');
const reportModel = require('../models/reportModel');
const complianceModel = require('../models/complianceModel');
const sasoReviewModel = require('../models/sasoReviewModel');
const sasoInboxModel = require('../models/sasoInboxModel');
const auditModel = require('../models/auditModel');
const eventModel = require('../models/eventModel');
const evaluationModel = require('../models/evaluationModel');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const PAGE_SIZE = 50;

// Where each kind of inbox item is opened (C58). Built here from the kind and the id only.
const INBOX_LINKS = {
  accreditation: (item) => `/saso/accreditations/${item.id}`,
  event: (item) => `/saso/reviews/events/${item.id}`,
  financial_report: (item) => `/saso/reviews/financial-reports/${item.id}`,
  organization: (item) => `/saso/organizations/${item.id}`,
  nomination: (item) => `/saso/organizations/${item.org_id}#handover`
};

// The inbox filters (C58). Every value is checked against an allow-list; an unknown value is
// ignored (the whole inbox is shown), never an error, so an old bookmark still works.
function readInboxFilters(query, organizations) {
  const kind = Object.prototype.hasOwnProperty.call(sasoInboxModel.KINDS, query.type) ? query.type : '';
  const orgId = /^[1-9]\d*$/.test(String(query.org ?? '')) && organizations.some((o) => o.id === Number(query.org))
    ? Number(query.org) : null;
  const q = String(query.q ?? '').trim().slice(0, 80);
  const sort = Object.prototype.hasOwnProperty.call(sasoInboxModel.SORTS, query.sort) ? query.sort : 'oldest';
  return { kind, orgId, q, sort };
}

router.get('/', async (req, res, next) => {
  try {
    const counts = await sasoReviewModel.getCounts();
    const nominations = await nominationModel.listPending();   // handovers (C51)
    const schoolYear = req.app.locals.schoolYearOf();
    const inboxOrgs = await sasoInboxModel.listOrganizations();
    const filters = readInboxFilters(req.query, inboxOrgs);
    const inbox = (await sasoInboxModel.list(filters)).map((item) => ({ ...item, link: INBOX_LINKS[item.kind](item) }));
    res.render('saso/index', {
      title: 'SASO office', counts, nominations, schoolYear,
      inbox, inboxOrgs, filters, inboxKinds: sasoInboxModel.KINDS, inboxMax: sasoInboxModel.MAX_ROWS,
      monthBars: await eventMonthBars(schoolYear),
      complianceBars: await complianceBars(schoolYear)
    });
  } catch (err) {
    next(err);
  }
});

// ---------- Dashboard charts (C53): plain CSS bars, the numbers always printed beside them ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The 12 months of a school year (June to May), each with its number of approved events.
// height is a percentage of the busiest month (0 when there are none at all).
async function eventMonthBars(schoolYear) {
  const start = Number(schoolYear.slice(0, 4));
  const rows = await reportModel.eventsPerMonth(`${start}-06-01`, `${start + 1}-05-31`);
  const totals = new Map(rows.map((r) => [r.month, Number(r.total)]));
  const bars = [];
  for (let i = 0; i < 12; i++) {
    const year = start + (i >= 7 ? 1 : 0);
    const month = ((5 + i) % 12) + 1;   // June = 6 ... May = 5
    const key = `${year}-${String(month).padStart(2, '0')}`;
    bars.push({ label: `${MONTHS[month - 1]} ${year}`, short: MONTHS[month - 1], count: totals.get(key) || 0 });
  }
  const max = Math.max(0, ...bars.map((b) => b.count));
  return bars.map((b) => ({ ...b, height: max ? (b.count / max) * 100 : 0 }));
}

// Compliance (C41): how many of the 3 checks each organization meets, the ones behind first
async function complianceBars(schoolYear) {
  const rows = await complianceModel.listAll(schoolYear);
  return rows.map((o) => {
    const met = Math.max(0, 3 - o.problems);
    return { id: o.id, acronym: o.acronym, name: o.name, met, pct: (met / 3) * 100 };
  });
}

// The SASO head sees the office's own decisions (actions starting with 'saso.')
router.get('/audit', requireRole('saso_admin'), async (req, res, next) => {
  try {
    const page = /^[1-9]\d{0,4}$/.test(req.query.page) ? Number(req.query.page) : 1;
    const { rows, hasNext } = await auditModel.list('saso.', page, PAGE_SIZE);
    res.render('audit/index', { title: 'SASO decisions log', rows, page, hasNext, base: '/saso/audit' });
  } catch (err) {
    next(err);
  }
});

// Evaluation results of any organization's completed event (FR-EVL-02): averages and comments, no names
router.get('/events/:id/evaluations', async (req, res, next) => {
  try {
    const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
    const owner = id ? await sasoReviewModel.findOwner('events', id) : null;
    const event = owner && owner.status === 'completed' ? await eventModel.findById(owner.org_id, id) : null;
    if (!event) return res.status(404).render('errors/404', { title: 'Page not found' });
    const summary = await evaluationModel.summary(id);
    res.render('evaluations/summary', {
      title: `Evaluations: ${event.title}`, event, summary, questions: evaluationModel.QUESTIONS,
      backHref: `/saso/organizations/${event.org_id}`, backLabel: 'Back to the organization'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
