// Slice 5 (C69): the Auditor position and budget proposals.
const { pool, login, post, one, resetDatabase } = require('./helpers');
const { schoolYearOf } = require('../models/orgMemberModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const year = schoolYearOf();
let ccs, ssc, mika, paolo;

// A financial report waiting for the President (status 'pending'), made directly for the test
async function pendingReport(orgId, title, createdBy) {
  const [r] = await pool.query(
    `INSERT INTO financial_reports (org_id, title, school_year, period_start, period_end, status, created_by)
     VALUES (?, ?, ?, '2026-09-01', '2026-09-02', 'pending', ?)`,
    [orgId, title, year, createdBy]
  );
  return r.insertId;
}
const status = async (id) => one('SELECT status, audited_at, audit_remarks FROM financial_reports WHERE id = ?', [id]);

beforeAll(async () => {
  ccs = (await one("SELECT id FROM organizations WHERE acronym = 'CCS-CSC'")).id;
  ssc = (await one("SELECT id FROM organizations WHERE acronym = 'SSC'")).id;
  mika = (await one("SELECT id FROM users WHERE email = 'mika.delapena@my.cspc.edu.ph'")).id;
  paolo = (await one("SELECT id FROM users WHERE email = 'paolo.reyes@my.cspc.edu.ph'")).id;
});

describe('the Auditor position (C69)', () => {
  let reportId;
  it('the President invites a member as Auditor; they accept (C105)', async () => {
    const row = await one("SELECT id FROM org_members WHERE org_id = ? AND user_id = ? AND school_year = ?", [ccs, paolo, year]);
    expect((await post(await login('ccsPresident'), `/manage/members/${row.id}/position`, { position: 'auditor' })).status).toBe(303);
    expect((await one('SELECT position FROM org_members WHERE id = ?', [row.id])).position).toBe('member');   // not until they accept
    const inv = await one("SELECT id FROM org_invitations WHERE org_id = ? AND user_id = ? AND status = 'pending'", [ccs, paolo]);
    expect((await post(await login('member'), `/my-organizations/invitations/${inv.id}/accept`)).status).toBe(303);
    expect((await one('SELECT position FROM org_members WHERE id = ?', [row.id])).position).toBe('auditor');
    reportId = await pendingReport(ccs, 'Sports Fest Liquidation', mika);
  });
  it('the Auditor reads reports but cannot create, send or return them (403)', async () => {
    const auditor = await login('member');   // Paolo, now CCS-CSC Auditor
    await post(auditor, '/preferences/organization', { orgId: String(ccs) });
    expect((await auditor.get('/manage/financial-reports')).status).toBe(200);
    expect((await post(auditor, '/manage/financial-reports', { title: 'x' })).status).toBe(403);
    expect((await post(auditor, `/manage/financial-reports/${reportId}/publish`)).status).toBe(403);
    expect((await post(auditor, '/manage/financial-reports/budget/items', { item: 'x', amount: '1' })).status).toBe(403);
  });
  it('with an Auditor, the President cannot send an unaudited report to SASO', async () => {
    await post(await login('ccsPresident'), `/manage/financial-reports/${reportId}/publish`);
    expect((await status(reportId)).status).toBe('pending');
  });
  it('only the Auditor audits (403 for the President)', async () => {
    expect((await post(await login('ccsPresident'), `/manage/financial-reports/${reportId}/audit`, {})).status).toBe(403);
  });
  it('the Auditor marks it audited once; the President is notified', async () => {
    const auditor = await login('member');
    await post(auditor, '/preferences/organization', { orgId: String(ccs) });
    expect((await post(auditor, `/manage/financial-reports/${reportId}/audit`, { audit_remarks: 'Receipts match the totals.' })).status).toBe(303);
    expect(await status(reportId)).toMatchObject({ audit_remarks: 'Receipts match the totals.' });
    expect((await status(reportId)).audited_at).not.toBeNull();
    await post(auditor, `/manage/financial-reports/${reportId}/audit`, { audit_remarks: 'Again.' });
    expect((await status(reportId)).audit_remarks).toBe('Receipts match the totals.');
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'The Auditor checked the financial report \"Sports Fest Liquidation\"%'", [mika]);
    expect(Number(n.n)).toBe(1);
  });
  it('once audited, the President sends it to SASO', async () => {
    await post(await login('ccsPresident'), `/manage/financial-reports/${reportId}/publish`);
    expect((await status(reportId)).status).toBe('saso_review');
  });
  it('returning to draft and submitting again clears the audit', async () => {
    const id = await pendingReport(ccs, 'Seminar Liquidation', mika);
    const auditor = await login('member');
    await post(auditor, '/preferences/organization', { orgId: String(ccs) });
    await post(auditor, `/manage/financial-reports/${id}/audit`, {});
    expect((await status(id)).audited_at).not.toBeNull();
    await post(await login('ccsPresident'), `/manage/financial-reports/${id}/return`, { remarks: 'Fix the receipt dates.' });
    await post(await login('ccsTreasurer'), `/manage/financial-reports/${id}/submit`);
    expect(await status(id)).toMatchObject({ status: 'pending', audited_at: null });
  });
  it('the Auditor cannot audit another organization\'s report (404)', async () => {
    const sscReport = await pendingReport(ssc, 'SSC Report', (await one("SELECT id FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).id);
    const auditor = await login('member');
    await post(auditor, '/preferences/organization', { orgId: String(ccs) });
    expect((await post(auditor, `/manage/financial-reports/${sscReport}/audit`, {})).status).toBe(404);
    expect((await status(sscReport)).audited_at).toBeNull();
  });
  it('an organization without an Auditor sends reports as before', async () => {
    const id = await pendingReport(ssc, 'SSC Fair Liquidation', (await one("SELECT id FROM users WHERE email = 'rjsernal@my.cspc.edu.ph'")).id);
    await post(await login('sscPresident'), `/manage/financial-reports/${id}/publish`);
    expect((await status(id)).status).toBe('saso_review');
  });
});

describe('budget proposals (C69)', () => {
  const budget = async (orgId) => one('SELECT status, amount, saso_remarks FROM annual_budgets WHERE org_id = ? AND school_year = ?', [orgId, year]);
  it('invalid lines are 422', async () => {
    const t = await login('ccsTreasurer');
    expect((await post(t, '/manage/financial-reports/budget/items', { item: '', amount: '100' })).status).toBe(422);
    expect((await post(t, '/manage/financial-reports/budget/items', { item: 'Snacks', amount: '0' })).status).toBe(422);
    expect((await post(t, '/manage/financial-reports/budget/items', { item: 'Snacks', amount: 'lots' })).status).toBe(422);
  });
  it('the Treasurer adds and removes lines; the total follows', async () => {
    const t = await login('ccsTreasurer');
    await post(t, '/manage/financial-reports/budget/items', { item: 'Hackathon', amount: '30,000' });
    await post(t, '/manage/financial-reports/budget/items', { item: 'Seminars', amount: '15000.50' });
    expect(await budget(ccs)).toMatchObject({ status: 'draft', amount: '45000.50' });
    const line = await one("SELECT id FROM budget_items WHERE org_id = ? AND item = 'Seminars'", [ccs]);
    await post(t, `/manage/financial-reports/budget/items/${line.id}/delete`);
    expect((await budget(ccs)).amount).toBe('30000.00');
  });
  it('only the President sends it (403 for the Treasurer)', async () => {
    expect((await post(await login('ccsTreasurer'), '/manage/financial-reports/budget/submit')).status).toBe(403);
  });
  it('a draft is not visible to SASO (404)', async () => {
    expect((await (await login('sasoModerator')).get(`/saso/budgets/${ccs}/${year}`)).status).toBe(404);
  });
  it('the President sends it; then it cannot be changed', async () => {
    await post(await login('ccsPresident'), '/manage/financial-reports/budget/submit');
    expect((await budget(ccs)).status).toBe('submitted');
    await post(await login('ccsTreasurer'), '/manage/financial-reports/budget/items', { item: 'Late line', amount: '5' });
    expect((await budget(ccs)).amount).toBe('30000.00');
  });
  it('it is not public until approved', async () => {
    const page = await (await login('student')).get(`/documents?org=${ccs}`);
    expect(page.text).not.toContain('Annual budget, school year');
  });
  it('SASO: a moderator cannot approve (403); returning needs remarks (422)', async () => {
    const mod = await login('sasoModerator');
    expect((await mod.get('/saso/budgets')).text).toContain('CCS-CSC');
    expect((await post(mod, `/saso/budgets/${ccs}/${year}/approve`)).status).toBe(403);
    expect((await post(mod, `/saso/budgets/${ccs}/${year}/return`, { remarks: '' })).status).toBe(422);
  });
  it('returned with remarks: the President is told and can change it and send it again', async () => {
    await post(await login('sasoModerator'), `/saso/budgets/${ccs}/${year}/return`, { remarks: 'Add a line for the general assembly.' });
    expect(await budget(ccs)).toMatchObject({ status: 'returned', saso_remarks: 'Add a line for the general assembly.' });
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE 'SASO returned the CCS-CSC budget proposal%'", [mika]);
    expect(Number(n.n)).toBe(1);
    await post(await login('ccsTreasurer'), '/manage/financial-reports/budget/items', { item: 'General assembly', amount: '5000' });
    await post(await login('ccsPresident'), '/manage/financial-reports/budget/submit');
    expect(await budget(ccs)).toMatchObject({ status: 'submitted', amount: '35000.00' });
  });
  it('the SASO head approves it; it becomes public', async () => {
    expect((await post(await login('sasoAdmin'), `/saso/budgets/${ccs}/${year}/approve`)).status).toBe(303);
    expect((await budget(ccs)).status).toBe('approved');
    const page = await (await login('student')).get(`/documents?org=${ccs}`);
    expect(page.text).toContain('Annual budget, school year');
  });
  it('bad URLs are 404; others cannot open SASO pages (403)', async () => {
    expect((await (await login('sasoAdmin')).get('/saso/budgets/abc/2026')).status).toBe(404);
    expect((await (await login('ccsPresident')).get('/saso/budgets')).status).toBe(403);
  });
});
