// Venue scheduling (C64): each venue's own open days and hours, the SASO head's edit page,
// and the public venue schedule.
const { pool, request, app, visitor, login, post, one, resetDatabase } = require('./helpers');
const { checkHours, daysLabel } = require('../models/venueModel');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());

// The first date at least minOffset days from today that falls on the given weekday (0 = Sunday)
function nextWeekday(weekday, minOffset = 30) {
  const d = new Date();
  d.setDate(d.getDate() + minOffset);
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const formatTime = (t) => t;   // the unit tests only check which message comes back
const auditorium = { name: 'CSPC Auditorium', open_time: '08:00:00', close_time: '17:00:00', open_days: ['mon', 'tue', 'wed', 'thu', 'fri'] };

describe('checkHours (unit)', () => {
  it('a time inside the hours on an open day fits', () => {
    expect(checkHours(auditorium, nextWeekday(1), '08:00', '17:00', formatTime)).toBeNull();
  });
  it('a closed day is refused and names the open days', () => {
    expect(checkHours(auditorium, nextWeekday(6), '09:00', '10:00', formatTime))
      .toBe('CSPC Auditorium is closed on Saturdays. It is open Monday to Friday.');
  });
  it('starting before opening or ending after closing is refused', () => {
    expect(checkHours(auditorium, nextWeekday(2), '07:59', '09:00', formatTime)).toContain('can be booked from');
    expect(checkHours(auditorium, nextWeekday(2), '16:00', '17:01', formatTime)).toContain('can be booked from');
  });
  it('no end time counts as two hours', () => {
    expect(checkHours(auditorium, nextWeekday(3), '15:00', null, formatTime)).toBeNull();          // 15:00-17:00
    expect(checkHours(auditorium, nextWeekday(3), '15:01', null, formatTime)).toContain('counts as 2 hours');
  });
  it('daysLabel words the days', () => {
    expect(daysLabel(['mon', 'tue', 'wed', 'thu', 'fri'])).toBe('Monday to Friday');
    expect(daysLabel(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])).toBe('every day');
    expect(daysLabel(['fri', 'mon', 'wed'])).toBe('Monday, Wednesday and Friday');
    expect(daysLabel(['sat'])).toBe('Saturday');
  });
});

describe('saving an event checks the venue hours (C64)', () => {
  let venue;
  beforeAll(async () => {
    venue = await one("SELECT id FROM venues WHERE name = 'CSPC Auditorium'");
  });
  const form = (overrides) => ({
    title: 'Venue Hours Test', description: 'Testing the venue hours.', venue: '', venue_id: String(venue.id),
    event_date: '', start_time: '', end_time: '', capacity: '', ...overrides
  });

  it('a Saturday at the Auditorium is refused (422)', async () => {
    const res = await post(await login('ccsPresident'), '/manage/events', form({ event_date: nextWeekday(6), start_time: '09:00', end_time: '11:00' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('CSPC Auditorium is closed on Saturdays');
  });
  it('after closing time is refused (422)', async () => {
    const res = await post(await login('ccsPresident'), '/manage/events', form({ event_date: nextWeekday(2), start_time: '16:00', end_time: '19:00' }));
    expect(res.status).toBe(422);
    expect(res.text).toContain('can be booked from 8:00 AM to 5:00 PM only');
  });
  it('inside the hours on an open day is saved (303)', async () => {
    const res = await post(await login('ccsPresident'), '/manage/events', form({ event_date: nextWeekday(2), start_time: '09:00', end_time: '11:00' }));
    expect(res.status).toBe(303);
  });
  it('the event form lists each venue with its days and hours', async () => {
    const page = await (await login('ccsPresident')).get('/manage/events/new');
    expect(page.text).toContain('CSPC Auditorium: Monday to Friday, 8:00 AM to 5:00 PM');
  });
});

describe('the SASO head edits a venue (C64)', () => {
  let venue;
  beforeAll(async () => {
    venue = await one("SELECT id FROM venues WHERE name = 'CSPC Amphitheater'");
  });
  it('closing before opening and no days are refused (422)', async () => {
    const head = await login('sasoAdmin');
    expect((await post(head, `/saso/venues/${venue.id}`, { open_time: '18:00', close_time: '07:00', open_days: ['mon'] })).status).toBe(422);
    const res = await post(head, `/saso/venues/${venue.id}`, { open_time: '07:00', close_time: '18:00' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Tick at least one day');
  });
  it('an unknown day value is ignored (allow-list)', async () => {
    const head = await login('sasoAdmin');
    expect((await post(head, `/saso/venues/${venue.id}`, { open_time: '07:00', close_time: '18:00', open_days: ['funday'] })).status).toBe(422);
  });
  it('valid hours are saved and shown publicly', async () => {
    const head = await login('sasoAdmin');
    const res = await post(head, `/saso/venues/${venue.id}`, { open_time: '06:30', close_time: '19:00', open_days: ['mon', 'wed', 'fri'] });
    expect(res.status).toBe(303);
    const saved = await one('SELECT open_time, close_time, open_days FROM venues WHERE id = ?', [venue.id]);
    expect(saved).toMatchObject({ open_time: '06:30:00', close_time: '19:00:00', open_days: 'mon,wed,fri' });
    const page = await request(app).get(`/venues/${venue.id}`);
    expect(page.text).toContain('Open Monday, Wednesday and Friday, 6:30 AM to 7:00 PM.');
  });
  it('a venue that does not exist is 404', async () => {
    const head = await login('sasoAdmin');
    expect((await head.get('/saso/venues/99999/edit')).status).toBe(404);
    expect((await post(head, '/saso/venues/abc', { open_time: '07:00', close_time: '18:00', open_days: ['mon'] })).status).toBe(404);
  });
  it('only the SASO head edits venues (403)', async () => {
    expect((await (await login('sasoModerator')).get(`/saso/venues/${venue.id}/edit`)).status).toBe(403);
    expect((await post(await login('sscPresident'), `/saso/venues/${venue.id}`, { open_time: '07:00', close_time: '18:00', open_days: ['mon'] })).status).toBe(403);
  });
});

describe('public venue schedule (C64)', () => {
  it('the venue list is public', async () => {
    const res = await (await visitor()).get('/venues');
    expect(res.status).toBe(200);
    expect(res.text).toContain('CSPC Gymnasium');
    expect(res.text).toContain('CSPC Auditorium');
    expect(res.text).toContain('CSPC Amphitheater');
  });
  it('a published booking shows its title', async () => {
    const e = await one("SELECT venue_id, DATE_FORMAT(event_date, '%Y-%m') AS m FROM events WHERE title = 'Leadership Training Seminar'");
    const res = await request(app).get(`/venues/${e.venue_id}?month=${e.m}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('Leadership Training Seminar');
  });
  it('a booking waiting for approval shows "On hold", never its title', async () => {
    const e = await one("SELECT venue_id, DATE_FORMAT(event_date, '%Y-%m') AS m FROM events WHERE title = 'Web Development Workshop'");
    const res = await request(app).get(`/venues/${e.venue_id}?month=${e.m}`);
    expect(res.text).toContain('On hold');
    expect(res.text).not.toContain('Web Development Workshop');
  });
  it('a bad or retired venue id is 404', async () => {
    expect((await request(app).get('/venues/abc')).status).toBe(404);
    expect((await request(app).get('/venues/99999')).status).toBe(404);
  });
});
