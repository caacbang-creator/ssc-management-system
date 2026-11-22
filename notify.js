// Tells one user that something happened to their own submission or request (FR-NOT-01, C37):
// an in-app notification (the inbox in the header) AND an e-mail.
// Like mailer.js it never throws: the action the officer just did has already succeeded, and a
// notification problem is only logged. Routes call it with await but never need a try/catch.
const notificationModel = require('./models/notificationModel');
const userModel = require('./models/userModel');
const mailer = require('./mailer');

// userId: who is told · message: one short sentence (also the e-mail subject) · link: a local path
// lines: optional extra lines for the e-mail body only
async function notify(userId, message, link, lines = []) {
  if (!userId) return;
  try {
    await notificationModel.create(userId, message, link);
    const contact = await userModel.findContact(userId);   // locked accounts get no e-mail
    if (contact) mailer.notify(contact.email, message, [`Hi ${contact.first_name},`, message, ...lines], link);
  } catch (err) {
    console.error(`[notify] failed for user ${userId}: ${err.message}`);
  }
}

// The same, but nobody is told about their own action (e.g. a President approving their own draft)
async function notifyAuthor(req, authorId, message, link, lines) {
  if (authorId && authorId !== req.user.id) await notify(authorId, message, link, lines);
}

module.exports = { notify, notifyAuthor };
