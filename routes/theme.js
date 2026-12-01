// Light / dark theme (C54, Round 1 critique "no light mode").
// The header's theme button is a small POST form. The choice is kept in the session (no JavaScript,
// no cookie code), and app.js puts it in res.locals.theme so head.ejs can write it on <html>.
const express = require('express');

const router = express.Router();

// The only accepted values (allow-list). Anything else is refused.
const THEMES = ['light', 'dark'];

router.post('/', (req, res) => {
  const theme = String(req.body.theme ?? '');
  if (!THEMES.includes(theme)) {
    return res.status(400).render('errors/403', {
      title: 'Invalid theme',
      status: 400,
      reason: 'That theme does not exist. Choose light or dark.'
    });
  }
  req.session.theme = theme;
  // Back to the page the button was on (Post/Redirect/Get). Same rule as /preferences/sidebar:
  // only a path on THIS site ('/events?page=2'); anything else ('//evil.example', 'https://...') goes home.
  const back = String(req.body.returnTo ?? '');
  const safe = /^\/(?!\/)[A-Za-z0-9/_\-.?=&%]*$/.test(back) ? back : '/';
  res.redirect(303, safe);
});

module.exports = { router, THEMES };
