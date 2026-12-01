// SASO dashboard charts (C53)
const { pool, login } = require('./helpers');

afterAll(() => pool.end());

describe('SASO dashboard charts', () => {
  it('both SASO roles see the two charts, with the numbers as text and a 12-month table', async () => {
    for (const who of ['sasoModerator', 'sasoAdmin']) {
      const res = await (await login(who)).get('/saso');
      expect(res.status).toBe(200);
      expect(res.text).toContain('Approved events per month');
      expect(res.text).toContain('Compliance this school year');
      const table = res.text.slice(res.text.indexOf('<caption class="visually-hidden">Approved events per month'));
      expect((table.slice(0, table.indexOf('</table>')).match(/<tr><td>/g) || []).length).toBe(12);
      expect(res.text).toMatch(/\d of 3/);
    }
  });
  it('the bars use classes, never inline styles (the CSP has no unsafe-inline)', async () => {
    const res = await (await login('sasoAdmin')).get('/saso');
    expect(res.text).not.toMatch(/style="/);
    expect(res.text).toMatch(/bar-col-fill pct-\d+/);
  });
  it('students and organization officers are refused (403)', async () => {
    expect((await (await login('student')).get('/saso')).status).toBe(403);
    expect((await (await login('ccsPresident')).get('/saso')).status).toBe(403);
  });
});
