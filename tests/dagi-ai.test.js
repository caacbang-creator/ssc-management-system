// C97: DAGI words its answers with Claude Haiku 5.5, from SASO's FAQ only, within a monthly peso limit.
// These tests NEVER call the real service: a fake client stands in for it (setClientForTests).
const { pool, login, visitor, post, one, resetDatabase } = require('./helpers');
const dagiAi = require('../dagiAi');

beforeAll(() => resetDatabase());
afterAll(() => pool.end());
afterEach(() => dagiAi.setClientForTests(null));

// A fake Claude: records what it was sent and gives back the reply we choose
function fakeClaude(reply, usage = { input_tokens: 3000, output_tokens: 200 }) {
  const calls = [];
  return {
    calls,
    messages: {
      create: async (params) => {
        calls.push(params);
        if (reply instanceof Error) throw reply;
        return { stop_reason: 'end_turn', usage, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: reply }] };
      }
    }
  };
}

const spent = async () => Number(((await pool.query(
  "SELECT cost_pesos FROM dagi_ai_usage WHERE month = DATE_FORMAT(CURDATE(), '%Y-%m')"))[0][0] || { cost_pesos: 0 }).cost_pesos);

describe('reading the AI reply (no database)', () => {
  const entries = [{ id: 4, question: 'How do I join?' }, { id: 9, question: 'Field trips' }];
  it('takes the answer text and the entry it names; an unknown entry gives no link', () => {
    expect(dagiAi.readAnswer('Go to Organizations and press Join.\nSOURCE: 4', entries)).toEqual({ kind: 'faq', text: 'Go to Organizations and press Join.', entryId: 4 });
    expect(dagiAi.readAnswer('Some answer.\nSOURCE: 77', entries)).toEqual({ kind: 'faq', text: 'Some answer.', entryId: null });
  });
  it('"not in the FAQ" and an empty reply mean no AI answer', () => {
    expect(dagiAi.readAnswer('NOT_IN_FAQ', entries)).toEqual({ notFound: true });
    expect(dagiAi.readAnswer('   ', entries)).toEqual({ notFound: true });
  });
  it('a cost in pesos from the token counts (US$0.10 / US$0.50 per million, ₱58 to the dollar)', () => {
    expect(dagiAi.costPesos({ input_tokens: 1e6, output_tokens: 0 })).toBeCloseTo(5.8);
    expect(dagiAi.costPesos({ input_tokens: 0, output_tokens: 1e6 })).toBeCloseTo(29);
  });
});

describe('C97: DAGI with the AI', () => {
  it('without a key (and in tests) the AI is off: DAGI still answers by word matching', async () => {
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'How do I join an organization?', back: '/dagi' });
    const text = (await v.get('/dagi')).text;
    expect(text).not.toContain('Worded by AI');
    expect(text).toContain('dagi-answer-title');
  });

  it('the AI answer is shown, labelled, with a link to the staff-written entry; the cost is counted', async () => {
    const entry = await one("SELECT id, question FROM dagi_faqs WHERE kind = 'faq' ORDER BY id LIMIT 1");
    const fake = fakeClaude(`Open Organizations, choose one, and press Join.\nSOURCE: ${entry.id}`);
    dagiAi.setClientForTests(fake);
    const before = await spent();

    const v = await visitor();
    expect((await post(v, '/dagi/ask', { question: 'paano sumali sa org?', back: '/dagi' })).status).toBe(303);
    const text = (await v.get('/dagi')).text;
    expect(text).toContain('Worded by AI from SASO');
    expect(text).toContain('Open Organizations, choose one, and press Join.');
    expect(text).toContain(`href="/dagi/entries/${entry.id}"`);
    expect(await spent()).toBeGreaterThan(before);

    // Only the FAQ goes in the instructions; the question goes alone in the user message; Claude Haiku 5.5
    const sent = fake.calls[0];
    expect(sent.model).toBe('claude-haiku-5-5');
    expect(sent.system).toContain(entry.question.replace(/[<>]/g, ''));
    expect(sent.system).not.toContain('paano sumali');
    expect(sent.messages).toEqual([{ role: 'user', content: 'paano sumali sa org?' }]);
  });

  it('when the FAQ does not cover it, DAGI says it is not sure and offers SASO staff', async () => {
    dagiAi.setClientForTests(fakeClaude('NOT_IN_FAQ'));
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'where is the canteen', back: '/dagi' });
    const text = (await v.get('/dagi')).text;
    expect(text).toContain("I'm not sure about that one.");
    expect(text).not.toContain('Worded by AI');
  });

  it('a failing service never breaks DAGI: word matching answers instead', async () => {
    dagiAi.setClientForTests(fakeClaude(new Error('connection reset')));
    const v = await visitor();
    expect((await post(v, '/dagi/ask', { question: 'How do I join an organization?', back: '/dagi' })).status).toBe(303);
    const text = (await v.get('/dagi')).text;
    expect(text).not.toContain('Worded by AI');
    expect(text).toContain('dagi-answer-title');
  });

  it('at the monthly limit DAGI stops calling the AI; SASO staff see the cost and "Limit reached"', async () => {
    await pool.query(
      `INSERT INTO dagi_ai_usage (month, answers, cost_pesos) VALUES (DATE_FORMAT(CURDATE(), '%Y-%m'), 900, 30)
       ON DUPLICATE KEY UPDATE answers = 900, cost_pesos = 30`
    );
    const fake = fakeClaude('Should not be asked.\nSOURCE: 1');
    dagiAi.setClientForTests(fake);
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'How do I join an organization?', back: '/dagi' });
    expect(fake.calls).toHaveLength(0);
    expect((await v.get('/dagi')).text).not.toContain('Worded by AI');

    const page = (await (await login('sasoModerator')).get('/saso/dagi')).text;
    expect(page).toContain('₱30.00 of ₱30.00 used');
    expect(page).toContain('Limit reached');
  });

  it('the privacy notice says what DAGI sends to the AI', async () => {
    const text = (await (await visitor()).get('/privacy')).text;
    expect(text).toContain("Anthropic's Claude AI");
  });
});

describe('C97a: general advice, a follow-up question, memory of the conversation, the warning', () => {
  it('reads GENERAL: and ASK: replies', () => {
    expect(dagiAi.readAnswer('GENERAL: Plan it two weeks ahead.', [])).toEqual({ kind: 'general', text: 'Plan it two weeks ahead.', entryId: null });
    expect(dagiAi.readAnswer('ASK: As a member or as an officer?', [])).toEqual({ kind: 'followup', text: 'As a member or as an officer?', entryId: null });
  });

  it('general advice is shown marked "not from SASO\'s FAQ"', async () => {
    await pool.query('DELETE FROM dagi_ai_usage');
    dagiAi.setClientForTests(fakeClaude('GENERAL: Start with the goal, then list the tasks and who does each one.'));
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'how do I write a good activity proposal', back: '/dagi' });
    const text = (await v.get('/dagi')).text;
    expect(text).toContain("General advice, not from SASO's FAQ");
    expect(text).toContain('Start with the goal, then list the tasks');
  });

  it('DAGI can ask back, and the next question is sent with the earlier ones', async () => {
    dagiAi.setClientForTests(fakeClaude('ASK: Do you mean joining as a member or as an officer?'));
    const v = await visitor();
    await post(v, '/dagi/ask', { question: 'how to join', back: '/dagi' });
    expect((await v.get('/dagi')).text).toContain('DAGI needs one more detail:');

    const fake = fakeClaude('GENERAL: Talk to the organization President first.');
    dagiAi.setClientForTests(fake);
    await post(v, '/dagi/ask', { question: 'as an officer', back: '/dagi' });
    expect(fake.calls[0].messages).toEqual([
      { role: 'user', content: 'how to join' },
      { role: 'assistant', content: 'Do you mean joining as a member or as an officer?' },
      { role: 'user', content: 'as an officer' }
    ]);
  });

  it('every page with DAGI warns that it can make mistakes (the AI on or off)', async () => {
    const v = await visitor();
    expect((await v.get('/dagi')).text).toContain('DAGI can make mistakes.');
    expect((await v.get('/orgs')).text).toContain('DAGI can make mistakes.');
  });
});
