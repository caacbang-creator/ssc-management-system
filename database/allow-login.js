// C92: lets ONE account sign in once without the e-mailed code, for 30 minutes, when e-mail is failing.
// Inside the app the superadmin does this on the Accounts page; this script is for the superadmin's own
// account (or when no superadmin can sign in). It needs access to the server's shell and .env, which
// only the system administrator has.
// Usage: node database/allow-login.js someone@cspc.edu.ph
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const pool = require('../db');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');

const MINUTES = 30;

(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) {
    console.log('Usage: node database/allow-login.js someone@cspc.edu.ph');
    process.exitCode = 1;
    return;
  }
  const user = await userModel.findByEmailForLogin(email);
  if (!user || !user.is_active || (await userModel.allowLoginWithoutCode(user.id, MINUTES)) === 0) {
    console.log('No active account has that e-mail. Nothing changed.');
    process.exitCode = 1;
    return;
  }
  // Recorded like the Accounts page does (no person is logged in here, so the actor is empty)
  await auditModel.record({ user: null, ip: null }, 'auth.bypass_granted', {
    targetType: 'user', targetId: user.id, details: `${MINUTES} minutes (server script)`
  });
  console.log(`${email} can sign in once without a code in the next ${MINUTES} minutes.`);
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
