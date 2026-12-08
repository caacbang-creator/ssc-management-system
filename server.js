// Starts the web server. The app itself is built in app.js, so the automated tests can use it
// without opening a port (C38). Run with: npm start (or npm run dev while coding).
const app = require('./app');
const { startReminders } = require('./reminders');

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`SSC system running at http://localhost:${PORT}`);
  // C92: signing in needs the e-mailed code. Online without a mail server nobody could sign in,
  // so say it loudly in the host's log (on your own computer the code is printed in this log instead).
  if (!require('./mailer').configured) {
    console.log(process.env.NODE_ENV === 'production'
      ? '[C92] WARNING: SMTP_HOST is not set, so sign-in codes cannot be e-mailed and NOBODY can sign in. Set the SMTP_* values.'
      : '[C92] No mail server: sign-in codes are printed here as "[dev] sign-in code for ...".');
  }
});

// Node stops a request after 5 minutes by default. A 250 MB video (C21) on slow Wi-Fi can
// take longer, so uploads get up to 30 minutes.
server.requestTimeout = 30 * 60 * 1000;

// Day-before event reminders (C49): checked now and every hour. Started here, not in app.js,
// so the automated tests never send any on their own.
startReminders();

// C120: load the 18+ photo detector now (in its own thread), so the first upload does not wait for it
require('./imageCheck').warmUp();
