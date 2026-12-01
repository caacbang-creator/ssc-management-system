// Google reCAPTCHA v2 "I'm not a robot" (decision C73). No npm package: the server asks Google with
// Node's built-in fetch whether the checkbox answer is real.
//
//   isEnabled()            true only when BOTH keys are in .env (off in development and in the tests)
//   checkRecaptcha(req)    null when the visitor passed (or the check is off), otherwise the message to show
//   recaptchaLocals        middleware: gives the forms the site key (public) through res.locals
//
// The SECRET key stays on the server and is never logged or sent to the browser.
// If Google cannot be reached, the form still works (W13: an outside service must never break the main
// action); the login rate limit (W12) still protects the site, and the problem is logged.
const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

function isEnabled() {
  return Boolean(process.env.RECAPTCHA_SITE_KEY && process.env.RECAPTCHA_SECRET_KEY);
}

async function checkRecaptcha(req) {
  if (!isEnabled()) return null;
  // The widget puts its answer in this field of the form
  const token = String(req.body['g-recaptcha-response'] ?? '');
  if (token === '' || token.length > 4000) return 'Tick "I\'m not a robot" first.';
  try {
    const response = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: process.env.RECAPTCHA_SECRET_KEY, response: token }),
      signal: AbortSignal.timeout(5000)   // never keep the visitor waiting more than 5 seconds
    });
    const result = await response.json();
    return result.success === true ? null : 'The robot check did not pass. Tick "I\'m not a robot" again.';
  } catch (err) {
    console.warn(`[recaptcha] could not reach Google, the form was allowed: ${err.message}`);
    return null;
  }
}

// Every page gets the PUBLIC site key (or null), so the forms know whether to show the checkbox
function recaptchaLocals(req, res, next) {
  res.locals.recaptchaSiteKey = isEnabled() ? process.env.RECAPTCHA_SITE_KEY : null;
  next();
}

module.exports = { isEnabled, checkRecaptcha, recaptchaLocals };
