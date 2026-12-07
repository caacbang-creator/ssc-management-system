// C84: UI/UX patterns that the server renders (the CSS does the rest): toasts, registration in steps,
// type-ahead suggestions, and the intro not replaying after logging in.
const { pool, request, app, visitor, login, post } = require('./helpers');

afterAll(() => pool.end());

describe('toasts (C84)', () => {
  it('a success message is a toast that can be closed; it is read out as a status', async () => {
    const agent = await login('member');
    await post(agent, '/settings', { firstName: 'Paolo', lastName: 'Reyes', college: 'CCS', program: 'BSCS', yearLevel: '2', section: '2A' });
    const text = (await agent.get('/settings')).text;
    expect(text).toContain('class="toast toast-success" role="status"');
    expect(text).toContain('Your settings are saved.');
    expect(text).toContain('aria-label="Close this message"');
  });
  it('an error message is an alert toast without the timer', async () => {
    const agent = await login('member');
    await agent.get('/dashboard');   // uses up the login message
    await post(agent, '/events/999999/cancel');   // no registration to cancel: an error message (C105: the join route is gone)
    const text = (await agent.get('/orgs/1')).text;
    expect(text).toContain('class="toast toast-error" role="alert"');
    expect(text).not.toContain('toast-timer');
  });
});

describe('registration in 4 steps (C84)', () => {
  it('the form has the stepper, four panels and Next links to each step', async () => {
    const text = (await request(app).get('/register')).text;
    expect(text).toContain('class="steps-form wizard"');
    for (const n of [1, 2, 3, 4]) expect(text).toContain(`id="reg-step-${n}"`);
    expect(text).toContain('href="#reg-step-2"');
  });
  it('after an error every step is shown together (no wizard), so no error is hidden', async () => {
    const res = await post(await visitor(), '/register', { firstName: '' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('class="steps-form"');
    expect(res.text).not.toContain('class="stepper"');
  });
});

describe('type-ahead search (C84)', () => {
  it('the organization search suggests organizations while typing', async () => {
    const text = (await request(app).get('/orgs')).text;
    expect(text).toContain('list="org-suggestions"');
    expect(text).toContain('<option value="CCS-CSC">');
  });
});

describe('the intro after logging in (C82, C84)', () => {
  it('logging in (a new session) does not play the intro again', async () => {
    const agent = await login('member');
    expect((await agent.get('/dashboard')).text).not.toContain('class="intro"');
  });
});

// C108: pop-ups get an × and open without animation; closing one does not replay the row's entrance animation
describe('C108: confirm pop-ups', () => {
  it('the script adds a labelled × and marks the pop-up\'s surroundings so they do not animate again', async () => {
    const js = (await request(app).get('/js/app.js')).text;
    expect(js).toContain("close.className = 'confirm-close'");
    expect(js).toContain("setAttribute('aria-label', 'Close')");
    expect(js).toContain("classList.add('no-replay')");
  });

  it('the stylesheet has no open animation on the pop-up any more', async () => {
    const css = (await request(app).get('/css/style.css')).text;
    expect(css).not.toContain('c84-modal');
    expect(css).not.toMatch(/details\.confirm\[open\] > \.confirm-box \{ animation/);
    expect(css).toMatch(/\.no-replay \{ animation: none; transform: none; \}/);
  });
});
