// C124: DAGI's answers about joining follow C105 (sign-up + Governor confirmation; clubs by invitation).
// On an existing database, refreshOutdated() replaces only answers that are still the old text.
const { pool, one, resetDatabase } = require('./helpers');
const { ENTRIES, OUTDATED, refreshOutdated } = require('../database/dagi-faq');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const entry = (key) => ENTRIES.find((e) => e[0] === key);

describe('DAGI joining answers (C124)', () => {
  it('a fresh database has the current answers: no "Join" button, no join requests', async () => {
    const row = await one('SELECT answer FROM dagi_faqs WHERE question = ?', [entry('join')[2]]);
    expect(row.answer).toBe(entry('join')[3]);
    expect(row.answer).toContain('Governor confirms you');
    expect(row.answer).toContain('by invitation');
  });

  it('replaces an outdated answer, but never one SASO edited', async () => {
    await pool.query('UPDATE dagi_faqs SET answer = ? WHERE question = ?', [[].concat(OUTDATED.join).pop(), entry('join')[2]]);
    await pool.query('UPDATE dagi_faqs SET answer = ? WHERE question = ?', ['Edited by SASO.', entry('join-wait')[2]]);

    expect(await refreshOutdated(pool)).toBe(1);
    expect((await one('SELECT answer FROM dagi_faqs WHERE question = ?', [entry('join')[2]])).answer).toBe(entry('join')[3]);
    expect((await one('SELECT answer FROM dagi_faqs WHERE question = ?', [entry('join-wait')[2]])).answer).toBe('Edited by SASO.');

    expect(await refreshOutdated(pool)).toBe(0);   // running it again changes nothing
  });
});
