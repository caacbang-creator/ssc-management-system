// C111: every student council lends its own items to its own active members; the SSC still lends to everyone.
// A council's officers manage only their council's items and requests; Nabua students cannot borrow from BUHI-SC.
const { pool, request, app, login, post, one, resetDatabase } = require('./helpers');
const orgMemberModel = require('../models/orgMemberModel');

let ccs;
let ccsItem;
let sscItem;
beforeAll(async () => {
  await resetDatabase();
  ccs = await one("SELECT id, category FROM organizations WHERE acronym = 'CCS-CSC'");
  ccsItem = await one("SELECT id FROM items WHERE org_id = ? AND name = 'Projector'", [ccs.id]);
  sscItem = await one("SELECT id FROM items WHERE org_id = 1 AND name = 'Projector'");
});
afterAll(() => pool.end());

const inFuture = (days) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const borrowForm = (itemId) => ({
  item_id: String(itemId), quantity: '1', purpose: 'Class presentation (test)',
  preferred_date: inFuture(1), return_date: inFuture(2)
});

describe('C111: who may borrow a council\'s items', () => {
  it('the same item name may exist in the SSC and in a council (unique per organization)', () => {
    expect(ccsItem).toBeTruthy();
    expect(sscItem).toBeTruthy();
    expect(ccsItem.id).not.toBe(sscItem.id);
  });

  it('an active CCS-CSC member sees the Borrow buttons; a pending one sees "members only"', async () => {
    const member = (await (await login('member')).get(`/items?org=${ccs.id}`)).text;
    expect(member).toContain(`/transactions/new/borrow?item=${ccsItem.id}`);
    expect(member).toContain('You are a member of CCS-CSC');
    const pending = (await (await login('student')).get(`/items?org=${ccs.id}`)).text;
    expect(pending).not.toContain(`/transactions/new/borrow?item=${ccsItem.id}`);
    expect(pending).toContain('Only active members of CCS-CSC can borrow');
  });

  it('a non-member is refused (403) on the form and on a typed POST; nothing is saved', async () => {
    const aisha = await login('student');
    expect((await aisha.get(`/transactions/new/borrow?item=${ccsItem.id}`)).status).toBe(403);
    const res = await post(aisha, '/transactions/new/borrow', borrowForm(ccsItem.id));
    expect(res.status).toBe(403);
    expect(res.text).toContain('Only active members of CCS-CSC');
    const user = await one('SELECT id FROM users WHERE email = ?', ['aisha.mamalinta@my.cspc.edu.ph']);
    expect(Number((await one('SELECT COUNT(*) AS n FROM transactions WHERE user_id = ? AND item_id = ?', [user.id, ccsItem.id])).n)).toBe(0);
  });

  it('every student can still borrow from the SSC', async () => {
    const res = await post(await login('student'), '/transactions/new/borrow', borrowForm(sscItem.id));
    expect(res.status).toBe(303);
  });

  it('a club does not lend items; a bad ?org= is 404', async () => {
    const club = await one("SELECT id FROM organizations WHERE category <> 'student_government' AND status = 'active' LIMIT 1");
    const agent = await login('member');
    if (club) expect((await agent.get(`/items?org=${club.id}`)).status).toBe(404);
    expect((await agent.get('/items?org=abc')).status).toBe(404);
    expect((await agent.get('/items?org=999999')).status).toBe(404);
  });

  it('BUHI-SC lends only to its members, so a Nabua student is refused', async () => {
    const buhi = await one("SELECT id FROM organizations WHERE acronym = 'BUHI-SC'");
    const [r] = await pool.query("INSERT INTO items (org_id, name, quantity) VALUES (?, 'Buhi test tent', 1)", [buhi.id]);
    expect((await (await login('member')).get(`/transactions/new/borrow?item=${r.insertId}`)).status).toBe(403);
  });
});

describe('C111: the council handles its own requests, from request to return', () => {
  let transactionId;
  it('the request is saved under CCS-CSC and the student is told to go to the CCS-CSC office', async () => {
    const paolo = await login('member');
    const res = await post(paolo, '/transactions/new/borrow', borrowForm(ccsItem.id));
    expect(res.status).toBe(303);
    transactionId = Number(res.headers.location.split('/').pop());
    expect((await one('SELECT org_id FROM transactions WHERE id = ?', [transactionId])).org_id).toBe(ccs.id);
    expect((await paolo.get(res.headers.location)).text).toContain('CCS-CSC office');
  });

  it('the SSC does not see it (404); the CCS-CSC President does', async () => {
    const ssc = await login('sscPresident');
    expect((await ssc.get(`/manage/transactions/${transactionId}`)).status).toBe(404);
    expect((await post(ssc, `/manage/transactions/${transactionId}/review`, {})).status).toBe(404);
    const mika = await login('ccsPresident');
    expect((await mika.get(`/manage/transactions/${transactionId}`)).status).toBe(200);
  });

  it('review, approve, hand over and return, all by the CCS-CSC President', async () => {
    const mika = await login('ccsPresident');
    expect((await post(mika, `/manage/transactions/${transactionId}/review`, {})).status).toBe(303);
    expect((await post(mika, `/manage/transactions/${transactionId}/approve`, {})).status).toBe(303);
    const desk = (await mika.get('/manage/items/loans')).text;
    expect(desk).toContain('CCS-CSC &middot; Property Custodian');
    expect((await post(mika, `/manage/items/loans/release/${transactionId}`, { due_date: inFuture(2) })).status).toBe(303);
    const loan = await one('SELECT id FROM item_loans WHERE transaction_id = ?', [transactionId]);
    expect(loan).toBeTruthy();
    // The SSC's desk cannot return a council's loan
    const ssc = await login('custodian');
    await post(ssc, `/manage/items/loans/${loan.id}/return`, { condition: 'good' });
    expect((await one('SELECT returned_at FROM item_loans WHERE id = ?', [loan.id])).returned_at).toBeNull();
    expect((await post(mika, `/manage/items/loans/${loan.id}/return`, { condition: 'good' })).status).toBe(303);
    expect((await one('SELECT status FROM transactions WHERE id = ?', [transactionId])).status).toBe('completed');
  });

  it('each side edits only its own items (another organization\'s item is 404)', async () => {
    expect((await (await login('ccsPresident')).get(`/manage/items/${sscItem.id}/edit`)).status).toBe(404);
    expect((await (await login('custodian')).get(`/manage/items/${ccsItem.id}/edit`)).status).toBe(404);
    expect((await (await login('ccsPresident')).get(`/manage/items/${ccsItem.id}/edit`)).status).toBe(200);
  });

  it('a walk-in loan from the council desk refuses a student who is not a member', async () => {
    const res = await post(await login('ccsPresident'), '/manage/items/loans', {
      student_no: (await one('SELECT student_no FROM users WHERE email = ?', ['aisha.mamalinta@my.cspc.edu.ph'])).student_no,
      item_id: String(ccsItem.id), quantity: '1', due_date: inFuture(1), notes: ''
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('not an active member of CCS-CSC');
  });

  it('a council officer without a lending position (Treasurer) is refused (403)', async () => {
    expect((await (await login('ccsTreasurer')).get('/manage/items')).status).toBe(403);
  });
});

describe('C111: councils may have a Property Custodian; clubs may not', () => {
  it('the position list', () => {
    expect(orgMemberModel.requestablePositions(ccs.id, 'student_government')).toContain('property_custodian');
    expect(orgMemberModel.requestablePositions(1, 'student_government')).toContain('property_custodian');
    expect(orgMemberModel.requestablePositions(99, 'academic')).not.toContain('property_custodian');
  });

  it('the council menu bar has "Borrow items"', async () => {
    expect((await request(app).get(`/orgs/${ccs.id}`)).text).toContain(`href="/items?org=${ccs.id}"`);
  });
});
