import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateEmail,
  stripCodeFences,
  buildRetryInstruction,
} from '../src/generate.js';
import { validateEmail } from '../src/validate.js';

const KEY = 'sk-test-secret-value';

const INPUT = {
  recipientName: 'Jane Doe',
  companyName: 'Riverline Sportsbook',
  description: 'A sportsbook operator with high withdrawal volume and KYC tickets.',
  tone: 'direct',
  helper: null,
  tier: 'LOW',
};

const COMPLIANT = `Hi Jane,

Raphie helps support teams at Riverline Sportsbook automate repetitive workflows like KYC checks and withdrawals. Agents keep the judgment calls while routine questions get fast, policy aware replies.

Would you be open to a quick 15-minute call next week?

Best,
Raphie`;

const EM_DASH_DRAFT = `Hi Jane,

Raphie helps Riverline Sportsbook automate support — fast. Agents keep the judgment calls.

Would you be open to a quick 15-minute call?

Best,
Raphie`;

const SANITIZABLE_DRAFT = `Hi Jane,

Raphie helps Riverline Sportsbook with support. This is fantastic — really! We help teams!

Would you be open to a quick 15-minute call?

Best,
Raphie`;

function completion(content) {
  return { choices: [{ message: { content } }] };
}

function fakeClient(handler) {
  return { chat: { completions: { create: handler } } };
}

test('retries with the previous draft and the violation list', async () => {
  const seen = [];
  const client = fakeClient(async (params) => {
    seen.push(params.messages);
    return seen.length === 1 ? completion(EM_DASH_DRAFT) : completion(COMPLIANT);
  });

  const result = await generateEmail({
    input: INPUT,
    client,
    sleep: async () => {},
  });

  assert.equal(result.attempts, 2);
  assert.equal(result.sanitized, false);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].at(-2).role, 'assistant');
  assert.match(seen[1].at(-2).content, /automate support/);
  assert.equal(seen[1].at(-1).role, 'user');
  assert.match(seen[1].at(-1).content, /em dash found/);
});

test('sanitizes after the final failed attempt and re-validates', async () => {
  let calls = 0;
  const client = fakeClient(async () => {
    calls += 1;
    return completion(SANITIZABLE_DRAFT);
  });

  const result = await generateEmail({
    input: INPUT,
    client,
    maxAttempts: 3,
    sleep: async () => {},
  });

  assert.equal(calls, 3);
  assert.equal(result.attempts, 3);
  assert.equal(result.sanitized, true);
  assert.ok(!result.email.includes('\u2014'));
  assert.ok(!/fantastic/i.test(result.email));
  assert.ok((result.email.match(/!/g) || []).length <= 1);
  assert.deepEqual(
    validateEmail(result.email, {
      recipientName: INPUT.recipientName,
      companyName: INPUT.companyName,
    }),
    [],
  );
});

test('fails with violations when sanitizing cannot fix the draft', async () => {
  const missingCompany = COMPLIANT.replace('Riverline Sportsbook', 'the company');
  const client = fakeClient(async () => completion(missingCompany));

  await assert.rejects(
    () =>
      generateEmail({
        input: INPUT,
        client,
        maxAttempts: 2,
        sleep: async () => {},
      }),
    (error) => {
      assert.equal(error.name, 'EmailValidationError');
      assert.ok(
        error.violations.some((violation) => /company name/.test(violation)),
      );
      return true;
    },
  );
});

test('retries 429 twice with backoff and never logs the API key', async () => {
  let calls = 0;
  const delays = [];
  const logs = [];
  const client = fakeClient(async () => {
    calls += 1;
    if (calls === 1) {
      const error = new Error(`rate limited for ${KEY}`);
      error.status = 429;
      throw error;
    }
    return completion(COMPLIANT);
  });

  const result = await generateEmail({
    input: INPUT,
    client,
    apiKey: KEY,
    sleep: async (ms) => {
      delays.push(ms);
    },
    random: () => 0,
    log: (message) => logs.push(message),
  });

  assert.equal(result.email, COMPLIANT);
  assert.equal(result.attempts, 1);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [500]);
  assert.ok(logs.some((message) => /retrying/.test(message)));
  assert.ok(!logs.join('\n').includes(KEY));
});

test('gives up after two LLM retries', async () => {
  let calls = 0;
  const client = fakeClient(async () => {
    calls += 1;
    const error = new Error('server error');
    error.status = 500;
    throw error;
  });

  await assert.rejects(
    () =>
      generateEmail({
        input: INPUT,
        client,
        apiKey: KEY,
        sleep: async () => {},
      }),
    /OpenAI request failed \(HTTP 500\)/,
  );

  assert.equal(calls, 3);
});

test('fails clearly on an empty completion', async () => {
  const client = fakeClient(async () => ({
    choices: [{ message: { content: '   ' } }],
  }));

  await assert.rejects(
    () => generateEmail({ input: INPUT, client }),
    /empty completion/,
  );
});

test('401 produces a clear message without the key', async () => {
  const client = fakeClient(async () => {
    const error = new Error(`Incorrect API key provided: ${KEY}`);
    error.status = 401;
    throw error;
  });

  await assert.rejects(
    () => generateEmail({ input: INPUT, client, apiKey: KEY }),
    (error) => {
      assert.match(error.message, /HTTP 401/);
      assert.match(error.message, /OPENAI_API_KEY/);
      assert.ok(!error.message.includes(KEY));
      return true;
    },
  );
});

test('stripCodeFences removes fences, preambles and wrapping quotes', () => {
  assert.equal(stripCodeFences('```\nHi Jane,\n```'), 'Hi Jane,');
  assert.equal(stripCodeFences('Here is the email:\nHi Jane,'), 'Hi Jane,');
  assert.equal(stripCodeFences('"Hi Jane,"'), 'Hi Jane,');
});

test('buildRetryInstruction lists every violation', () => {
  const instruction = buildRetryInstruction(['one', 'two']);
  assert.match(instruction, /- one/);
  assert.match(instruction, /- two/);
  assert.match(instruction, /full email only/);
});
