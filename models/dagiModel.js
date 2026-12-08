// DAGI, the help assistant (C90, C113). Free and local: no AI service. DAGI compares the words of a question with
// the FAQ and tutorials SASO staff wrote (dagi_faqs) and shows the best staff-written answer. When nothing
// matches well enough, it says so and offers to pass the question to SASO staff (dagi_questions).
// All SQL for both tables is here; match() is a plain function so it can be tested without a database.
const pool = require('../db');

const KINDS = ['faq', 'tutorial'];
const MIN_SCORE = 2;      // below this, DAGI says it is not sure (one keyword hit is enough) (tested in tests/dagi.test.js)
const MAX_RELATED = 3;

// Words that say nothing about the topic (English and Filipino), ignored when matching
const STOPWORDS = new Set(`a an the and or but if to of in on at for from by with about into is are was were be been
am do does did doing can could should would will shall may might must i me my we our us you your they their it its
this that these those there here what which who whom whose when where why how please hi hello hey thanks thank ok
okay need want get got just also so not no yes any some all ang ng mga sa na po ba ko ako ikaw ka mo ano paano saan
kailan bakit sino kung at ay yung nga lang din rin kayo kami namin natin tayo ito iyan iyon pag para may wala meron`
  .split(/\s+/).filter(Boolean));

// C113: words people use for the same thing (Filipino, short forms) -> one word DAGI knows
const SYNONYMS = {
  sali: 'join', sumali: 'join', sasali: 'join', pasok: 'join', enrol: 'join', enroll: 'join',
  org: 'organization', orgs: 'organization', club: 'organization', clubs: 'organization',
  hiram: 'borrow', humiram: 'borrow', manghiram: 'borrow', loan: 'borrow', lend: 'borrow',
  reklamo: 'concern', complaint: 'concern', sumbong: 'concern',
  pw: 'password', pass: 'password', passcode: 'password', acct: 'account',
  pic: 'photo', pfp: 'photo', dp: 'photo', picture: 'photo', avatar: 'photo', litrato: 'photo',
  cert: 'certificate', signup: 'register', sign: 'register', magparehistro: 'register',
  gaano: 'long', matagal: 'long', ilang: 'many', bayad: 'fee', fees: 'fee', payment: 'fee'
};

// 'approve', 'approved', 'approves' and 'approving' all become 'approv'; 'joining' -> 'join'
function stem(w) {
  let s = w;
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

// 'How do I JOIN Organizations?' -> ['join', 'organization']
function words(text) {
  return String(text ?? '').toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => stem(SYNONYMS[w] || w));
}

// The entries DAGI should prefer after it answered contextId (C113): that entry's follow-ups first,
// then the entry itself, its parent and its other follow-ups. Map of id -> bonus points.
function contextBonus(contextId, entries) {
  const bonus = new Map();
  const ctx = contextId ? entries.find((e) => e.id === contextId) : null;
  if (!ctx) return bonus;
  for (const e of entries) {
    if (e.parent_id === ctx.id) bonus.set(e.id, 3);
    else if (e.id === ctx.id || e.id === ctx.parent_id || (ctx.parent_id && e.parent_id === ctx.parent_id)) bonus.set(e.id, 1);
  }
  return bonus;
}

// The follow-up questions SASO linked to an entry, in the order they were written
function followUpsOf(entryId, entries) {
  return entries.filter((e) => e.parent_id === entryId).sort((a, b) => a.id - b.id);
}

// Scores every entry against the question:
//   +2 for each question word found in the entry's keywords, +1 for each found in its title,
//   +3 for each multi-word keyword (e.g. "field trip") that appears whole in the question,
//   C113: + a bonus when the entry follows on from DAGI's last answer (contextId), only if a word matched.
// Returns { best, related, score } where best is null when the top score is below MIN_SCORE.
function match(question, entries, contextId = null) {
  const asked = [...new Set(words(question))];
  const askedText = ` ${words(question).join(' ')} `;
  const bonus = contextBonus(contextId, entries);
  const scored = entries.map((e) => {
    const keywordList = String(e.keywords || '').split(',').map((k) => words(k).join(' ')).filter(Boolean);
    const keywordWords = new Set(keywordList.flatMap((k) => k.split(' ')));
    const titleWords = new Set(words(e.question));
    let score = 0;
    for (const w of asked) {
      if (keywordWords.has(w)) score += 2;
      if (titleWords.has(w)) score += 1;
    }
    for (const phrase of keywordList) {
      if (phrase.includes(' ') && askedText.includes(` ${phrase} `)) score += 3;
    }
    if (score > 0 && bonus.has(e.id)) score += bonus.get(e.id);
    return { entry: e, score, titleSize: titleWords.size };
  // A tie goes to the shorter, more focused title: "what is SASO?" -> "What is SASO?", not a long question
  // that only mentions SASO. Then the older entry.
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score || a.titleSize - b.titleSize || a.entry.id - b.entry.id);

  const top = scored[0];
  if (!top || top.score < MIN_SCORE) {
    return { best: null, score: top ? top.score : 0, related: scored.slice(0, MAX_RELATED).map((s) => s.entry) };
  }
  return { best: top.entry, score: top.score, related: scored.slice(1, 1 + MAX_RELATED).filter((s) => s.score >= MIN_SCORE).map((s) => s.entry) };
}

// Steps of a tutorial: one per line
function steps(entry) {
  return String(entry.answer).split('\n').map((s) => s.trim()).filter(Boolean);
}

// ---------- dagi_faqs ----------
const FAQ_COLUMNS = 'id, kind, question, answer, keywords, link, parent_id, updated_at';

async function listEntries() {
  const [rows] = await pool.query(`SELECT ${FAQ_COLUMNS} FROM dagi_faqs ORDER BY kind, id`);
  return rows;
}

async function findEntry(id) {
  const [rows] = await pool.query(`SELECT ${FAQ_COLUMNS} FROM dagi_faqs WHERE id = ?`, [id]);
  return rows[0] || null;
}

async function createEntry(e, userId) {
  const [result] = await pool.query(
    'INSERT INTO dagi_faqs (kind, question, answer, keywords, link, parent_id, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [e.kind, e.question, e.answer, e.keywords, e.link || null, e.parent_id || null, userId]
  );
  return result.insertId;
}

async function updateEntry(id, e, userId) {
  const [result] = await pool.query(
    'UPDATE dagi_faqs SET kind = ?, question = ?, answer = ?, keywords = ?, link = ?, parent_id = ?, updated_by = ? WHERE id = ?',
    [e.kind, e.question, e.answer, e.keywords, e.link || null, e.parent_id || null, userId, id]
  );
  return result.affectedRows;
}

async function removeEntry(id) {
  const [result] = await pool.query('DELETE FROM dagi_faqs WHERE id = ?', [id]);
  return result.affectedRows;
}

// ---------- dagi_questions (handed to SASO staff) ----------
async function createQuestion(userId, question) {
  const [result] = await pool.query('INSERT INTO dagi_questions (user_id, question) VALUES (?, ?)', [userId, question]);
  return result.insertId;
}

// The student's own questions (ownership inside the SQL)
async function listForUser(userId) {
  const [rows] = await pool.query(
    `SELECT id, question, status, reply, answered_at, created_at FROM dagi_questions
     WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );
  return rows;
}

async function listQuestions(status) {
  const [rows] = await pool.query(
    `SELECT q.id, q.user_id, q.question, q.status, q.reply, q.created_at, q.answered_at,
            u.first_name, u.last_name, u.student_no, CONCAT(s.first_name, ' ', s.last_name) AS answered_by_name
     FROM dagi_questions q
     JOIN users u ON u.id = q.user_id
     LEFT JOIN users s ON s.id = q.answered_by
     WHERE q.status = ?
     ORDER BY q.created_at ${status === 'open' ? 'ASC' : 'DESC'}
     LIMIT 100`,
    [status]
  );
  return rows;
}

async function findQuestion(id) {
  const [rows] = await pool.query('SELECT id, user_id, question, status FROM dagi_questions WHERE id = ?', [id]);
  return rows[0] || null;
}

// open -> answered, once ("AND status = 'open'": a second reply changes nothing)
async function answerQuestion(id, reply, staffId) {
  const [result] = await pool.query(
    "UPDATE dagi_questions SET status = 'answered', reply = ?, answered_by = ?, answered_at = NOW() WHERE id = ? AND status = 'open'",
    [reply, staffId, id]
  );
  return result.affectedRows;
}

// For the superadmin's System page: how many entries, how many are follow-ups, how many questions wait
async function summary() {
  const [[row]] = await pool.query('SELECT COUNT(*) AS entries, COUNT(parent_id) AS followUps FROM dagi_faqs');
  return { entries: Number(row.entries), followUps: Number(row.followUps), open: Number(await countOpen()) };
}

async function countOpen() {
  const [[row]] = await pool.query("SELECT COUNT(*) AS n FROM dagi_questions WHERE status = 'open'");
  return row.n;
}

module.exports = {
  KINDS, MIN_SCORE, words, stem, match, steps, followUpsOf,
  listEntries, findEntry, createEntry, updateEntry, removeEntry,
  createQuestion, listForUser, listQuestions, findQuestion, answerQuestion, countOpen, summary
};
