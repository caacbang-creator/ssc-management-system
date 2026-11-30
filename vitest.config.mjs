// Vitest settings (C38). This file is an ES module (.mjs) only because Vitest itself is;
// the tests and the app stay CommonJS.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,                 // describe / it / expect without importing them
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // The tests ALWAYS use the separate test database, never the demo data in ssc_db.
    // dotenv does not override a value that is already set, so this wins over .env.
    // SMTP_HOST empty: e-mails are only logged, never sent.
    // UPLOADS_PRIVATE_DIR: the tests' accreditation files never mix with the demo's (C65)
    env: { DB_NAME: 'ssc_test', SMTP_HOST: '', NODE_ENV: 'test', UPLOADS_PRIVATE_DIR: 'uploads-private-test' },
    globalSetup: './tests/global-setup.mjs',
    fileParallelism: false,        // one database: one test file at a time
    testTimeout: 30000,
    hookTimeout: 120000
  }
});
