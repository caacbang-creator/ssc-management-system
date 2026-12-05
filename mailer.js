// E-mail notifications (W13, decision C37): the one third-party service.
// send() NEVER throws and routes do not wait for it, so a mail server that is down or slow
// can never break or delay the action the user just did.
// Without SMTP_HOST in .env (the demo, the tests) nothing is sent: the message is only logged.
const nodemailer = require('nodemailer');

const configured = Boolean(process.env.SMTP_HOST);
const transport = configured
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,   // 465 = TLS from the start; 587 = STARTTLS
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    connectionTimeout: 10000
  })
  : null;

// The site's address in links, e.g. https://ssc.example.edu.ph (no trailing slash)
const SITE_URL = (process.env.SITE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');

// C92: without a mail server (the demo on your own computer, the tests) the last messages are kept in
// memory, so a test can read a sign-in code the way a person reads their mailbox. Never in production.
const outbox = [];
function keep(to, subject, lines) {
  if (process.env.NODE_ENV === 'production') return;
  outbox.push({ to, subject, lines });
  if (outbox.length > 50) outbox.shift();
}

// to: an e-mail address; lines: the body as an array of short lines; link: a path such as '/profile'
async function send(to, subject, lines, link) {
  if (!to) return false;
  const text = [...lines, '', link ? `Open: ${SITE_URL}${link}` : '', '', 'CSPC Student Organizations (automatic message, please do not reply)'].join('\n');
  if (!configured) {
    // Only the receiver and subject: the log is not a copy of people's mail
    console.log(`[mail] not configured, would send to ${to}: ${subject}`);
    keep(to, subject, lines);
    return false;
  }
  try {
    await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
    return true;
  } catch (err) {
    console.error(`[mail] failed to send to ${to}: ${err.message}`);
    return false;
  }
}

// For routes: start sending and move on (the promise never rejects, see send())
function notify(to, subject, lines, link) {
  send(to, subject, lines, link);
}

module.exports = { send, notify, configured, outbox };
