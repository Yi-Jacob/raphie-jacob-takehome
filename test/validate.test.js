import test from 'node:test';
import assert from 'node:assert/strict';

import {
  splitSentences,
  firstWord,
  countWords,
  getSubjectLine,
  validateEmail,
  sanitizeEmail,
} from '../src/validate.js';

const RECIPIENT = 'Jane Doe';
const COMPANY = 'Riverline Sportsbook';

const COMPLIANT = `Hi Jane,

Raphie helps support teams at Riverline Sportsbook automate repetitive workflows like KYC checks and withdrawals. Agents keep the judgment calls while routine questions get fast, policy aware replies.

Would you be open to a quick 15-minute call next week?

Best,
Raphie`;

function validate(email, options = {}) {
  return validateEmail(email, {
    recipientName: RECIPIENT,
    companyName: COMPANY,
    ...options,
  });
}

function has(violations, fragment) {
  return violations.some((violation) =>
    violation.toLowerCase().includes(fragment.toLowerCase()),
  );
}

function withBody(extra) {
  return COMPLIANT.replace(
    '\n\nWould you be open',
    `\n\n${extra}\n\nWould you be open`,
  );
}

test('compliant email passes every rule', () => {
  assert.deepEqual(validate(COMPLIANT), []);
});

test('rejects an em dash', () => {
  const violations = validate(withBody('We help teams — fast.'));
  assert.ok(has(violations, 'em dash'));
});

test('rejects an en dash used as a clause separator', () => {
  const violations = validate(withBody('We help teams – fast.'));
  assert.ok(has(violations, 'en dash'));
});

test('allows an en dash in a numeric range', () => {
  const email = withBody('We have worked in this market since 2020–2024.');
  const violations = validate(email);
  assert.ok(!has(violations, 'en dash'));
});

test('rejects Furthermore and Additionally sentence starts', () => {
  assert.ok(has(validate(withBody('Furthermore, we help.')), 'furthermore'));
  assert.ok(has(validate(withBody('Additionally, we help.')), 'additionally'));
});

test('rejects the word fantastic in any case', () => {
  assert.ok(has(validate(withBody('A Fantastic result.')), 'fantastic'));
});

test('rejects guarantee language', () => {
  assert.ok(has(validate(withBody('We ensure clean handoffs.')), 'guarantee language'));
  assert.ok(has(validate(withBody('We guarantee compliance.')), 'guarantee language'));
});

test('rejects compliance claims', () => {
  assert.ok(
    has(validate(withBody('Sensitive decisions are documented and compliant.')), 'compliant'),
  );
});

test('allows one exclamation mark and rejects two', () => {
  assert.ok(!has(validate(withBody('Great!')), 'exclamation'));
  assert.ok(has(validate(withBody('Great! Really!')), 'exclamation'));
});

test('rejects two consecutive sentences with the same first word', () => {
  const violations = validate(withBody('We help teams. We help agents.'));
  assert.ok(has(violations, 'consecutive sentences'));
});

test('ignores leading punctuation when comparing first words', () => {
  const violations = validate(withBody('We help teams. "We help agents."'));
  assert.ok(has(violations, 'consecutive sentences'));
});

test('rejects a sentence over 30 words and allows exactly 30', () => {
  const thirty = `${Array.from({ length: 30 }, (_, index) => `word${index}`).join(' ')}.`;
  const thirtyOne = `${Array.from({ length: 31 }, (_, index) => `word${index}`).join(' ')}.`;

  assert.ok(!has(validate(withBody(thirty)), 'words, max is 30'));
  assert.ok(has(validate(withBody(thirtyOne)), 'words, max is 30'));
});

test('requires recipient first name, company name and a call ask', () => {
  const withoutName = COMPLIANT.replace('Hi Jane,', 'Hi there,');
  assert.ok(has(validate(withoutName), 'recipient first name'));

  const withoutCompany = COMPLIANT.replace('Riverline Sportsbook', 'the company');
  assert.ok(has(validate(withoutCompany), 'company name'));

  const withoutAsk = COMPLIANT.replace(
    'Would you be open to a quick 15-minute call next week?',
    'Thanks for reading.',
  );
  assert.ok(has(validate(withoutAsk), 'call or meeting ask'));
});

test('accepts a soft talk ask', () => {
  const email = COMPLIANT.replace(
    'Would you be open to a quick 15-minute call next week?',
    'Let us talk next week.',
  );
  assert.deepEqual(validate(email), []);
});

test('accepts a soft talk ask with a question mark', () => {
  const email = COMPLIANT.replace(
    'Would you be open to a quick 15-minute call next week?',
    'Let us talk next week?',
  );
  assert.deepEqual(validate(email), []);
});

test('rejects bare connect as a call ask', () => {
  const email = COMPLIANT.replace(
    'Would you be open to a quick 15-minute call next week?',
    "Let's connect next week.",
  );
  assert.ok(has(validate(email), 'call or meeting ask'));
});

test('company names like Demo do not satisfy the call ask', () => {
  const email = `Hi Jane,

We help Demo Sports automate support workflows for common questions.

Thanks for reading.

Best,
Raphie`;
  assert.ok(
    has(
      validateEmail(email, {
        recipientName: 'Jane Doe',
        companyName: 'Demo Sports',
      }),
      'call or meeting ask',
    ),
  );
});

test('matches the company name case-insensitively with flexible whitespace', () => {
  const email = COMPLIANT.replace('Riverline Sportsbook', 'riverline   sportsbook');
  assert.deepEqual(validate(email), []);
});

test('handles subject expectations', () => {
  assert.ok(has(validate(COMPLIANT, { expectSubject: true }), 'subject line is missing'));
  assert.ok(
    has(validate(`Subject: Support automation\n\n${COMPLIANT}`), 'unexpected subject'),
  );
  assert.ok(
    has(
      validate(`Subject: Support automation\n\n${COMPLIANT}`, { expectSubject: true }),
      'unexpected subject',
    ) === false,
  );
  assert.ok(
    has(
      validate(`${COMPLIANT}\n\nSubject: Too late`, { expectSubject: true }),
      'first line',
    ),
  );
});

test('splitSentences skips greeting, subject, sign-off and name lines', () => {
  const sentences = splitSentences(
    'Subject: Hello\n\nHi Jane,\n\nWe help support teams.\n\nBest,\nRaphie',
  );
  assert.deepEqual(sentences, ['We help support teams.']);
});

test('splitSentences handles abbreviations', () => {
  assert.deepEqual(
    splitSentences('We work with e.g. operators in the U.S. market. We also help.'),
    ['We work with e.g. operators in the U.S. market.', 'We also help.'],
  );

  assert.deepEqual(
    splitSentences('We handle KYC, withdrawals, etc. Teams like it.'),
    ['We handle KYC, withdrawals, etc.', 'Teams like it.'],
  );
});

test('splitSentences does not split e.g. or U.S. before a capitalized word', () => {
  assert.deepEqual(
    splitSentences('We serve the U.S. Open and e.g. Texas events.'),
    ['We serve the U.S. Open and e.g. Texas events.'],
  );
});

test('splitSentences handles decimals and newlines', () => {
  assert.deepEqual(splitSentences('We cut 3.5 hours from the queue. Teams like it.'), [
    'We cut 3.5 hours from the queue.',
    'Teams like it.',
  ]);

  assert.deepEqual(splitSentences('First sentence.\nSecond sentence.'), [
    'First sentence.',
    'Second sentence.',
  ]);
});

test('splitSentences keeps closing quotes with the sentence', () => {
  assert.deepEqual(splitSentences('She said "we help." We listened.'), [
    'She said "we help."',
    'We listened.',
  ]);
});

test('firstWord and countWords ignore leading punctuation', () => {
  assert.equal(firstWord('"We help."'), 'we');
  assert.equal(firstWord('15-minute call?'), '15');
  assert.equal(countWords('We help support teams.'), 4);
});

test('getSubjectLine returns the subject or null', () => {
  assert.equal(getSubjectLine('Subject: Faster support\n\nHi Jane,'), 'Faster support');
  assert.equal(getSubjectLine('Hi Jane,'), null);
});

test('sanitizer removes em dashes, fantastic and extra exclamations', () => {
  const dirty =
    'Hi Jane,\n\nThis is fantastic — really! We help Riverline Sportsbook! Would you be open to a quick 15-minute call?\n\nBest,\nRaphie';
  const clean = sanitizeEmail(dirty);

  assert.ok(!clean.includes('\u2014'));
  assert.ok(!/fantastic/i.test(clean));
  assert.ok((clean.match(/!/g) || []).length <= 1);
  assert.deepEqual(validate(clean), []);
});

test('sanitizer keeps numeric ranges and one exclamation mark', () => {
  const clean = sanitizeEmail('We worked 2020—2024. It worked!');
  assert.ok(clean.includes('2020-2024'));
  assert.ok(clean.includes('worked!'));
});

test('sanitizer preserves greeting and sign-off commas and capitalizes Solid', () => {
  const clean = sanitizeEmail(
    'Hi Jane,\n\nWe help X — a lot! Fantastic! Wow! Call?\nBest,\nRaphie',
  );

  assert.match(clean, /^Hi Jane,$/m);
  assert.match(clean, /^Best,$/m);
  assert.match(clean, /Solid\./);
  assert.ok(!clean.includes('\u2014'));
  assert.ok(!clean.includes('fantastic'));
});

test('sanitizer softens guarantee language', () => {
  const clean = sanitizeEmail(
    'Hi Jane,\n\nWe ensure compliance.\n\nBest,\nRaphie',
  );

  assert.ok(!/\b(?:ensure|guarantee)/i.test(clean));
  assert.match(clean, /support compliance/);
});

test('sanitizer replaces compliant claims with traceable', () => {
  const clean = sanitizeEmail(
    'Hi Jane,\n\nSensitive decisions are compliant.\n\nBest,\nRaphie',
  );

  assert.ok(!/\bcompliant\b/i.test(clean));
  assert.match(clean, /traceable/);
});
