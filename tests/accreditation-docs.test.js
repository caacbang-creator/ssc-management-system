// Accreditation documents (C65): uploads with their exception paths, private files, the tracker,
// the deadline and the reminders. The SSC's application for this school year is deleted first,
// so the SSC President walks the whole flow from the start.
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');
const { ITEM_KEYS } = require('../models/accreditationModel');
const { schoolYearOf } = require('../models/orgMemberModel');
const { sendAccreditationReminders } = require('../reminders');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
const FAKE_PDF = Buffer.from('this is plain text pretending to be a PDF');

function day(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// A multipart upload with the agent's CSRF token (multer reads it, then upload.js checks it)
function upload(agent, key, { body = PDF, filename = 'doc.pdf', type = 'application/pdf', validUntil = '' } = {}) {
  return agent.post(`/manage/accreditation/items/${key}`)
    .field('_csrf', agent.csrf)
    .field('valid_until', validUntil)
    .attach('file', body, { filename, contentType: type });
}

const schoolYear = schoolYearOf();
let sscOrgId;
let applicationId;

beforeAll(async () => {
  resetDatabase();
  sscOrgId = (await one("SELECT id FROM organizations WHERE acronym = 'SSC'")).id;
  await pool.query('DELETE FROM accreditations WHERE org_id = ? AND school_year = ?', [sscOrgId, schoolYear]);
  const president = await login('sscPresident');
  await post(president, '/manage/accreditation/start');
  applicationId = (await one('SELECT id FROM accreditations WHERE org_id = ? AND school_year = ?', [sscOrgId, schoolYear])).id;
});
afterAll(() => pool.end());

describe('uploading a document (exception paths)', () => {
  it('sending with documents missing is refused; the application stays a draft', async () => {
    const res = await post(await login('sscPresident'), '/manage/accreditation/submit', { remarks: '' });
    expect(res.status).toBe(303);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [applicationId])).status).toBe('draft');
  });
  it('a text file sent as "application/pdf" is refused (first bytes, 422)', async () => {
    const res = await upload(await login('sscPresident'), 'constitution', { body: FAKE_PDF });
    expect(res.status).toBe(422);
    expect(res.text).toContain('not a real PDF, JPG or PNG');
  });
  it('another file type is refused (422)', async () => {
    const res = await upload(await login('sscPresident'), 'constitution', { body: FAKE_PDF, filename: 'doc.txt', type: 'text/plain' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Choose a PDF, JPG or PNG file.');
  });
  it('a "valid until" date in the past is refused (422)', async () => {
    const res = await upload(await login('sscPresident'), 'constitution', { validUntil: day(-1) });
    expect(res.status).toBe(422);
    expect(res.text).toContain('already expired');
  });
  it('an unknown document key is 404', async () => {
    expect((await upload(await login('sscPresident'), 'evil')).status).toBe(404);
  });
  it('a forged upload without the CSRF token is refused (403)', async () => {
    const agent = await login('sscPresident');
    const res = await agent.post('/manage/accreditation/items/constitution').attach('file', PDF, { filename: 'doc.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(403);
  });
  it('C76: a plain member cannot upload (403); an officer cannot send it to SASO (403); a visitor logs in', async () => {
    expect((await upload(await login('member'), 'constitution')).status).toBe(403);
    expect((await post(await login('sscTreasurer'), '/manage/accreditation/submit', { remarks: '' })).status).toBe(403);
    expect((await post(await login('sscTreasurer'), '/manage/accreditation/start')).status).toBe(403);
    const guest = await visitor();
    expect((await upload(guest, 'constitution')).status).toBe(303);
  });
  it('nothing was saved by the refused uploads', async () => {
    const row = await one('SELECT file_name FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?', [applicationId, 'constitution']);
    expect(row.file_name).toBeNull();
  });
});

describe('a real upload and who can open it', () => {
  it('a real PDF is saved (303) with its expiry date, by any officer (C76: here the Treasurer)', async () => {
    const res = await upload(await login('sscTreasurer'), 'constitution', { validUntil: day(200) });
    expect(res.status).toBe(303);
    const row = await one(
      "SELECT file_name, file_type, DATE_FORMAT(valid_until, '%Y-%m-%d') AS valid_until FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?",
      [applicationId, 'constitution']);
    expect(row).toMatchObject({ file_type: 'pdf', valid_until: day(200) });
    expect(row.file_name).toMatch(/^\d+-[0-9a-f]{16}\.pdf$/);   // the server chose the name
  });
  it('the President opens it; it is never a public file', async () => {
    const res = await (await login('sscPresident')).get('/manage/accreditation/files/constitution');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    const { file_name: name } = await one('SELECT file_name FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?', [applicationId, 'constitution']);
    expect((await request(app).get(`/uploads/accreditation/${name}`)).status).toBe(404);
    expect((await request(app).get(`/uploads-private/accreditation/${name}`)).status).toBe(404);
  });
  it('SASO cannot see a draft\'s files yet (404)', async () => {
    expect((await (await login('sasoModerator')).get(`/saso/accreditations/${applicationId}/files/constitution`)).status).toBe(404);
  });
  it('another organization\'s President, a student and a visitor cannot open it', async () => {
    expect((await (await login('ccsPresident')).get(`/saso/accreditations/${applicationId}/files/constitution`)).status).toBe(403);
    expect((await (await login('student')).get('/manage/accreditation/files/constitution')).status).toBe(403);
    const res = await (await visitor()).get('/manage/accreditation/files/constitution');
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe('/login');
  });
  it('a PNG is accepted too', async () => {
    expect((await upload(await login('sscPresident'), 'org_structure', { body: PNG, filename: 'chart.png', type: 'image/png' })).status).toBe(303);
    expect((await one('SELECT file_type FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?', [applicationId, 'org_structure'])).file_type).toBe('png');
  });
});

describe('reminders (C65)', () => {
  it('a President whose application is not sent is reminded once before the deadline', async () => {
    await pool.query('REPLACE INTO accreditation_deadlines (school_year, due_date) VALUES (?, ?)', [schoolYear, day(3)]);
    const president = await one('SELECT id FROM users WHERE email = ?', ['jodelatorre@my.cspc.edu.ph']);
    await sendAccreditationReminders();
    const first = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE '%accreditation is due in 3 days%'", [president.id]);
    expect(Number(first.n)).toBe(1);
    await sendAccreditationReminders();   // the next hourly run sends nothing again
    const second = await one("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE '%accreditation is due%'", [president.id]);
    expect(Number(second.n)).toBe(1);
  });
  it('a document expiring within 7 days is reminded once', async () => {
    await pool.query('UPDATE accreditation_items SET valid_until = ? WHERE accreditation_id = ? AND item_key = ?', [day(5), applicationId, 'constitution']);
    await sendAccreditationReminders();
    await sendAccreditationReminders();
    const n = await one("SELECT COUNT(*) AS n FROM notifications WHERE message LIKE '%Constitution and by-laws\" expires soon%'");
    expect(Number(n.n)).toBe(1);
  });
});

describe('send, review and approve (C65 rules)', () => {
  it('with every document uploaded, the application is sent', async () => {
    const president = await login('sscPresident');
    for (const key of ITEM_KEYS.filter((k) => !['constitution', 'org_structure'].includes(k))) {
      expect((await upload(president, key)).status).toBe(303);
    }
    expect((await post(president, '/manage/accreditation/submit', { remarks: 'All documents attached.' })).status).toBe(303);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [applicationId])).status).toBe('submitted');
  });
  it('after sending, documents cannot be changed', async () => {
    const before = await one('SELECT file_name FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?', [applicationId, 'member_list']);
    await upload(await login('sscPresident'), 'member_list');
    const after = await one('SELECT file_name FROM accreditation_items WHERE accreditation_id = ? AND item_key = ?', [applicationId, 'member_list']);
    expect(after.file_name).toBe(before.file_name);
  });
  it('SASO opens the files once sent', async () => {
    const res = await (await login('sasoModerator')).get(`/saso/accreditations/${applicationId}/files/constitution`);
    expect(res.status).toBe(200);
  });
  it('an expired document blocks approval, even with every line accepted', async () => {
    const moderator = await login('sasoModerator');
    await post(moderator, `/saso/accreditations/${applicationId}/start`);
    await post(moderator, `/saso/accreditations/${applicationId}/items`, { received: ITEM_KEYS });
    expect(Number((await one('SELECT COUNT(*) AS n FROM accreditation_items WHERE accreditation_id = ? AND is_received = 1', [applicationId])).n)).toBe(ITEM_KEYS.length);
    await pool.query('UPDATE accreditation_items SET valid_until = ? WHERE accreditation_id = ? AND item_key = ?', [day(-1), applicationId, 'constitution']);
    await post(await login('sasoAdmin'), `/saso/accreditations/${applicationId}/approve`);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [applicationId])).status).toBe('under_review');
  });
  it('with nothing expired, the SASO head approves', async () => {
    await pool.query('UPDATE accreditation_items SET valid_until = NULL WHERE accreditation_id = ?', [applicationId]);
    await post(await login('sasoAdmin'), `/saso/accreditations/${applicationId}/approve`);
    expect((await one('SELECT status FROM accreditations WHERE id = ?', [applicationId])).status).toBe('approved');
  });
});

describe('accreditation tracker (C65)', () => {
  it('SASO staff see every organization; others cannot (403)', async () => {
    const res = await (await login('sasoModerator')).get('/saso/tracker');
    expect(res.status).toBe(200);
    expect(res.text).toContain('CTDE-SC');
    expect(res.text).toContain('No application yet');
    expect((await (await login('ccsPresident')).get('/saso/tracker')).status).toBe(403);
    expect((await (await login('superadmin')).get('/saso/tracker')).status).toBe(403);
  });
  it('only the SASO head sets the deadline, inside the school year', async () => {
    expect((await post(await login('sasoModerator'), '/saso/tracker/deadline', { due_date: day(20) })).status).toBe(403);
    const head = await login('sasoAdmin');
    expect((await post(head, '/saso/tracker/deadline', { due_date: 'soon' })).status).toBe(422);
    expect((await post(head, '/saso/tracker/deadline', { due_date: '2099-01-01' })).status).toBe(422);
    const [first] = schoolYear.split('-');
    const inside = `${Number(first) + 1}-03-15`;
    expect((await post(head, '/saso/tracker/deadline', { due_date: inside })).status).toBe(303);
    const saved = await one("SELECT DATE_FORMAT(due_date, '%Y-%m-%d') AS d FROM accreditation_deadlines WHERE school_year = ?", [schoolYear]);
    expect(saved.d).toBe(inside);
  });
});
