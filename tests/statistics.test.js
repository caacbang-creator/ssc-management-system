// Slice 6 (C70): statistics, the ranking formula, CSV and PDF downloads.
const { pool, visitor, login, post, one, resetDatabase } = require('./helpers');
const { score, rank } = require('../models/statisticsModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const base = {
  name: 'Org', events_completed: 0, accreditation_status: null, reports_sent: 0, overdue_reports: 0,
  open_warnings: 0, open_violations: 0, participation: null
};

describe('ranking formula (unit)', () => {
  it('full marks are 40 + 40 + 20 = 100', () => {
    expect(score({ ...base, events_completed: 12, accreditation_status: 'approved', reports_sent: 2, participation: 1 }))
      .toEqual({ activities: 40, compliance: 40, participation: 20, total: 100 });
  });
  it('activities count 4 each, up to 10', () => {
    expect(score({ ...base, events_completed: 3 }).activities).toBe(12);
    expect(score({ ...base, events_completed: 10 }).activities).toBe(40);
  });
  it('compliance: each check, warnings -2, violations -5, never below 0', () => {
    expect(score({ ...base }).compliance).toBe(10);                                 // only "no overdue report"
    expect(score({ ...base, overdue_reports: 1 }).compliance).toBe(0);
    expect(score({ ...base, accreditation_status: 'approved', reports_sent: 1, open_warnings: 1 }).compliance).toBe(38);
    expect(score({ ...base, accreditation_status: 'approved', open_violations: 1 }).compliance).toBe(25);
    expect(score({ ...base, open_violations: 9 }).compliance).toBe(0);
  });
  it('participation: share of registrants who checked in, x 20; nobody registered = 0', () => {
    expect(score({ ...base, participation: 0.5 }).participation).toBe(10);
    expect(score({ ...base, participation: null }).participation).toBe(0);
  });
  it('highest first; equal totals share a rank and are listed A-Z', () => {
    const ranked = rank([
      { ...base, name: 'Zeta', events_completed: 1 },
      { ...base, name: 'Alpha', events_completed: 1 },
      { ...base, name: 'Top', events_completed: 5 },
      { ...base, name: 'Last' }
    ]);
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([['Top', 1], ['Alpha', 2], ['Zeta', 2], ['Last', 4]]);
  });
});

describe('statistics and ranking pages (C70)', () => {
  it('SASO staff see both pages', async () => {
    const mod = await login('sasoModerator');
    const stats = await mod.get('/saso/statistics');
    expect(stats.status).toBe(200);
    expect(stats.text).toContain('CCS-CSC');
    const ranking = await mod.get('/saso/statistics/ranking');
    expect(ranking.status).toBe(200);
    expect(ranking.text).toContain('How the score is counted');
  });
  it('the ranking is never public: 403 for officers and students, login for visitors', async () => {
    expect((await (await login('ccsPresident')).get('/saso/statistics/ranking')).status).toBe(403);
    expect((await (await login('student')).get('/saso/statistics')).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/statistics/ranking/pdf')).status).toBe(403);
    const res = await (await visitor()).get('/saso/statistics/ranking/csv');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
  });
  it('a bad ?year= falls back to this school year', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/statistics?year=1%27%20OR%201=1')).status).toBe(200);
    expect((await (await login('sasoAdmin')).get('/saso/statistics?year=2026-2030')).status).toBe(200);
  });
  it('the CSV files are downloads with counts and no personal data', async () => {
    const head = await login('sasoAdmin');
    const stats = await head.get('/saso/statistics/csv');
    expect(stats.headers['content-type']).toContain('text/csv');
    expect(stats.headers['content-disposition']).toContain('attachment');
    expect(stats.text).toContain('"Participation"');
    expect(stats.text).not.toMatch(/@|Dela Pe/);
    const ranking = await head.get('/saso/statistics/ranking/csv');
    expect(ranking.text).toContain('"Rank","Organization"');
  });
  it('the ranking PDF is a real PDF file', async () => {
    const res = await (await login('sasoAdmin')).get('/saso/statistics/ranking/pdf').buffer(true)
      .parse((r, cb) => { const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.body.slice(0, 5).toString()).toBe('%PDF-');
    expect(res.body.toString('latin1')).toContain('Organization ranking');
  });
  it('an open violation lowers the organization\'s compliance by 5', async () => {
    const head = await login('sasoAdmin');
    const compliance = async () => {
      const csv = (await head.get('/saso/statistics/ranking/csv')).text;
      const line = csv.split('\r\n').find((l) => l.includes('"CCS-CSC"'));
      return Number(line.split(',')[4].replace(/"/g, ''));
    };
    const before = await compliance();
    const ccs = await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'");
    await post(head, '/saso/violations', {
      org_id: String(ccs.id), kind: 'violation', title: 'Unapproved activity', details: 'Held without a permit.',
      incident_date: new Date().toISOString().slice(0, 10), sanction_until: ''
    });
    expect(await compliance()).toBe(Math.max(0, before - 5));
  });
});
