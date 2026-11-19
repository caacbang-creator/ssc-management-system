// Public pages that show ONE organization (About, Officers, Documents) read it from ?org=.
// No ?org= means the SSC, so the Round 1 links still work. Anything that is not a whole
// number, or an organization that is pending or inactive, is a 404: the public never sees it.
const organizationModel = require('../models/organizationModel');

async function publicOrg(req, res, next) {
  try {
    const raw = req.query.org;
    let id = organizationModel.SSC_ORG_ID;
    if (raw !== undefined) {
      if (!/^[1-9]\d{0,9}$/.test(String(raw))) return notFound(res);
      id = Number(raw);
    }
    const org = await organizationModel.findPublicById(id);
    if (!org) return notFound(res);
    req.publicOrg = org;
    res.locals.publicOrg = org;
    next();
  } catch (err) {
    next(err);
  }
}

function notFound(res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

module.exports = { publicOrg };
