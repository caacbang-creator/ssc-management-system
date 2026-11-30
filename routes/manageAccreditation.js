// An organization President applies for accreditation for the school year (C30a, FR-SA-01).
// Mounted in app.js with requireOrgRole('president'). Every query uses req.org.id, so a President
// only ever sees and sends their own organization's application.
const express = require('express');
const accreditationModel = require('../models/accreditationModel');
const auditModel = require('../models/auditModel');
const reviewHistoryModel = require('../models/reviewHistoryModel');

const router = express.Router();

async function renderPage(req, res, httpStatus, oldRemarks, errors) {
  const schoolYear = req.app.locals.schoolYearOf();
  const current = await accreditationModel.findForOrg(req.org.id, schoolYear);
  const items = current ? await accreditationModel.listItems(current.id) : [];
  const history = (await accreditationModel.listForOrg(req.org.id)).filter((a) => a.school_year !== schoolYear);
  res.status(httpStatus).render('manage/accreditation/index', {
    title: `${req.org.acronym} accreditation`,
    schoolYear, current, items, history,
    itemList: accreditationModel.ITEMS,
    oldRemarks: oldRemarks === null ? (current && current.org_remarks) || '' : oldRemarks,
    errors,
    reviewTrail: current ? await reviewHistoryModel.listFor('accreditation', current.id, req.org.id) : []
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res, 200, null, []);
  } catch (err) {
    next(err);
  }
});

// Starts this school year's application as a draft (with the checklist)
router.post('/start', async (req, res, next) => {
  try {
    try {
      await accreditationModel.create(req.org.id, req.app.locals.schoolYearOf());
      req.session.flash = { type: 'success', message: 'Application started. Prepare the documents, then send it to SASO.' };
    } catch (err) {
      // UNIQUE (org_id, school_year): one application per year
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      req.session.flash = { type: 'error', message: 'This school year already has an application.' };
    }
    res.redirect(303, '/manage/accreditation');
  } catch (err) {
    next(err);
  }
});

// draft / returned -> submitted
router.post('/submit', async (req, res, next) => {
  try {
    const remarks = String(req.body.remarks ?? '').trim();
    if (remarks.length > 1000) {
      return renderPage(req, res, 422, remarks, ['Your note to SASO must be 1000 characters or fewer.']);
    }
    const current = await accreditationModel.findForOrg(req.org.id, req.app.locals.schoolYearOf());
    if (!current) return res.status(404).render('errors/404', { title: 'Page not found' });
    const changed = await accreditationModel.submit(req.org.id, current.id, req.user.id, remarks || null);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'Only a draft or a returned application can be sent.' };
      return res.redirect(303, '/manage/accreditation');
    }
    await auditModel.record(req, 'org.accreditation.submit', { targetType: 'accreditation', targetId: current.id, orgId: req.org.id });
    req.session.flash = { type: 'success', message: 'Sent to SASO. Bring the paper documents to the SASO office.' };
    res.redirect(303, '/manage/accreditation');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
