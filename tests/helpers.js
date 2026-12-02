// Shared test helpers: log in as a seeded account and send forms with the CSRF token,
// exactly like a browser does. SuperTest runs the app without opening a port.
const { execFileSync } = require('child_process');
const path = require('path');
const request = require('supertest');

// Refuse to run against the demo (or any non-test) database
if (!String(process.env.DB_NAME).endsWith('_test')) {
  throw new Error(`Tests must use a *_test database, not "${process.env.DB_NAME}". Run them with npm test.`);
}

const app = require('../app');
const pool = require('../db');

const PASSWORD = process.env.SEED_PASSWORD;

// Fake seeded accounts (database/seed.js)
const ACCOUNTS = {
  sscPresident: 'jesumpay@my.cspc.edu.ph',
  sscVp: 'raabonal@my.cspc.edu.ph',
  sscPro: 'casalvadora@my.cspc.edu.ph',
  sscTreasurer: 'rjsernal@my.cspc.edu.ph',
  custodian: 'luronquillo@my.cspc.edu.ph',
  ccsPresident: 'mika.delapena@my.cspc.edu.ph',
  ccsTreasurer: 'rafael.odicta@my.cspc.edu.ph',
  ctdePresident: 'joshua.tan@my.cspc.edu.ph',
  member: 'paolo.reyes@my.cspc.edu.ph',
  student: 'aisha.mamalinta@my.cspc.edu.ph',
  liza: 'liza.ramos@my.cspc.edu.ph',
  sasoModerator: 'saso.staff.demo@cspc.edu.ph',
  sasoAdmin: 'saso.head.demo@cspc.edu.ph',
  superadmin: 'superadmin.demo@cspc.edu.ph'
};

function tokenIn(html) {
  const m = String(html).match(/name="_csrf" value="([0-9a-f]+)"/);
  return m ? m[1] : null;
}

// A visitor with a session and a CSRF token (not logged in)
async function visitor() {
  const agent = request.agent(app);
  agent.csrf = tokenIn((await agent.get('/login')).text);
  return agent;
}

async function login(name) {
  const agent = await visitor();
  const res = await agent.post('/login').type('form').send({ email: ACCOUNTS[name], password: PASSWORD, _csrf: agent.csrf });
  if (res.status !== 303 || res.headers.location === '/login') throw new Error(`login as ${name} failed (${res.status})`);
  // Login starts a new session, so the token changes: read it from a page with the logout form
  agent.csrf = tokenIn((await agent.get('/privacy')).text);
  return agent;
}

// POST a form with the agent's CSRF token
function post(agent, url, data = {}) {
  return agent.post(url).type('form').send({ _csrf: agent.csrf, ...data });
}

async function one(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows[0];
}

// Rebuild the test database (for test files that change many records)
function resetDatabase() {
  execFileSync(process.execPath, [path.join(__dirname, '..', 'database', 'seed.js')], {
    env: { ...process.env, DB_NAME: process.env.DB_NAME, UPLOADS_PRIVATE_DIR: 'uploads-private-test' },
    stdio: 'ignore'
  });
}

// C86: marks every required document of an activity as uploaded (fake file names), so a test can let
// SASO approve it without uploading ten files
async function completeEventDocuments(eventId) {
  for (const key of ['permission_to_conduct', 'proposal', 'budget', 'participants', 'program', 'house_rules',
    'responsibility_slip', 'cmo63', 'syllabus']) {
    await pool.query(
      "INSERT IGNORE INTO event_documents (event_id, doc_key, file_name, file_type) VALUES (?, ?, 'test.pdf', 'pdf')",
      [eventId, key]
    );
  }
}

module.exports = { app, pool, request, ACCOUNTS, visitor, login, post, one, tokenIn, resetDatabase, completeEventDocuments };
