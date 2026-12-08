// Officer elections, SASO's side (C93, C93a, C93b, C93d). Mounted in app.js with sasoStaff.
// The SASO head sees every organization's election, drafts too; SASO staff only once it is published.
// Only the SASO head:
//   - creates the election and sets the voting dates (C93d): a draft nobody else sees;
//   - hands it to the council, whose President or Secretary then enters the candidates SASO approved;
//   - names the 3 COMELEC members (active members of that organization, not candidates);
//   - publishes the election (and unpublishes it to fix a mistake, before anyone votes);
//   - C118: starts voting today instead of on the planned date ("Start voting now");
//   - gives more voting days when fewer than 50% + 1 of the members voted;
//   - proclaims the winners once the COMELEC has certified the count (ties: the SASO office decides).
// The winners become officers of the NEXT school year (C81): they get their officer pages only when the
// SASO head starts that year, after graduation, so the current officers finish their term.
const express = require('express');
const electionModel = require('../models/electionModel');
const organizationModel = require('../models/organizationModel');
const orgMemberModel = require('../models/orgMemberModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');
const { requireRole } = require('../middleware/auth');
const { removeUploadedPhoto } = require('../middleware/upload');

const router = express.Router();
const headOnly = requireRole('saso_admin');
const STUDENT_NO = /^[A-Za-z0-9-]{4,20}$/;
const { isoDate, isValidDate, yearEnd } = electionModel;

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// CSPC elections are held about three weeks before May 31, so the form suggests May 10 to May 12
function suggestedDates(schoolYear) {
  const end = new Date(`${yearEnd(schoolYear)}T00:00:00`);
  const starts = new Date(end);
  starts.setDate(end.getDate() - 21);
  const ends = new Date(starts);
  ends.setDate(starts.getDate() + 2);
  return { votingStarts: isoDate(starts), votingEnds: isoDate(ends) };
}

// Real dates, not in the past, end not before start, voting over by the last day of the school year
function dateErrors(old, schoolYear) {
  const errors = [];
  if (!isValidDate(old.votingStarts) || !isValidDate(old.votingEnds)) {
    errors.push('Enter both voting dates.');
    return errors;
  }
  if (old.votingStarts < isoDate(new Date())) errors.push('Voting cannot start in the past.');
  if (old.votingEnds < old.votingStarts) errors.push('Voting must end on or after the day it starts.');
  if (old.votingEnds > yearEnd(schoolYear)) {
    errors.push(`Voting must end by the last day of the school year (May 31, ${schoolYear.slice(5, 9)}).`);
  }
  return errors;
}

function readDates(body) {
  return { votingStarts: String(body.votingStarts ?? '').trim(), votingEnds: String(body.votingEnds ?? '').trim() };
}

// The list, and for the SASO head the "New election" form: organizations without an election for next year
async function renderList(req, res, status = 200, errors = [], old = {}) {
  const schoolYear = req.app.locals.schoolYearOf();
  const isAdmin = req.user.role === 'saso_admin';
  const elections = await electionModel.listForSaso(schoolYear, isAdmin);
  const taken = new Set(elections.map((e) => e.org_id));
  const orgs = isAdmin ? (await organizationModel.listActiveNames()).filter((o) => !taken.has(o.id)) : [];
  res.status(status).render('saso/elections/index', {
    title: 'Officer elections', elections, orgs, isAdmin, schoolYear,
    termYear: orgMemberModel.nextSchoolYear(schoolYear), errors,
    old: { orgId: '', ...suggestedDates(schoolYear), ...old }
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderList(req, res);
  } catch (err) {
    next(err);
  }
});

// ---------- Create (SASO head, C93d): a draft only the head sees until it is handed over ----------
router.post('/', headOnly, async (req, res, next) => {
  try {
    const schoolYear = req.app.locals.schoolYearOf();
    const old = { orgId: String(req.body.orgId ?? '').trim(), ...readDates(req.body) };
    const errors = [];
    const orgId = /^[1-9]\d*$/.test(old.orgId) ? Number(old.orgId) : null;
    // SASO oversees every organization, so the head may choose any one that is listed publicly
    const org = orgId ? (await organizationModel.listActiveNames()).find((o) => o.id === orgId) : null;
    if (!org) errors.push('Choose an organization from the list.');
    errors.push(...dateErrors(old, schoolYear));
    if (errors.length > 0) return renderList(req, res, 422, errors, old);
    const termYear = orgMemberModel.nextSchoolYear(schoolYear);
    let id;
    try {
      id = await electionModel.create({
        orgId: org.id, schoolYear, termYear, votingStarts: old.votingStarts, votingEnds: old.votingEnds, createdBy: req.user.id
      });
    } catch (err) {
      // UNIQUE (org_id, term_year): one election per organization per term
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return renderList(req, res, 422, [`${org.acronym} already has an election for ${termYear}.`], old);
    }
    await auditModel.record(req, 'saso.election.create', { orgId: org.id, targetType: 'election', targetId: id, details: `${old.votingStarts} to ${old.votingEnds}` });
    req.session.flash = { type: 'success', message: `${org.acronym} election created. Only you see it. Hand it to the council when the candidates are approved.` };
    res.redirect(303, `/saso/elections/${id}`);
  } catch (err) {
    next(err);
  }
});

// C93b: a draft (not published) is the SASO head's only; SASO staff get 404 like any record not theirs
async function findElection(req) {
  const id = /^[1-9]\d*$/.test(req.params.id) ? Number(req.params.id) : null;
  const election = id ? await electionModel.findById(id) : null;
  if (!election) return null;
  return election.status === 'draft' && req.user.role !== 'saso_admin' ? null : election;
}

async function renderElection(req, res, election, status = 200, errors = [], form = {}) {
  const candidates = await electionModel.listCandidates(election.id);
  const results = electionModel.resultsByPosition(candidates, election.voted);
  // The proclaim form starts with each clear winner chosen; a tie or no votes has no default
  const choice = form.choice || Object.fromEntries(results.map((r) => [r.position, r.clearWinner ? String(r.clearWinner.id) : '']));
  res.status(status).render('saso/elections/show', {
    title: `${election.org_acronym} election ${election.term_year}`,
    election,
    // Counts only after voting ends (no early results)
    results: ['closed', 'proclaimed'].includes(election.phase) ? results : [],
    candidates,
    comelec: await electionModel.listComelec(election.id),
    comelecSize: electionModel.COMELEC_SIZE,
    quorum: electionModel.quorumOf(election.eligible),
    hasQuorum: electionModel.hasQuorum(election),
    choice,
    old: {
      studentNo: form.studentNo || '',
      votingStarts: form.votingStarts || election.voting_starts,
      votingEnds: form.votingEnds || (election.phase === 'draft' ? election.voting_ends : '')
    },
    isAdmin: req.user.role === 'saso_admin',
    errors
  });
}

router.get('/:id', async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    await renderElection(req, res, election);
  } catch (err) {
    next(err);
  }
});

// ---------- Draft: dates, hand over, delete (SASO head, C93d) ----------
router.post('/:id/dates', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    const old = readDates(req.body);
    const errors = dateErrors(old, election.school_year);
    if (errors.length > 0) return renderElection(req, res, election, 422, errors, old);
    if (!(await electionModel.updateDates(election.id, election.org_id, old.votingStarts, old.votingEnds))) {
      return renderElection(req, res, election, 422, ['The dates can be changed only before the election is published.'], old);
    }
    await auditModel.record(req, 'saso.election.dates', { orgId: election.org_id, targetType: 'election', targetId: election.id, details: `${old.votingStarts} to ${old.votingEnds}` });
    req.session.flash = { type: 'success', message: 'Voting dates saved.' };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// The council's President and Secretary now see the draft and enter the approved candidates
router.post('/:id/handover', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    if (!(await electionModel.handOver(election.id))) {
      req.session.flash = { type: 'error', message: 'This election was already handed to the council.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    await auditModel.record(req, 'saso.election.handover', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    for (const userId of await electionModel.listCouncilEntererIds(election.org_id, election.school_year)) {
      await notify(userId, `SASO opened the ${election.org_acronym} election (${election.term_year}) for you: enter the approved candidates.`, '/manage/elections');
    }
    req.session.flash = { type: 'success', message: `Handed to ${election.org_acronym}. Its President and Secretary can now enter the approved candidates. Members still see nothing until you publish.` };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// Only a draft (nobody has voted); the candidates' photos go with it
router.post('/:id/delete', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    const photos = (await electionModel.listCandidates(election.id)).map((c) => c.photo_path).filter(Boolean);
    if (!(await electionModel.removeDraft(election.id, election.org_id))) {
      req.session.flash = { type: 'error', message: 'Only an election that is not published can be deleted.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    photos.forEach(removeUploadedPhoto);
    await auditModel.record(req, 'saso.election.delete', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    req.session.flash = { type: 'success', message: 'Election deleted.' };
    res.redirect(303, '/saso/elections');
  } catch (err) {
    next(err);
  }
});

// ---------- COMELEC (SASO head) ----------
router.post('/:id/comelec', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    const studentNo = String(req.body.studentNo ?? '').trim().toUpperCase();
    const errors = [];
    if (election.status === 'proclaimed' || election.certified_at) errors.push('The COMELEC can no longer change: the count was certified.');
    else if (Number(election.comelec_count) >= electionModel.COMELEC_SIZE) errors.push(`The COMELEC already has ${electionModel.COMELEC_SIZE} members. Remove one first.`);
    const student = STUDENT_NO.test(studentNo) ? await userModel.findByStudentNo(studentNo) : null;
    if (errors.length === 0) {
      if (!student) errors.push(`No active student account has the student number "${studentNo}".`);
      else if (!(await electionModel.isActiveMember(election.org_id, student.id, election.school_year))) {
        errors.push(`${student.first_name} ${student.last_name} is not an active member of ${election.org_acronym} this school year.`);
      } else if (await electionModel.isCandidate(election.id, student.id)) {
        errors.push(`${student.first_name} ${student.last_name} is a candidate, so cannot be on the COMELEC.`);
      }
    }
    if (errors.length > 0) return renderElection(req, res, election, 422, errors, { studentNo });
    try {
      await electionModel.addComelec(election.id, student.id, req.user.id);
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      return renderElection(req, res, election, 422, [`${student.first_name} ${student.last_name} is already on the COMELEC.`], { studentNo });
    }
    await auditModel.record(req, 'saso.election.comelec', { orgId: election.org_id, targetType: 'election', targetId: election.id, details: `add ${studentNo}` });
    await notify(student.id, `The SASO head named you to the COMELEC of the ${election.org_acronym} election (${election.term_year}).`, `/elections/${election.id}`);
    req.session.flash = { type: 'success', message: `${student.first_name} ${student.last_name} added to the COMELEC.` };
    res.redirect(303, `/saso/elections/${election.id}#comelec`);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comelec/:userId/remove', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    const userId = /^[1-9]\d*$/.test(req.params.userId) ? Number(req.params.userId) : null;
    if (!election || !userId) return notFound(res);
    if (!(await electionModel.removeComelec(election.id, userId))) return notFound(res);
    await auditModel.record(req, 'saso.election.comelec', { orgId: election.org_id, targetType: 'election', targetId: election.id, details: `remove user ${userId}` });
    req.session.flash = { type: 'success', message: 'Removed from the COMELEC.' };
    res.redirect(303, `/saso/elections/${election.id}#comelec`);
  } catch (err) {
    next(err);
  }
});

// ---------- Publish (SASO head, C93b): needs a candidate and the COMELEC of 3; every member is told ----------
router.post('/:id/open', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    if (!(await electionModel.open(election.id))) {
      req.session.flash = { type: 'error', message: 'Before publishing: the council must enter at least one candidate, the COMELEC needs 3 members, and voting must not have ended.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    await auditModel.record(req, 'saso.election.publish', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    const dates = `${req.app.locals.formatDate(election.voting_starts)} to ${req.app.locals.formatDate(election.voting_ends)}`;
    for (const userId of await electionModel.listVoterIds(election.org_id, election.school_year)) {
      await notify(userId, `${election.org_acronym} election: vote for your ${election.term_year} officers, ${dates}.`, '/elections');
    }
    req.session.flash = { type: 'success', message: 'Election published. Every member was told the dates; they see the ballot when voting starts.' };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// C118: start voting today instead of on the planned date (e.g. SASO moves the election earlier)
router.post('/:id/start-now', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    if (!(await electionModel.startNow(election.id))) {
      req.session.flash = { type: 'error', message: 'Voting can be started early only on a published election whose voting has not started yet.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    await auditModel.record(req, 'saso.election.start_now', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    const ends = req.app.locals.formatDate(election.voting_ends);
    for (const userId of await electionModel.listVoterIds(election.org_id, election.school_year)) {
      await notify(userId, `${election.org_acronym} election: voting is open now, until ${ends}.`, '/elections');
    }
    req.session.flash = { type: 'success', message: 'Voting started today. Every member was told, and they can vote now.' };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// Unpublish to fix a mistake: only while nobody has voted
router.post('/:id/draft', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    if (!(await electionModel.backToDraft(election.id))) {
      req.session.flash = { type: 'error', message: 'Someone has already voted, so the election can no longer be unpublished.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    await auditModel.record(req, 'saso.election.unpublish', { orgId: election.org_id, targetType: 'election', targetId: election.id });
    req.session.flash = { type: 'success', message: 'Election unpublished. Only you and the council\'s President and Secretary see it until you publish it again.' };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- More voting days when fewer than 50% + 1 voted (SASO head) ----------
router.post('/:id/extend', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    const votingEnds = String(req.body.votingEnds ?? '').trim();
    const errors = [];
    if (election.phase !== 'closed' || election.certified_at) errors.push('Voting can be extended only after it ends and before the count is certified.');
    else if (electionModel.hasQuorum(election)) errors.push('Enough members voted; the count can be certified as it is.');
    else if (!isValidDate(votingEnds)) errors.push('Enter the new last day of voting.');
    else if (votingEnds < isoDate(new Date())) errors.push('The new last day cannot be in the past.');
    else if (votingEnds > yearEnd(election.school_year)) errors.push(`Voting must end by May 31, ${election.school_year.slice(5, 9)}.`);
    if (errors.length > 0) return renderElection(req, res, election, 422, errors, { votingEnds });
    if (!(await electionModel.extendVoting(election.id, votingEnds))) return renderElection(req, res, election, 422, ['This election cannot be extended now.'], { votingEnds });
    await auditModel.record(req, 'saso.election.extend', { orgId: election.org_id, targetType: 'election', targetId: election.id, details: `until ${votingEnds}` });
    const until = req.app.locals.formatDate(votingEnds);
    for (const userId of await electionModel.listVoterIds(election.org_id, election.school_year)) {
      await notify(userId, `${election.org_acronym} election: voting is extended until ${until}. Not enough members have voted yet.`, `/elections/${election.id}`);
    }
    req.session.flash = { type: 'success', message: `Voting extended until ${until}. Every member was told.` };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

// ---------- Proclaim (SASO head only) ----------
// For each position: one of the candidates with the MOST votes (the only choice when it is a tie), or
// "vacant". The SASO head cannot pick someone who got fewer votes: the server checks it, not the form.
router.post('/:id/proclaim', headOnly, async (req, res, next) => {
  try {
    const election = await findElection(req);
    if (!election) return notFound(res);
    let message = null;
    if (election.phase === 'proclaimed') message = 'The winners were already proclaimed.';
    else if (election.phase !== 'closed') message = 'Voting has not ended yet.';
    else if (!electionModel.hasQuorum(election)) message = 'Fewer than 50% + 1 of the members voted: the count does not count. Extend the voting instead.';
    else if (!election.certified_at) message = 'The COMELEC has not certified the count yet.';
    if (message) {
      req.session.flash = { type: 'error', message };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    const candidates = await electionModel.listCandidates(election.id);
    const results = electionModel.resultsByPosition(candidates, election.voted);
    const org = { id: election.org_id, category: election.org_category };
    const choice = {};
    const winners = [];
    const errors = [];
    for (const r of results) {
      const value = String(req.body[`win_${r.position}`] ?? '');
      choice[r.position] = value;
      if (value === 'vacant') continue;
      const leader = r.leaders.find((c) => String(c.id) === value);
      if (leader) winners.push({ candidateId: leader.id, userId: leader.user_id, position: r.position });
      else errors.push(`${req.app.locals.positionTitle(r.position, org)}: choose the candidate with the most votes, or "Leave vacant".`);
    }
    if (errors.length > 0) return renderElection(req, res, election, 422, errors, { choice });

    if (!(await electionModel.proclaim(election, winners, req.user.id))) {
      req.session.flash = { type: 'error', message: 'This election is no longer waiting for a proclamation.' };
      return res.redirect(303, `/saso/elections/${election.id}`);
    }
    await auditModel.record(req, 'saso.election.proclaim', {
      orgId: election.org_id, targetType: 'election', targetId: election.id,
      details: `${election.term_year}: ${winners.length} winner${winners.length === 1 ? '' : 's'}, turnout ${election.voted}/${election.eligible}`
    });
    for (const w of winners) {
      await notify(w.userId,
        `Congratulations! SASO proclaimed you ${req.app.locals.positionTitle(w.position, org)} of ${election.org_acronym} for ${election.term_year}.`,
        `/elections/${election.id}`,
        ['You take office when SASO starts the new school year, after graduation. Until then the current officers finish their term.']);
    }
    const winnerIds = new Set(winners.map((w) => w.userId));
    for (const userId of await electionModel.listVoterIds(election.org_id, election.school_year)) {
      if (!winnerIds.has(userId)) await notify(userId, `${election.org_acronym} election results are out.`, `/elections/${election.id}`);
    }
    req.session.flash = {
      type: 'success',
      message: `Winners proclaimed. They are saved as ${election.org_acronym}'s officers for ${election.term_year} and take office when that school year starts.`
    };
    res.redirect(303, `/saso/elections/${election.id}`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
