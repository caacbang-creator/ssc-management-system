// All SQL for elections, election_candidates, election_voters and election_comelec (C93, C93a).
//
// Secret ballot: a vote only adds 1 to the chosen candidate's `votes` count, and election_voters keeps
// WHO voted (never for whom). So the turnout is known and nobody votes twice, but no table, log or
// person can tell how one member voted.
const pool = require('../db');
const { writeOfficers } = require('./orgMemberModel');

// The phase, worked out from the status and today's date (the database's clock):
// draft -> upcoming (published, voting not started) -> voting -> closed (count, certify, proclaim) -> proclaimed
const PHASE = `CASE
    WHEN e.status = 'draft' THEN 'draft'
    WHEN e.status = 'proclaimed' THEN 'proclaimed'
    WHEN CURDATE() < e.voting_starts THEN 'upcoming'
    WHEN CURDATE() <= e.voting_ends THEN 'voting'
    ELSE 'closed' END`;

// Active members of the organization in the year the election is held = who may vote
const ELIGIBLE = `(SELECT COUNT(*) FROM org_members m JOIN users u ON u.id = m.user_id
    WHERE m.org_id = e.org_id AND m.school_year = e.school_year AND m.status = 'active' AND u.is_active = 1)`;
const VOTED = '(SELECT COUNT(*) FROM election_voters v WHERE v.election_id = e.id)';
const COMELEC_COUNT = '(SELECT COUNT(*) FROM election_comelec k WHERE k.election_id = e.id)';

const COLUMNS = `e.id, e.org_id, e.school_year, e.term_year, e.voting_starts, e.voting_ends, e.status,
    e.handed_over_at, e.certified_at, e.proclaimed_at, ${PHASE} AS phase, ${ELIGIBLE} AS eligible, ${VOTED} AS voted,
    ${COMELEC_COUNT} AS comelec_count,
    o.name AS org_name, o.acronym AS org_acronym, o.category AS org_category,
    CONCAT(cu.first_name, ' ', cu.last_name) AS certified_by_name,
    CONCAT(p.first_name, ' ', p.last_name) AS proclaimed_by_name`;
const FROM = `FROM elections e
    JOIN organizations o ON o.id = e.org_id
    LEFT JOIN users cu ON cu.id = e.certified_by
    LEFT JOIN users p ON p.id = e.proclaimed_by`;

const COMELEC_SIZE = 3;

// ---------- Rules without SQL ----------
// C93a: the count is valid only when at least 50% + 1 of the members voted (3 members -> 2, 6 -> 4)
function quorumOf(eligible) {
  return Math.floor(Number(eligible) / 2) + 1;
}
function hasQuorum(election) {
  return Number(election.voted) >= quorumOf(election.eligible);
}

// 'YYYY-MM-DD' of a Date in local time
function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// A real calendar date typed as YYYY-MM-DD ('2027-02-30' is refused)
function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00`);
  return !Number.isNaN(d.getTime()) && isoDate(d) === value;
}
// A school year ends on May 31 ('2026-2027' -> '2027-05-31')
function yearEnd(schoolYear) {
  return `${schoolYear.slice(5, 9)}-05-31`;
}

// Groups the candidates by position: votes, abstentions (voters who chose nobody for it), the leaders.
// A position has a clear winner only when ONE candidate has the most votes and that is above 0;
// otherwise (a tie, or nobody got a vote) the SASO office decides, or leaves it vacant.
function resultsByPosition(candidates, voted) {
  const groups = new Map();
  for (const c of candidates) {
    if (!groups.has(c.position)) groups.set(c.position, []);
    groups.get(c.position).push(c);
  }
  return [...groups].map(([position, list]) => {
    const total = list.reduce((sum, c) => sum + c.votes, 0);
    const top = Math.max(...list.map((c) => c.votes));
    const leaders = list.filter((c) => c.votes === top);
    return {
      position,
      candidates: [...list].sort((a, b) => b.votes - a.votes),
      total,
      abstained: Math.max(0, Number(voted) - total),
      leaders,
      clearWinner: leaders.length === 1 && top > 0 ? leaders[0] : null
    };
  });
}

// ---------- Elections ----------
// The election of one organization for one term (the officers' page). null = none yet.
async function findForTerm(orgId, termYear) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE e.org_id = ? AND e.term_year = ?`, [orgId, termYear]);
  return rows[0] || null;
}

async function findById(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} ${FROM} WHERE e.id = ?`, [id]);
  return rows[0] || null;
}

async function create({ orgId, schoolYear, termYear, votingStarts, votingEnds, createdBy }) {
  const [result] = await pool.query(
    `INSERT INTO elections (org_id, school_year, term_year, voting_starts, voting_ends, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [orgId, schoolYear, termYear, votingStarts, votingEnds, createdBy]
  );
  return result.insertId;
}

// Only a draft can change; org_id in the WHERE so another organization's election is never touched
async function updateDates(id, orgId, votingStarts, votingEnds) {
  const [result] = await pool.query(
    "UPDATE elections SET voting_starts = ?, voting_ends = ? WHERE id = ? AND org_id = ? AND status = 'draft'",
    [votingStarts, votingEnds, id, orgId]
  );
  return result.affectedRows;
}

// C93d: the SASO head lets the council (President or Secretary) see the draft and enter the candidates
async function handOver(id) {
  const [result] = await pool.query(
    "UPDATE elections SET handed_over_at = NOW() WHERE id = ? AND status = 'draft' AND handed_over_at IS NULL",
    [id]
  );
  return result.affectedRows;
}

async function removeDraft(id, orgId) {
  const [result] = await pool.query("DELETE FROM elections WHERE id = ? AND org_id = ? AND status = 'draft'", [id, orgId]);
  return result.affectedRows;
}

// ---------- Candidates (entered by the President or Secretary after SASO approved the filing) ----------
async function listCandidates(electionId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.user_id, c.position, c.platform, c.photo_path, c.votes, c.is_winner,
            u.first_name, u.last_name, u.student_no, u.program, u.year_level
     FROM election_candidates c JOIN users u ON u.id = c.user_id
     WHERE c.election_id = ?
     ORDER BY FIELD(c.position, 'president', 'vp_internal', 'secretary', 'treasurer', 'auditor', 'pro', 'property_custodian'),
              u.last_name, u.first_name`,
    [electionId]
  );
  return rows;
}

// Is this user an active member of the organization in that school year? (candidates, COMELEC, voters)
async function isActiveMember(orgId, userId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT 1 FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.user_id = ? AND m.school_year = ? AND m.status = 'active' AND u.is_active = 1`,
    [orgId, userId, schoolYear]
  );
  return rows.length > 0;
}

async function isCandidate(electionId, userId) {
  const [rows] = await pool.query('SELECT 1 FROM election_candidates WHERE election_id = ? AND user_id = ?', [electionId, userId]);
  return rows.length > 0;
}

// UNIQUE (election_id, user_id): a second position for the same person is refused (ER_DUP_ENTRY)
async function addCandidate(electionId, userId, position, platform, photoPath = null) {
  await pool.query(
    'INSERT INTO election_candidates (election_id, user_id, position, platform, photo_path) VALUES (?, ?, ?, ?, ?)',
    [electionId, userId, position, platform || null, photoPath]
  );
}

// C93c: one candidate of this organization's election, while it is a draft (to change or remove the photo)
async function findDraftCandidate(electionId, orgId, candidateId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.photo_path FROM election_candidates c JOIN elections e ON e.id = c.election_id
     WHERE c.id = ? AND c.election_id = ? AND e.org_id = ? AND e.status = 'draft'`,
    [candidateId, electionId, orgId]
  );
  return rows[0] || null;
}

async function setCandidatePhoto(candidateId, photoPath) {
  await pool.query('UPDATE election_candidates SET photo_path = ? WHERE id = ?', [photoPath, candidateId]);
}

// Only while the election is a draft, and only in this organization's election
async function removeCandidate(electionId, orgId, candidateId) {
  const [result] = await pool.query(
    `DELETE c FROM election_candidates c JOIN elections e ON e.id = c.election_id
     WHERE c.id = ? AND c.election_id = ? AND e.org_id = ? AND e.status = 'draft'`,
    [candidateId, electionId, orgId]
  );
  return result.affectedRows;
}

// ---------- COMELEC (named by the SASO head) ----------
async function listComelec(electionId) {
  const [rows] = await pool.query(
    `SELECT k.user_id, u.first_name, u.last_name, u.student_no
     FROM election_comelec k JOIN users u ON u.id = k.user_id
     WHERE k.election_id = ? ORDER BY u.last_name, u.first_name`,
    [electionId]
  );
  return rows;
}

async function isComelec(electionId, userId) {
  const [rows] = await pool.query('SELECT 1 FROM election_comelec WHERE election_id = ? AND user_id = ?', [electionId, userId]);
  return rows.length > 0;
}

// The primary key (election_id, user_id) refuses the same person twice (ER_DUP_ENTRY); the route
// checks the limit of 3, membership and "not a candidate"
async function addComelec(electionId, userId, sasoUserId) {
  await pool.query('INSERT INTO election_comelec (election_id, user_id, appointed_by) VALUES (?, ?, ?)',
    [electionId, userId, sasoUserId]);
}

// Replaced only before the count is certified
async function removeComelec(electionId, userId) {
  const [result] = await pool.query(
    `DELETE k FROM election_comelec k JOIN elections e ON e.id = k.election_id
     WHERE k.election_id = ? AND k.user_id = ? AND e.certified_at IS NULL AND e.status <> 'proclaimed'`,
    [electionId, userId]
  );
  return result.affectedRows;
}

// ---------- Publishing (the SASO head, C93b) ----------
// draft -> open: needs a candidate, the full COMELEC of 3, and a voting end that has not passed
async function open(id) {
  const [result] = await pool.query(
    `UPDATE elections e SET e.status = 'open'
     WHERE e.id = ? AND e.status = 'draft' AND e.handed_over_at IS NOT NULL AND e.voting_ends >= CURDATE()
       AND EXISTS (SELECT 1 FROM election_candidates c WHERE c.election_id = e.id)
       AND ${COMELEC_COUNT} = ?`,
    [id, COMELEC_SIZE]
  );
  return result.affectedRows;
}

// C118: the SASO head starts voting today instead of on the planned date. Only a published election whose
// voting has not started yet (and whose end date is still ahead); the end date does not change.
async function startNow(id) {
  const [result] = await pool.query(
    `UPDATE elections SET voting_starts = CURDATE()
     WHERE id = ? AND status = 'open' AND voting_starts > CURDATE() AND voting_ends >= CURDATE()`,
    [id]
  );
  return result.affectedRows;
}

// open -> draft (the SASO head), to fix a mistake: only while nobody has voted yet
async function backToDraft(id) {
  const [result] = await pool.query(
    `UPDATE elections e SET e.status = 'draft'
     WHERE e.id = ? AND e.status = 'open'
       AND NOT EXISTS (SELECT 1 FROM election_voters v WHERE v.election_id = e.id)`,
    [id]
  );
  return result.affectedRows;
}

// Who to tell that voting is open or that the results are out
async function listVoterIds(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.user_id FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active' AND u.is_active = 1`,
    [orgId, schoolYear]
  );
  return rows.map((r) => r.user_id);
}

// C93d: who is told when the SASO head hands the election over: the council's President and Secretary now
async function listCouncilEntererIds(orgId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT m.user_id FROM org_members m JOIN users u ON u.id = m.user_id
     WHERE m.org_id = ? AND m.school_year = ? AND m.status = 'active' AND m.position IN ('president', 'secretary')
       AND u.is_active = 1`,
    [orgId, schoolYear]
  );
  return rows.map((r) => r.user_id);
}

// ---------- Voting ----------
async function votedAt(electionId, userId) {
  const [rows] = await pool.query('SELECT voted_at FROM election_voters WHERE election_id = ? AND user_id = ?', [electionId, userId]);
  return rows[0] ? rows[0].voted_at : null;
}

// One ballot in ONE transaction: mark the member as voted (the primary key refuses a second ballot),
// then add 1 to each chosen candidate. candidateIds were checked by the route against this election.
// Returns false when this member had already voted.
async function castBallot(electionId, userId, candidateIds) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    try {
      await conn.query('INSERT INTO election_voters (election_id, user_id) VALUES (?, ?)', [electionId, userId]);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        await conn.rollback();
        return false;
      }
      throw err;
    }
    if (candidateIds.length > 0) {
      const [result] = await conn.query(
        'UPDATE election_candidates SET votes = votes + 1 WHERE election_id = ? AND id IN (?)',
        [electionId, candidateIds]
      );
      if (result.affectedRows !== candidateIds.length) throw new Error('A ballot named a candidate of another election');
    }
    await conn.commit();
    return true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ---------- After voting ----------
// The SASO head gives more time when the turnout is below 50% + 1 (the votes already cast stay)
async function extendVoting(id, newEnd) {
  const [result] = await pool.query(
    `UPDATE elections SET voting_ends = ?
     WHERE id = ? AND status = 'open' AND certified_at IS NULL AND voting_ends < CURDATE()`,
    [newEnd, id]
  );
  return result.affectedRows;
}

// A COMELEC member certifies the count once voting has ended (the route checks the turnout)
async function certify(id, userId) {
  const [result] = await pool.query(
    `UPDATE elections SET certified_by = ?, certified_at = NOW()
     WHERE id = ? AND status = 'open' AND voting_ends < CURDATE() AND certified_at IS NULL`,
    [userId, id]
  );
  return result.affectedRows;
}

// ---------- Lists ----------
// The elections a member can see (C93a, C93b): of their organizations, held this school year, published by
// the SASO head, and only once voting has started. COMELEC members see theirs as soon as it is published.
async function listForMember(userId, schoolYear) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS},
            (SELECT voted_at FROM election_voters v WHERE v.election_id = e.id AND v.user_id = ?) AS my_voted_at,
            EXISTS (SELECT 1 FROM election_comelec k WHERE k.election_id = e.id AND k.user_id = ?) AS is_comelec
     ${FROM}
     JOIN org_members me ON me.org_id = e.org_id AND me.school_year = e.school_year AND me.user_id = ? AND me.status = 'active'
     WHERE e.school_year = ?
       AND ((e.status <> 'draft' AND CURDATE() >= e.voting_starts)
            OR (e.status <> 'draft' AND EXISTS (SELECT 1 FROM election_comelec k WHERE k.election_id = e.id AND k.user_id = ?)))
     ORDER BY FIELD(${PHASE}, 'voting', 'closed', 'upcoming', 'draft', 'proclaimed'), e.voting_starts`,
    [userId, userId, userId, schoolYear, userId]
  );
  return rows;
}

// SASO: every election this school year, waiting ones first. Drafts only for the SASO head (C93b, C93d): the head
// creates it, hands it to the council, names the COMELEC and publishes; SASO staff see an election only once it is published.
async function listForSaso(schoolYear, withDrafts) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} ${FROM}
     WHERE e.school_year = ? AND (? OR e.status <> 'draft')
     ORDER BY FIELD(${PHASE}, 'closed', 'draft', 'voting', 'upcoming', 'proclaimed'), o.acronym`,
    [schoolYear, Boolean(withDrafts)]
  );
  return rows;
}

// ---------- Proclaiming (SASO head) ----------
// open + voting ended + certified -> proclaimed, the winners marked, and the winners saved as officers of
// the term year (C81), all in ONE transaction. winners = [{ candidateId, userId, position }].
// Returns 0 when the election was not waiting for a proclamation.
async function proclaim(election, winners, sasoUserId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `UPDATE elections SET status = 'proclaimed', proclaimed_by = ?, proclaimed_at = NOW()
       WHERE id = ? AND status = 'open' AND voting_ends < CURDATE() AND certified_at IS NOT NULL`,
      [sasoUserId, election.id]
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return 0;
    }
    if (winners.length > 0) {
      await conn.query('UPDATE election_candidates SET is_winner = 1 WHERE election_id = ? AND id IN (?)',
        [election.id, winners.map((w) => w.candidateId)]);
      await writeOfficers(conn, election.org_id, election.term_year, winners, sasoUserId);
    }
    await conn.commit();
    return 1;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  COMELEC_SIZE, quorumOf, hasQuorum, isoDate, isValidDate, yearEnd, resultsByPosition,
  findForTerm, findById, create, updateDates, handOver, removeDraft,
  listCandidates, isActiveMember, isCandidate, addCandidate, removeCandidate, findDraftCandidate, setCandidatePhoto,
  listComelec, isComelec, addComelec, removeComelec,
  open, startNow, backToDraft, listVoterIds, listCouncilEntererIds,
  votedAt, castBallot,
  extendVoting, certify,
  listForMember, listForSaso,
  proclaim
};
