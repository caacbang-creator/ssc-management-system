// Starts the web server. The app itself is built in app.js, so the automated tests can use it
// without opening a port (C38). Run with: npm start (or npm run dev while coding).
const app = require('./app');

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`SSC system running at http://localhost:${PORT}`);
});

// Node stops a request after 5 minutes by default. A 250 MB video (C21) on slow Wi-Fi can
// take longer, so uploads get up to 30 minutes.
server.requestTimeout = 30 * 60 * 1000;
