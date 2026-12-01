// Public pages of ONE organization (About, News, Events, Officers, Documents) read it from ?org=.
// Every organization's content stays inside that organization (C46): without ?org= the visitor is
// sent to the organization list to choose one, instead of seeing the SSC's or everyone's content.
// Anything that is not a whole number, or an organization that is pending or inactive, is a 404.
//
// res.locals.publicOrg also tells nav.ejs to show that organization's own menu bar.
const organizationModel = require('../models/organizationModel');

async function publicOrg(req, res, next) {
  try {
    const raw = req.query.org;
    if (raw === undefined) return res.redirect('/orgs');
    if (!/^[1-9]\d{0,9}$/.test(String(raw))) return notFound(res);
    const org = await organizationModel.findPublicById(Number(raw));
    if (!org) return notFound(res);
    req.publicOrg = org;
    res.locals.publicOrg = org;
    next();
  } catch (err) {
    next(err);
  }
}

// For a page of one record (an announcement, an event, a document): the organization comes from
// the record itself, never from the address, so the bar always matches what is shown.
async function useOrg(res, orgId) {
  const org = await organizationModel.findPublicById(orgId);
  if (org) res.locals.publicOrg = org;
  return org;
}

// Concerns and Services belong to the SSC only (C29), so they show the SSC's bar.
async function sscOrg(req, res, next) {
  try {
    await useOrg(res, organizationModel.SSC_ORG_ID);
    next();
  } catch (err) {
    next(err);
  }
}

function notFound(res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

module.exports = { publicOrg, useOrg, sscOrg };
