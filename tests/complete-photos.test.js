// C96: marking an event completed asks for photos in the same form, optional. Same upload rules as the
// Photos page (C13): role before multer, real JPG/PNG/WebP only, server-chosen names, a refused form keeps no file.
const fs = require('fs');
const path = require('path');
const { pool, login, one, resetDatabase } = require('./helpers');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
const FAKE = Buffer.from('plain text pretending to be a picture');
const dir = path.join(__dirname, '..', 'public', 'uploads', 'events');
const photos = async (id) => (await pool.query('SELECT file_path FROM event_photos WHERE event_id = ?', [id]))[0];
const status = async (id) => (await one('SELECT status FROM events WHERE id = ?', [id])).status;

// The report form as the browser sends it: multipart, the CSRF field first, then the fields and the photos
function complete(agent, id, fields, files = []) {
  let req = agent.post(`/manage/events/${id}/complete`).field('_csrf', agent.csrf);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  for (const [i, file] of files.entries()) req = req.attach('photos', file, { filename: `p${i}.png`, contentType: 'image/png' });
  return req;
}

describe('C96: photos when marking an event completed', () => {
  let event;
  beforeAll(async () => { event = await one("SELECT id FROM events WHERE title = 'SSC General Assembly'"); });

  it('the report form asks for photos, optional, and can send files', async () => {
    const text = (await (await login('sscPro')).get(`/manage/events/${event.id}`)).text;
    expect(text).toContain('enctype="multipart/form-data"');
    expect(text).toContain('name="photos"');
    expect(text).toContain('Photos of the event <span class="optional">(optional)</span>');
  });

  it('a fake image is refused (422): the event stays published and no file is kept', async () => {
    fs.mkdirSync(dir, { recursive: true });
    const before = fs.readdirSync(dir).length;
    const pro = await login('sscPro');
    const res = await complete(pro, event.id, { documentation: 'About 120 students came.', attendance: '120' }, [FAKE]);
    expect(res.status).toBe(422);
    expect(res.text).toContain('Choose them again');
    expect(await status(event.id)).toBe('published');
    expect(await photos(event.id)).toEqual([]);
    expect(fs.readdirSync(dir).length).toBe(before);
  });

  it('the report with two real photos: completed, both photos saved with server-chosen names', async () => {
    const pro = await login('sscPro');
    const res = await complete(pro, event.id, { documentation: 'About 120 students came.', attendance: '120' }, [PNG, PNG]);
    expect(res.status).toBe(303);
    expect(await status(event.id)).toBe('completed');
    const saved = await photos(event.id);
    expect(saved).toHaveLength(2);
    for (const p of saved) {
      expect(p.file_path).toMatch(/^\/uploads\/events\/\d+-[0-9a-f]{12}\.png$/);
      expect(fs.existsSync(path.join(__dirname, '..', 'public', p.file_path))).toBe(true);
    }
  });

  it('a forged form (no CSRF token) is refused (403) and its files deleted', async () => {
    const other = await one("SELECT id FROM events WHERE status = 'published' AND title <> 'SSC General Assembly' LIMIT 1");
    const before = fs.readdirSync(dir).length;
    const pro = await login('sscPro');
    const res = await pro.post(`/manage/events/${other ? other.id : event.id}/complete`)
      .field('documentation', 'x').field('attendance', '1')
      .attach('photos', PNG, { filename: 'x.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
    await new Promise((r) => setTimeout(r, 100));
    expect(fs.readdirSync(dir).length).toBe(before);
  });
});
