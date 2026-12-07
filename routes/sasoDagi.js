// DAGI for SASO staff (C90): reply to the questions DAGI passed on, and write the FAQ and tutorials DAGI
// answers from. Mounted in app.js at /saso/dagi with sasoStaff (moderators and the head).
//   GET  /                        ?tab=open|answered|faq
//   POST /questions/:id/reply     reply once; optionally save the reply as a new FAQ entry
//   GET  /faqs/new, POST /faqs    add an entry
//   GET  /faqs/:id/edit, POST /faqs/:id, POST /faqs/:id/delete
const express = require('express');
const dagiModel = require('../models/dagiModel');
const auditModel = require('../models/auditModel');
const { notify } = require('../notify');

const router = express.Router();
const TABS = ['open', 'answered', 'faq'];

function parseId(value) {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

function notFound(res) {
  return res.status(404).render('errors/404', { title: 'Page not found' });
}

// C113: true when entry "id" is "ancestorId" or one of its follow-ups (at any depth). Used to refuse a loop
// such as A follow-up of B while B is a follow-up of A.
function isWithin(id, ancestorId, entries) {
  const seen = new Set();
  let current = entries.find((e) => e.id === id);
  while (current && !seen.has(current.id)) {
    if (current.id === ancestorId) return true;
    seen.add(current.id);
    current = entries.find((e) => e.id === current.parent_id);
  }
  return false;
}

// The entries an entry may be a follow-up of: every other entry except its own follow-ups
function parentChoices(entries, selfId) {
  return entries.filter((e) => !selfId || !isWithin(e.id, selfId, entries));
}

// One FAQ entry from a form: allow-listed kind, lengths matching the columns, a link only to this site,
// C113: an optional "follow-up of" that must be an existing entry and must not make a loop
function readEntry(body, entries = [], selfId = null) {
  const parentText = String(body.parent_id ?? '').trim();
  const e = {
    kind: String(body.kind ?? '').trim(),
    question: String(body.question ?? '').trim(),
    answer: String(body.answer ?? '').replace(/\r\n/g, '\n').trim(),
    keywords: String(body.keywords ?? '').trim(),
    link: String(body.link ?? '').trim(),
    parent_id: parentText === '' ? null : parseId(parentText)
  };
  const errors = [];
  if (parentText !== '' && (!e.parent_id || !parentChoices(entries, selfId).some((p) => p.id === e.parent_id))) {
    errors.push('Choose a question from the list for "Follow-up of", or leave it as a main question.');
  }
  if (!dagiModel.KINDS.includes(e.kind)) errors.push('Choose FAQ or tutorial.');
  if (e.question.length < 5 || e.question.length > 200) errors.push('Write the question or tutorial title (5 to 200 characters).');
  if (e.answer.length < 5 || e.answer.length > 3000) errors.push('Write the answer (5 to 3,000 characters). For a tutorial, put one step on each line.');
  if (e.keywords.length > 300) errors.push('Keywords can be up to 300 characters.');
  if (e.link !== '' && !/^\/(?!\/)[\w\-./?=&%]*$/.test(e.link)) errors.push('The link must be a page of this system, starting with "/" (for example /events).');
  if (e.link.length > 200) errors.push('The link can be up to 200 characters.');
  return { entry: e, errors };
}

async function renderIndex(req, res, status, tab, extra = {}) {
  res.status(status).render('saso/dagi/index', {
    title: 'DAGI questions and FAQ',
    tab,
    questions: tab === 'faq' ? [] : await dagiModel.listQuestions(tab),
    entries: tab === 'faq' ? await dagiModel.listEntries() : [],
    openCount: await dagiModel.countOpen(),
    replyErrors: extra.replyErrors || {},
    oldReply: extra.oldReply || {}
  });
}

router.get('/', async (req, res, next) => {
  try {
    const tab = TABS.includes(req.query.tab) ? req.query.tab : 'open';
    await renderIndex(req, res, 200, tab);
  } catch (err) {
    next(err);
  }
});

router.post('/questions/:id/reply', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const question = id ? await dagiModel.findQuestion(id) : null;
    if (!question) return notFound(res);
    const reply = String(req.body.reply ?? '').replace(/\r\n/g, '\n').trim();
    const saveFaq = req.body.save_faq === '1';
    const errors = [];
    if (reply.length < 2 || reply.length > 2000) errors.push('Write a reply (up to 2,000 characters).');
    let faq = null;
    if (saveFaq) {
      const read = readEntry({ kind: 'faq', question: req.body.faq_question, answer: reply, keywords: req.body.faq_keywords, link: '' });
      faq = read.entry;
      errors.push(...read.errors.filter((e) => !e.startsWith('Write the answer')));
    }
    if (errors.length > 0) {
      return renderIndex(req, res, 422, 'open', {
        replyErrors: { [id]: errors },
        oldReply: { [id]: { reply, saveFaq, faqQuestion: String(req.body.faq_question ?? ''), faqKeywords: String(req.body.faq_keywords ?? '') } }
      });
    }
    const changed = await dagiModel.answerQuestion(id, reply, req.user.id);
    if (changed === 0) {
      req.session.flash = { type: 'error', message: 'That question was already answered.' };
      return res.redirect(303, '/saso/dagi');
    }
    if (faq) await dagiModel.createEntry(faq, req.user.id);
    await auditModel.record(req, 'saso.dagi.reply', { targetType: 'dagi_question', targetId: id, details: saveFaq ? 'saved as FAQ' : null });
    await notify(question.user_id, 'SASO replied to the question you asked DAGI.', '/dagi#my-questions', [reply]);
    req.session.flash = { type: 'success', message: saveFaq ? 'Reply sent and saved as a new FAQ entry. DAGI can answer it now.' : 'Reply sent.' };
    res.redirect(303, '/saso/dagi');
  } catch (err) {
    next(err);
  }
});

// ---------- FAQ and tutorials ----------
// The entry form, with the list of entries it may be a follow-up of (C113)
async function renderForm(res, status, entry, errors, isNew) {
  const entries = await dagiModel.listEntries();
  res.status(status).render('saso/dagi/form', {
    title: isNew ? 'New DAGI entry' : 'Edit DAGI entry', entry, errors, isNew, parents: parentChoices(entries, isNew ? null : entry.id)
  });
}

router.get('/faqs/new', async (req, res, next) => {
  try {
    await renderForm(res, 200, { kind: 'faq' }, [], true);
  } catch (err) {
    next(err);
  }
});

router.post('/faqs', async (req, res, next) => {
  try {
    const { entry, errors } = readEntry(req.body, await dagiModel.listEntries());
    if (errors.length > 0) return renderForm(res, 422, entry, errors, true);
    const id = await dagiModel.createEntry(entry, req.user.id);
    await auditModel.record(req, 'saso.dagi.create', { targetType: 'dagi_faq', targetId: id });
    req.session.flash = { type: 'success', message: 'Saved. DAGI can answer it now.' };
    res.redirect(303, '/saso/dagi?tab=faq');
  } catch (err) {
    next(err);
  }
});

router.get('/faqs/:id/edit', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const entry = id ? await dagiModel.findEntry(id) : null;
    if (!entry) return notFound(res);
    await renderForm(res, 200, entry, [], false);
  } catch (err) {
    next(err);
  }
});

router.post('/faqs/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id || !(await dagiModel.findEntry(id))) return notFound(res);
    const { entry, errors } = readEntry(req.body, await dagiModel.listEntries(), id);
    if (errors.length > 0) return renderForm(res, 422, { ...entry, id }, errors, false);
    await dagiModel.updateEntry(id, entry, req.user.id);
    await auditModel.record(req, 'saso.dagi.update', { targetType: 'dagi_faq', targetId: id });
    req.session.flash = { type: 'success', message: 'Saved.' };
    res.redirect(303, '/saso/dagi?tab=faq');
  } catch (err) {
    next(err);
  }
});

router.post('/faqs/:id/delete', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const changed = id ? await dagiModel.removeEntry(id) : 0;
    if (changed === 0) return notFound(res);
    await auditModel.record(req, 'saso.dagi.delete', { targetType: 'dagi_faq', targetId: id });
    req.session.flash = { type: 'success', message: 'Entry deleted. DAGI no longer uses it.' };
    res.redirect(303, '/saso/dagi?tab=faq');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
