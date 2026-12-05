// DAGI, the help assistant (C90). Answers come from the FAQ and tutorials SASO staff wrote: worded by
// Claude Haiku 5.5 when the AI is on (C97, dagiAi.js), otherwise by DAGI's free word matching.
//   GET  /dagi               the full page: the conversation, tutorials, every FAQ, "My questions"
//   GET  /dagi/entries/:id   one FAQ answer or tutorial
//   POST /dagi/ask           ask DAGI (anyone); answered from dagi_faqs, kept in the session only
//   POST /dagi/handoff       pass a question to SASO staff (login required, C8 style)
// Mounted in app.js at /dagi. Plain forms + Post/Redirect/Get: works without JavaScript.
const express = require('express');
const dagiModel = require('../models/dagiModel');
const dagiAi = require('../dagiAi');
const userModel = require('../models/userModel');
const { requireLogin } = require('../middleware/auth');
const { notify } = require('../notify');
const { rateLimit } = require('../middleware/security');

// C92 item 6: DAGI questions (20 per 5 minutes) and questions passed to SASO staff (5 per hour)
const askLimit = rateLimit('dagi-ask', 20, 5);
const handoffLimit = rateLimit('dagi-handoff', 5, 60);

const router = express.Router();
const MAX_TURNS = 4;          // the last questions kept in the session
const MAX_OPEN = 5;           // open questions one student may have waiting
const ANSWER_SNIPPET = 700;   // characters of an answer kept in the session for the floating panel

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// Only a path of this site, e.g. "/events?org=2" (never "//evil.com" or "https://..."): no open redirect.
// DAGI's own POST addresses (e.g. after a 422 on /dagi/ask) go back to the DAGI page.
function localPath(value) {
  const v = String(value ?? '');
  if (!/^\/(?!\/)[\w\-./?=&%]*$/.test(v) || v.length > 200 || v.startsWith('/dagi/')) return '/dagi';
  return v;
}

// What DAGI says to one question. Stored in the session as a small snapshot so the floating panel can show it
// on every page without a database query.
function replyTo(question, entries) {
  if (dagiModel.words(question).length === 0) {
    return { q: question, greeting: true, related: [] };
  }
  const { best, related } = dagiModel.match(question, entries);
  const rel = related.map((e) => ({ id: e.id, title: e.question }));
  if (!best) return { q: question, unsure: true, related: rel };
  return {
    q: question,
    id: best.id,
    kind: best.kind,
    title: best.question,
    text: best.kind === 'tutorial' ? null : String(best.answer).slice(0, ANSWER_SNIPPET),
    steps: best.kind === 'tutorial' ? dagiModel.steps(best) : null,
    link: best.link,
    related: rel
  };
}

// C97: an AI answer, worded from the FAQ. It names the entry it used, so the student can open the full,
// staff-written answer; "related" still comes from the word matching.
function aiTurn(question, ai, entries, related) {
  const source = entries.find((e) => e.id === ai.entryId) || null;
  return {
    q: question,
    ai: ai.kind || 'faq',   // 'faq', 'general' (marked, not from the FAQ) or 'followup' (DAGI asks back)
    id: source ? source.id : null,
    title: source ? source.question : null,
    text: ai.text,
    steps: null,
    link: source ? source.link : null,
    related: ai.kind === 'followup' ? [] : related.filter((r) => !source || r.id !== source.id)
  };
}

async function renderPage(req, res, status, extra = {}) {
  const entries = await dagiModel.listEntries();
  res.status(status).render('dagi/index', {
    title: 'DAGI · Help',
    tutorials: entries.filter((e) => e.kind === 'tutorial').map((e) => ({ ...e, stepList: dagiModel.steps(e) })),
    faqs: entries.filter((e) => e.kind === 'faq'),
    turns: req.session.dagi || [],
    myQuestions: req.user ? await dagiModel.listForUser(req.user.id) : [],
    askErrors: extra.askErrors || [],
    handoffErrors: extra.handoffErrors || [],
    oldQuestion: extra.oldQuestion || '',
    oldHandoff: extra.oldHandoff ?? ((req.session.dagi || []).find((t) => t.unsure) || {}).q ?? ''
  });
}

router.get('/', async (req, res, next) => {
  try {
    await renderPage(req, res, 200);
  } catch (err) {
    next(err);
  }
});

router.get('/entries/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const entry = id ? await dagiModel.findEntry(id) : null;
    if (!entry) return notFound(res);
    res.render('dagi/entry', { title: entry.question, entry, stepList: dagiModel.steps(entry) });
  } catch (err) {
    next(err);
  }
});

router.post('/ask', askLimit, async (req, res, next) => {
  try {
    const question = String(req.body.question ?? '').trim();
    if (question === '' || question.length > 300) {
      return renderPage(req, res, 422, { askErrors: ['Type a question for DAGI (up to 300 characters).'], oldQuestion: question.slice(0, 300) });
    }
    const entries = await dagiModel.listEntries();
    let turn = replyTo(question, entries);
    if (!turn.greeting) {
      // C97: the AI answer when there is one; otherwise (AI off, limit reached, not in the FAQ, an error)
      // the word-matching answer above stays
      const ai = await dagiAi.ask(question, entries, req.session.dagi || []);
      if (ai && ai.text) turn = aiTurn(question, ai, entries, turn.related);
    }
    req.session.dagi = [...(req.session.dagi || []), turn].slice(-MAX_TURNS);
    req.session.dagiOpen = true;   // the floating panel opens on the next page, showing the answer
    const back = localPath(req.body.back);
    res.redirect(303, back === '/dagi' ? '/dagi#latest' : `${back.split('#')[0]}#dagi`);
  } catch (err) {
    next(err);
  }
});

router.post('/clear', (req, res) => {
  req.session.dagi = [];
  res.redirect(303, localPath(req.body.back));
});

router.post('/handoff', requireLogin, handoffLimit, async (req, res, next) => {
  try {
    const question = String(req.body.question ?? '').trim();
    const errors = [];
    if (question.length < 5 || question.length > 500) errors.push('Write your question for SASO staff (5 to 500 characters).');
    else if ((await dagiModel.listForUser(req.user.id)).filter((q) => q.status === 'open').length >= MAX_OPEN) {
      errors.push(`You already have ${MAX_OPEN} questions waiting for SASO. Please wait for their replies first.`);
    }
    if (errors.length > 0) return renderPage(req, res, 422, { handoffErrors: errors, oldHandoff: question.slice(0, 500) });
    await dagiModel.createQuestion(req.user.id, question);
    // Every SASO staff member is told (in-app + e-mail); a notification problem never breaks the action
    for (const staffId of await userModel.listSasoStaffIds()) {
      await notify(staffId, 'DAGI passed a student question to SASO.', '/saso/dagi', ['Open it to reply. You can save your reply as a new FAQ entry.']);
    }
    req.session.flash = { type: 'success', message: 'Sent to SASO staff. You will be notified when they reply.' };
    res.redirect(303, '/dagi#my-questions');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.localPath = localPath;
