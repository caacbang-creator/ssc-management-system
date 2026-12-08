// DAGI, the help assistant (C90, C113). Answers come only from the FAQ and tutorials SASO staff wrote, found by
// DAGI's free word matching (no AI service). Each answer offers the follow-up questions SASO linked to it.
//   GET  /dagi               the full page: the conversation, tutorials, every FAQ, "My questions"
//   GET  /dagi/entries/:id   one FAQ answer or tutorial
//   POST /dagi/ask           ask DAGI (anyone); answered from dagi_faqs, kept in the session only
//   POST /dagi/handoff       pass a question to SASO staff (login required, C8 style)
// Mounted in app.js at /dagi. Plain forms + Post/Redirect/Get: works without JavaScript.
const express = require('express');
const dagiModel = require('../models/dagiModel');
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
const MAX_FOLLOW_UPS = 4;     // follow-up buttons under one answer (C113)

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

const brief = (e) => ({ id: e.id, title: e.question });

// One staff-written answer as a turn. Its follow-up questions (C113) are offered as buttons, and are not
// repeated under "Related".
function answerTurn(question, entry, entries, related = []) {
  const followUps = dagiModel.followUpsOf(entry.id, entries).slice(0, MAX_FOLLOW_UPS);
  const shown = new Set([entry.id, ...followUps.map((f) => f.id)]);
  return {
    q: question,
    id: entry.id,
    kind: entry.kind,
    title: entry.question,
    text: entry.kind === 'tutorial' ? null : String(entry.answer).slice(0, ANSWER_SNIPPET),
    steps: entry.kind === 'tutorial' ? dagiModel.steps(entry) : null,
    link: entry.link,
    followUps: followUps.map(brief),
    related: related.filter((r) => !shown.has(r.id)).map(brief)
  };
}

// What DAGI says to one question. Stored in the session as a small snapshot so the floating panel can show it
// on every page without a database query. contextId = the entry DAGI answered last (C113): a short follow-up
// like "how long does it take?" is matched against that entry's follow-ups first.
function replyTo(question, entries, contextId) {
  if (dagiModel.words(question).length === 0) {
    return { q: question, greeting: true, related: [], followUps: [] };
  }
  const { best, related } = dagiModel.match(question, entries, contextId);
  if (best) return answerTurn(question, best, entries, related);
  // Not sure: offer the follow-ups of the last answer too, since the question was probably about it
  const ctxFollowUps = contextId ? dagiModel.followUpsOf(contextId, entries).slice(0, MAX_FOLLOW_UPS) : [];
  return { q: question, unsure: true, related: related.map(brief), followUps: ctxFollowUps.map(brief) };
}

// The entry DAGI answered last in this conversation (null when none)
function lastAnswerId(turns) {
  const answered = (turns || []).filter((t) => t.id);
  return answered.length > 0 ? answered[answered.length - 1].id : null;
}

async function renderPage(req, res, status, extra = {}) {
  const entries = await dagiModel.listEntries();
  res.status(status).render('dagi/index', {
    title: 'DAGI · Help',
    tutorials: entries.filter((e) => e.kind === 'tutorial').map((e) => ({ ...e, stepList: dagiModel.steps(e) })),
    // C113: top-level questions, each with the follow-ups SASO linked to it
    faqs: entries.filter((e) => e.kind === 'faq' && !entries.some((p) => p.id === e.parent_id))
      .map((e) => ({ ...e, followUps: dagiModel.followUpsOf(e.id, entries) })),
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
    const entries = await dagiModel.listEntries();
    // C113: a follow-up button sends the entry's id: DAGI answers exactly that entry
    const pickedId = parseId(String(req.body.entry ?? ''));
    const picked = pickedId ? entries.find((e) => e.id === pickedId) : null;
    let turn;
    if (picked) {
      turn = answerTurn(picked.question, picked, entries);
    } else {
      const question = String(req.body.question ?? '').trim();
      if (question === '' || question.length > 300) {
        return renderPage(req, res, 422, { askErrors: ['Type a question for DAGI (up to 300 characters).'], oldQuestion: question.slice(0, 300) });
      }
      turn = replyTo(question, entries, lastAnswerId(req.session.dagi));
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
    // C116: sent from the floating panel: stay on the same page, with the panel open
    const fromPanel = req.body.from === 'panel';
    const back = localPath(req.body.back);
    const panelBack = `${back.split('#')[0]}#dagi`;
    if (errors.length > 0) {
      if (fromPanel) {
        req.session.flash = { type: 'error', message: errors[0] };
        req.session.dagiOpen = true;
        return res.redirect(303, panelBack);
      }
      return renderPage(req, res, 422, { handoffErrors: errors, oldHandoff: question.slice(0, 500) });
    }
    await dagiModel.createQuestion(req.user.id, question);
    // Every SASO staff member is told (in-app + e-mail); a notification problem never breaks the action
    for (const staffId of await userModel.listSasoStaffIds()) {
      await notify(staffId, 'DAGI passed a student question to SASO.', '/saso/dagi', ['Open it to reply. You can save your reply as a new FAQ entry.']);
    }
    if (fromPanel) {
      // The "not sure" answer stops offering the button, and DAGI confirms inside the panel
      const turns = (req.session.dagi || []).map((t) => (t.unsure && t.q === question ? { ...t, handedOff: true } : t));
      turns.push({ q: 'Send my question to SASO staff.', sent: true, question });
      req.session.dagi = turns.slice(-MAX_TURNS);
      req.session.dagiOpen = true;
      return res.redirect(303, panelBack);
    }
    req.session.flash = { type: 'success', message: 'Sent to SASO staff. You will be notified when they reply.' };
    res.redirect(303, '/dagi#my-questions');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.localPath = localPath;
