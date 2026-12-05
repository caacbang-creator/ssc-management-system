// Officer elections, the member's side (C93, C93a). Mounted in app.js with requireLogin.
// A member sees an election of their organization only once the SASO head has published it (C93b) AND
// voting has started. They vote once, and see the results after SASO proclaims the winners.
// The 3 COMELEC members (named by the SASO head) see it as soon as it is published, watch the turnout,
// see the count when voting ends, and certify it so the SASO head can proclaim.
// Anyone else gets 404, like any record that is not theirs.
const express = require('express');
const electionModel = require('../models/electionModel');
const auditModel = require('../models/auditModel');

const router = express.Router();

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

router.get('/', async (req, res, next) => {
  try {
    const elections = await electionModel.listForMember(req.user.id, req.app.locals.schoolYearOf());
    res.render('elections/index', { title: 'Elections', elections });
  } catch (err) {
    next(err);
  }
});

// The election and whether this user is on its COMELEC; null when they may not see it
async function findForMember(req) {
  const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
  const election = id ? await electionModel.findById(id) : null;
  // C93b: a draft is seen only by the council officers who enter it and the SASO head, never here
  if (!election || election.status === 'draft') return null;
  if (!(await electionModel.isActiveMember(election.org_id, req.user.id, election.school_year))) return null;
  election.isComelec = await electionModel.isComelec(election.id, req.user.id);
  if (election.isComelec) return election;
  return ['voting', 'closed', 'proclaimed'].includes(election.phase) ? election : null;
}

async function renderElection(req, res, election, status = 200, errors = [], old = {}) {
  const candidates = await electionModel.listCandidates(election.id);
  // Positions in ballot order, each with its candidates (names in alphabetical order)
  const ballot = [];
  for (const c of candidates) {
    let group = ballot.find((g) => g.position === c.position);
    if (!group) ballot.push(group = { position: c.position, candidates: [] });
    group.candidates.push(c);
  }
  // Members see the counts after the proclamation; the COMELEC as soon as voting has ended
  const showCount = election.phase === 'proclaimed' || (election.isComelec && election.phase === 'closed');
  res.status(status).render('elections/show', {
    title: `${election.org_acronym} election ${election.term_year}`,
    election,
    ballot,
    votedAt: await electionModel.votedAt(election.id, req.user.id),
    results: showCount ? electionModel.resultsByPosition(candidates, election.voted) : [],
    quorum: electionModel.quorumOf(election.eligible),
    hasQuorum: electionModel.hasQuorum(election),
    comelec: election.isComelec ? await electionModel.listComelec(election.id) : [],
    errors,
    old
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const election = await findForMember(req);
    if (!election) return notFound(res);
    await renderElection(req, res, election);
  } catch (err) {
    next(err);
  }
});

// ---------- Voting ----------
// One choice per position (a candidate or "abstain"), all required, plus a final tick. Every chosen id
// must be a candidate of THIS election for THAT position: a typed id of another election is refused.
router.post('/:id/vote', async (req, res, next) => {
  try {
    const election = await findForMember(req);
    if (!election) return notFound(res);
    if (election.phase !== 'voting') {
      req.session.flash = { type: 'error', message: 'Voting is not open right now.' };
      return res.redirect(303, `/elections/${election.id}`);
    }
    if (await electionModel.votedAt(election.id, req.user.id)) {
      req.session.flash = { type: 'info', message: 'You have already voted in this election. Each member votes once.' };
      return res.redirect(303, `/elections/${election.id}`);
    }

    const candidates = await electionModel.listCandidates(election.id);
    const positions = [...new Set(candidates.map((c) => c.position))];
    const old = {};
    const chosen = [];
    const errors = [];
    for (const position of positions) {
      const value = String(req.body[`vote_${position}`] ?? '');
      old[position] = value;
      const title = req.app.locals.positionTitle(position, { id: election.org_id, category: election.org_category });
      if (value === 'abstain') continue;
      const candidate = candidates.find((c) => String(c.id) === value && c.position === position);
      if (!candidate) errors.push(`${title}: choose a candidate, or "Abstain".`);
      else chosen.push(candidate.id);
    }
    if (req.body.confirm !== 'yes') errors.push('Tick the box to confirm your choices. You can vote only once.');
    if (errors.length > 0) return renderElection(req, res, election, 422, errors, old);

    // The transaction refuses a second ballot (two tabs, a double click): primary key (election_id, user_id)
    if (!(await electionModel.castBallot(election.id, req.user.id, chosen))) {
      req.session.flash = { type: 'info', message: 'You have already voted in this election. Each member votes once.' };
      return res.redirect(303, `/elections/${election.id}`);
    }
    // The audit log records THAT the member voted, never the choices (secret ballot)
    await auditModel.record(req, 'election.vote', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    req.session.flash = { type: 'success', message: 'Thank you for voting! Your ballot was counted. The results come out when SASO proclaims the winners.' };
    res.redirect(303, `/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- COMELEC: certify the count ----------
// Only a COMELEC member of THIS election, after voting ends, and only when at least 50% + 1 of the
// members voted (C93a). One certification is enough; it names who certified.
router.post('/:id/certify', async (req, res, next) => {
  try {
    const election = await findForMember(req);
    if (!election) return notFound(res);
    if (!election.isComelec) return res.status(403).render('errors/403', { title: 'Access denied' });
    let message = null;
    if (election.phase !== 'closed') message = 'The count can be certified only after voting ends.';
    else if (election.certified_at) message = 'The count was already certified.';
    else if (!electionModel.hasQuorum(election)) message = `Not enough members voted (${election.voted} of ${election.eligible}; ${electionModel.quorumOf(election.eligible)} needed). The count cannot be certified.`;
    else if (req.body.confirm !== 'yes') message = 'Tick the box to confirm that you checked the count.';
    if (message || !(await electionModel.certify(election.id, req.user.id))) {
      req.session.flash = { type: 'error', message: message || 'The count was already certified.' };
      return res.redirect(303, `/elections/${election.id}`);
    }
    await auditModel.record(req, 'election.certify', {
      orgId: election.org_id, targetType: 'election', targetId: election.id, details: `turnout ${election.voted}/${election.eligible}`
    });
    req.session.flash = { type: 'success', message: 'Count certified. The SASO head can now proclaim the winners.' };
    res.redirect(303, `/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
