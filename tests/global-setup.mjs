// Runs once before all test files: rebuilds the TEST database from schema.sql + seed.js.
// ES module only because Vitest requires it for this file (C38).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function setup() {
  const dbName = 'ssc_test';
  // Safety net: never reset a database that is not a test database
  if (!dbName.endsWith('_test')) throw new Error('The tests may only use a database whose name ends in _test.');
  execFileSync(process.execPath, [path.join(root, 'database', 'seed.js')], {
    cwd: root,
    env: { ...process.env, DB_NAME: dbName, UPLOADS_PRIVATE_DIR: 'uploads-private-test' },
    stdio: 'ignore'
  });
}
