// All SQL for user_devices (C92, items 2 and 4): the browsers a person signed in with.
// The browser keeps a random id in the ssc.device cookie; only its SHA-256 hash is stored, so the
// table cannot be used to pretend to be someone's browser.
const crypto = require('crypto');
const pool = require('../db');

const hashOf = (deviceId) => crypto.createHash('sha256').update(String(deviceId)).digest('hex');

// "Chrome on Windows" from the User-Agent header: a short, rough label, never the whole string
function labelOf(userAgent) {
  const ua = String(userAgent || '');
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'A browser';
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'an unknown device';
  return `${browser} on ${system}`;
}

// Records this sign-in. Returns { isNew, isFirst }: isNew = this browser was never used by this account;
// isFirst = the account had no browser at all before (its very first sign-in: no alert for that one).
async function recordSignIn(userId, deviceId, userAgent) {
  const hash = hashOf(deviceId);
  const label = labelOf(userAgent);
  const [rows] = await pool.query('SELECT device_hash FROM user_devices WHERE user_id = ?', [userId]);
  if (rows.some((r) => r.device_hash === hash)) {
    await pool.query('UPDATE user_devices SET last_seen_at = NOW(), label = ? WHERE user_id = ? AND device_hash = ?', [label, userId, hash]);
    return { isNew: false, isFirst: false, label };
  }
  // INSERT IGNORE: two sign-ins at the same moment from one browser cannot fail on the UNIQUE key
  await pool.query('INSERT IGNORE INTO user_devices (user_id, device_hash, label) VALUES (?, ?, ?)', [userId, hash, label]);
  return { isNew: true, isFirst: rows.length === 0, label };
}

// My profile: the person's own browsers, newest first (only user_id = ?)
async function listForUser(userId, currentDeviceId) {
  const [rows] = await pool.query(
    'SELECT id, device_hash, label, first_seen_at, last_seen_at FROM user_devices WHERE user_id = ? ORDER BY last_seen_at DESC LIMIT 20',
    [userId]
  );
  const current = currentDeviceId ? hashOf(currentDeviceId) : null;
  return rows.map(({ device_hash: h, ...row }) => ({ ...row, isThis: h === current }));
}

// "Log out of all other devices" also forgets the other browsers, so the next sign-in from one of them
// sends the new sign-in alert again
async function forgetOthers(userId, currentDeviceId) {
  await pool.query('DELETE FROM user_devices WHERE user_id = ? AND device_hash <> ?', [userId, hashOf(currentDeviceId || '')]);
}

module.exports = { labelOf, recordSignIn, listForUser, forgetOthers };
