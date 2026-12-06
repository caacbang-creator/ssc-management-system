// C103: "Continue with Google" (OpenID Connect), written by hand with Node's built-in fetch: no Passport and
// no new package (team decision C103). It is OFF until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
//
// How it works (the "authorization code" flow):
//  1. authUrl(): our server sends the browser to Google's sign-in page with our client id, a random `state`
//     (stops a forged callback, like a CSRF token) and a random `nonce` (ties Google's answer to this attempt).
//  2. The person signs in ON GOOGLE'S PAGE (we never see their Google password). Google sends the browser back
//     to /auth/google/callback with a one-time `code`.
//  3. finish(): our server swaps that code, together with our client SECRET, for an ID token, directly with
//     Google over HTTPS, then checks every claim in it (below). Only then do we trust the e-mail.
//
// DEFENSE NOTE: the ID token's signature is not checked with Google's public keys. OpenID Connect Core
// (section 3.1.3.7) allows this when the token comes straight from Google's token endpoint over TLS, in
// exchange for a one-time code that only works with our secret: nobody else can put a token on that path.
// Every claim is still checked: issuer, audience (our client id), expiry, nonce, verified e-mail, and that
// the account belongs to CSPC's Google Workspace for students (hd = my.cspc.edu.ph).
const DOMAIN = 'my.cspc.edu.ph';
const EMAIL_PATTERN = /^[a-z0-9._%+-]+@my\.cspc\.edu\.ph$/;   // the same rule as registration (C10)
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

let fakeExchange = null;   // tests only: replaces the call to Google (never reaches the internet)

function configured() {
  return Boolean(fakeExchange || (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET));
}

// Google sends the browser back here. It must be listed EXACTLY in the Google Cloud console.
function redirectUri() {
  const site = (process.env.SITE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
  return `${site}/auth/google/callback`;
}

function authUrl(state, nonce) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || 'test-client',
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    hd: DOMAIN,                 // Google shows only CSPC student accounts (a hint; finish() still checks)
    prompt: 'select_account'    // always let the person choose which Google account
  });
  return `${AUTH_ENDPOINT}?${params}`;
}

// The middle part of a JWT, as an object (base64url-encoded JSON)
function readPayload(idToken) {
  const part = String(idToken || '').split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch (err) {
    return null;
  }
}

// Swaps the one-time code for Google's ID token (server to server)
async function exchange(code) {
  if (fakeExchange) return fakeExchange(code);
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code'
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body.id_token || null;
}

// Returns { ok: true, email, firstName, lastName } or { ok: false, reason } where reason is
// 'domain' (not a CSPC student Google account) or 'failed' (anything else). Never throws.
async function finish(code, nonce) {
  try {
    if (!/^[\w./~-]{10,512}$/.test(String(code || ''))) return { ok: false, reason: 'failed' };
    const claims = readPayload(await exchange(code));
    if (!claims) return { ok: false, reason: 'failed' };
    const clientId = fakeExchange ? 'test-client' : process.env.GOOGLE_CLIENT_ID;
    const fresh = Number(claims.exp) * 1000 > Date.now();
    if (!ISSUERS.includes(claims.iss) || claims.aud !== clientId || !fresh || claims.nonce !== nonce) {
      return { ok: false, reason: 'failed' };
    }
    const email = String(claims.email || '').toLowerCase();
    // Strict (C103): a verified address, ending in @my.cspc.edu.ph, AND an account of CSPC's own Google
    // Workspace (hd). A personal Google account made with a CSPC address has no hd, so it is refused.
    if (claims.email_verified !== true || claims.hd !== DOMAIN || !EMAIL_PATTERN.test(email) || email.length > 120) {
      return { ok: false, reason: 'domain' };
    }
    return {
      ok: true,
      email,
      firstName: String(claims.given_name || '').trim().slice(0, 60),
      lastName: String(claims.family_name || '').trim().slice(0, 60)
    };
  } catch (err) {
    // Only the kind of error: never the code, the token or the secret
    console.error(`[google] sign-in failed (${err && err.name ? err.name : 'error'})`);
    return { ok: false, reason: 'failed' };
  }
}

function setExchangeForTests(fn) {
  fakeExchange = fn;
}

module.exports = { configured, authUrl, finish, redirectUri, readPayload, setExchangeForTests, DOMAIN };
