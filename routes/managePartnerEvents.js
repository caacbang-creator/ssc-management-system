// Co-hosted events (C59), seen from the INVITED organization.
// Mounted in app.js with requireOrgRole('pro', 'vp_internal', 'president').
//   PRO, VP, President: see the invitations and the events this organization co-hosts
//   VP Internal, President: accept or decline an invitation
//   co-host officers: see a co-hosted event's registrants (read only; only the lead edits the event)
// Every query has req.org.id in it, so another organization's invitation or event is a 404.
const express = require('express');
const eventPartnerModel = require('../models/eventPartnerModel');
const eventModel = require('../models/eventModel');
const { notify } = require('../notify');
const { requireOrgRole } = require('../middleware/auth');

const router = express.Router();
const answerersOnly = requireOrgRole('vp_internal', 'president');

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const invitations = await eventPartnerModel.listForPartnerOrg(req.org.id);
    res.render('manage/partner-events/index', { title: 'Co-hosted events', invitations });
  } catch (err) {
    next(err);
  }
});

// accepted / declined. respond() has org_id and status = 'invited' in its WHERE.
async function answer(req, res, next, status) {
  try {
    const partnerId = parseId(req.params.partnerId);
    const invitation = partnerId ? await eventPartnerModel.findForPartnerOrg(req.org.id, partnerId) : null;
    if (!invitation) return notFound(res);
    const changed = await eventPartnerModel.respond(req.org.id, partnerId, status, req.user.id);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'This invitation was already answered.' };
      return res.redirect(303, '/manage/partner-events');
    }
    // Tell the lead organization's author of the event
    await notify(invitation.created_by, `${invitation.partner_acronym} ${status} the invitation to "${invitation.title}".`,
      `/manage/events/${invitation.event_id}`);
    req.session.flash = {
      type: 'success',
      message: status === 'accepted' ? `You are now a ${invitation.partner_type} of "${invitation.title}".` : 'Invitation declined.'
    };
    res.redirect(303, '/manage/partner-events');
  } catch (err) {
    next(err);
  }
}

router.post('/:partnerId/accept', answerersOnly, (req, res, next) => answer(req, res, next, 'accepted'));
router.post('/:partnerId/decline', answerersOnly, (req, res, next) => answer(req, res, next, 'declined'));

// A co-hosted event and its registrants. findForCoHost JOINs event_partners with this organization
// and status 'accepted': an invitation not accepted yet, or someone else's event, is a 404.
router.get('/events/:eventId', async (req, res, next) => {
  try {
    const eventId = parseId(req.params.eventId);
    const event = eventId ? await eventModel.findForCoHost(req.org.id, eventId) : null;
    if (!event) return notFound(res);
    const registrants = event.partner_type === 'co-host'
      ? await eventModel.listRegistrantsForCoHost(req.org.id, eventId)
      : null;   // a partner is named on the event but does not see the list
    res.render('manage/partner-events/show', { title: event.title, event, registrants });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
