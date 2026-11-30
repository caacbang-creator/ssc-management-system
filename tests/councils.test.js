// C71: CCS-CSC and CTHBM-CSC content from their Constitutions and By-Laws, Governor titles, semester dues.
const { pool, request, app, login, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

let ccs, cthbm;
beforeAll(async () => {
  ccs = await one("SELECT id, name, semester_dues FROM organizations WHERE acronym = 'CCS-CSC'");
  cthbm = await one("SELECT id, name, adviser_name, semester_dues FROM organizations WHERE acronym = 'CTHBM-CSC'");
});

describe('official names and content (C71)', () => {
  it('both councils use their official names, dues and adviser', () => {
    expect(ccs.name).toBe('College of Computer Studies - College Student Council');
    expect(cthbm.name).toBe('College of Tourism, Hospitality, and Business Management - College Student Council');
    expect(ccs.semester_dues).toBe('75.00');
    expect(cthbm.semester_dues).toBe('50.00');
    expect(cthbm.adviser_name).toBe('Lalaine M. Lastrollo, Ph.D.');
  });
  it('the About pages show each constitution\'s mission, vision, goals and history', async () => {
    const ccsPage = (await request(app).get(`/about?org=${ccs.id}`)).text;
    expect(ccsPage).toContain('create programs and activities');
    expect(ccsPage).toContain('promote digital literacy');
    expect(ccsPage).toContain('History and background');
    const cthbmPage = (await request(app).get(`/about?org=${cthbm.id}`)).text;
    expect(cthbmPage).toContain('united, empowered, and progressive student community');
    expect(cthbmPage).toContain('Transparent and Sustainable Student Service');
    expect(cthbmPage).toContain('revised on 21 August 2026');
  });
  it('the CTHBM-CSC officer directory lists the signatories with their own titles', async () => {
    const page = (await request(app).get(`/officers?org=${cthbm.id}`)).text;
    expect(page).toContain('Kurt Q. Olleres');
    expect(page).toContain('Executive Financial Officer');
    expect(page).toContain('Special Needs Coordinator');
    const n = await one('SELECT COUNT(*) AS n FROM officers WHERE org_id = ? AND user_id IS NULL', [cthbm.id]);
    expect(Number(n.n)).toBe(30);   // directory entries only: no login accounts
  });
});

describe('Governor titles (C71)', () => {
  it('a college council\'s head is shown as Governor', async () => {
    const page = (await (await login('ccsPresident')).get('/dashboard')).text;
    expect(page).toContain('Governor, CCS-CSC');
  });
  it('the SSC keeps President', async () => {
    const page = (await (await login('sscPresident')).get('/dashboard')).text;
    expect(page).toContain('President, SSC');
  });
});

describe('semester dues (C71)', () => {
  it('the dues page shows the council\'s fee and pre-fills it', async () => {
    const page = (await (await login('ccsTreasurer')).get('/manage/dues')).text;
    expect(page).toContain('per semester');
    expect(page).toContain('value="75.00"');
  });
});
