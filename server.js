// Starts the web server. The app itself is built in app.js, so the automated tests can use it
// without opening a port (C38). Run with: npm start (or npm run dev while coding).
const app = require('./app');
const { startReminders } = require('./reminders');

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`SSC system running at http://localhost:${PORT}`);
});

// Node stops a request after 5 minutes by default. A 250 MB video (C21) on slow Wi-Fi can
// take longer, so uploads get up to 30 minutes.
server.requestTimeout = 30 * 60 * 1000;

// Day-before event reminders (C49): checked now and every hour. Started here, not in app.js,
// so the automated tests never send any on their own.
startReminders();
