// Security middleware written by hand (W12), so no extra package is needed:
//   securityHeaders - Content-Security-Policy and the other response headers
//   csrfToken       - gives every session a secret token and puts it in res.locals for the forms
//   verifyCsrf      - refuses a POST whose _csrf field does not match the session's token
//   csrfMatches     - the same check, used by middleware/upload.js AFTER multer has read a file form
//   loginLimiter    - counts failed logins and blocks guessing for a while
const crypto = require('crypto');
const recaptcha = require('./recaptcha');

// ---------- Headers ----------
// The CSP allows scripts, styles, images, media and frames only from this site. The app has no
// JavaScript and no inline styles, so nothing needs 'unsafe-inline'. frame-ancestors 'self' lets
// the resolution page show its own PDF in an <iframe>, and stops other sites from framing ours.
// C73: when the reCAPTCHA keys are set, Google's reCAPTCHA script and its checkbox frame are also
// allowed (exactly the addresses Google documents); without keys the policy stays "this site only".
const RECAPTCHA_SCRIPTS = 'https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/';
const RECAPTCHA_FRAMES = 'https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/';
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'"
].join('; ');

function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': recaptcha.isEnabled()
      ? CSP.replace("script-src 'self'", `script-src 'self' ${RECAPTCHA_SCRIPTS}`) + `; frame-src 'self' ${RECAPTCHA_FRAMES}`
      : CSP,
    'X-Content-Type-Options': 'nosniff',        // the browser must not guess a file's type
    'X-Frame-Options': 'SAMEORIGIN',            // older browsers: same rule as frame-ancestors
    'Referrer-Policy': 'same-origin',           // links to other sites do not get our URLs
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin'
  });
  // Only over HTTPS (the deployed site): remember to always use HTTPS for one year
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
}

// ---------- CSRF (cross-site request forgery) ----------
// Another website can make a visitor's browser POST a form to us, and the browser would send our
// session cookie with it. The token stops that: the other site cannot read our pages, so it cannot
// know the token that each of our forms carries in a hidden _csrf field.
function csrfToken(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  next();
}

// Compares in constant time, so the comparison does not leak how many characters were right
function csrfMatches(req) {
  const expected = Buffer.from(String(req.session.csrfToken || ''));
  const sent = Buffer.from(String((req.body && req.body._csrf) || ''));
  return expected.length > 0 && expected.length === sent.length && crypto.timingSafeEqual(expected, sent);
}

function csrfRefused(res) {
  return res.status(403).render('errors/403', {
    title: 'Form expired',
    reason: 'This form has expired or did not come from this site. Go back, reload the page and try again.'
  });
}

function verifyCsrf(req, res, next) {
  if (req.method !== 'POST') return next();
  // File forms (multipart) are read later by multer; middleware/upload.js checks them right after
  if (req.is('multipart/form-data')) return next();
  if (!csrfMatches(req)) return csrfRefused(res);
  next();
}

// ---------- Login rate limit ----------
// Kept in memory: simple, and enough for one server. A restart clears it.
// Two counters: one per (IP address + e-mail), so guessing one account stops after 5 tries, and one
// per IP address, so trying many accounts from one place stops after 20 tries.
const WINDOW_MS = 15 * 60 * 1000;
const LIMITS = { account: 5, ip: 20 };
const failures = new Map();   // key -> { count, firstAt }

function keysFor(req, email) {
  return [['account', `a:${req.ip}:${email}`], ['ip', `i:${req.ip}`]];
}

function current(key) {
  const entry = failures.get(key);
  if (entry && Date.now() - entry.firstAt > WINDOW_MS) {
    failures.delete(key);
    return null;
  }
  return entry || null;
}

const loginLimiter = {
  // Minutes left until the user may try again, or 0 when not blocked
  blockedMinutes(req, email) {
    for (const [kind, key] of keysFor(req, email)) {
      const entry = current(key);
      if (entry && entry.count >= LIMITS[kind]) {
        return Math.max(1, Math.ceil((entry.firstAt + WINDOW_MS - Date.now()) / 60000));
      }
    }
    return 0;
  },
  fail(req, email) {
    for (const [, key] of keysFor(req, email)) {
      const entry = current(key);
      if (entry) entry.count++;
      else failures.set(key, { count: 1, firstAt: Date.now() });
    }
  },
  // A successful login clears that account's counter (not the IP counter)
  succeed(req, email) {
    failures.delete(keysFor(req, email)[0][1]);
  }
};

// ---------- Other rate limits (C92, item 6) ----------
// rateLimit('concerns', 5, 10) allows 5 form posts per 10 minutes. It counts per logged-in person, or per
// IP address for visitors, in memory (like the login limit). Only POSTs count: reading pages is never
// limited. The first refusal in a window is written to the audit log.
const auditModel = require('../models/auditModel');

function rateLimit(name, max, windowMinutes) {
  const windowMs = windowMinutes * 60 * 1000;
  const hits = new Map();   // key -> { count, firstAt }
  return async (req, res, next) => {
    if (req.method !== 'POST') return next();
    const now = Date.now();
    if (hits.size > 5000) {   // forget old windows so the map cannot grow without end
      for (const [k, e] of hits) if (now - e.firstAt > windowMs) hits.delete(k);
    }
    const key = req.user ? `u:${req.user.id}` : `i:${req.ip}`;
    let entry = hits.get(key);
    if (!entry || now - entry.firstAt > windowMs) {
      entry = { count: 0, firstAt: now };
      hits.set(key, entry);
    }
    entry.count++;
    if (entry.count <= max) return next();
    try {
      if (entry.count === max + 1) await auditModel.record(req, 'security.rate_limited', { details: name });
    } catch (err) {
      return next(err);
    }
    const minutes = Math.max(1, Math.ceil((entry.firstAt + windowMs - now) / 60000));
    res.set('Retry-After', String(minutes * 60));
    res.status(429).render('errors/429', { title: 'Too many tries', minutes });
  };
}

module.exports = { securityHeaders, csrfToken, verifyCsrf, csrfMatches, csrfRefused, loginLimiter, rateLimit };
