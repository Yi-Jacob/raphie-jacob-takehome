import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import { parseArgs, askTone } from '../src/cli.js';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));

/**
 * @param {string[]} args
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: tmpdir(),
    env: { ...process.env, OPENAI_API_KEY: '' },
    encoding: 'utf8',
  });
}

test('parseArgs handles supported flags', () => {
  assert.deepEqual(parseArgs([]), {
    verbose: false,
    subject: false,
    help: false,
  });
  assert.deepEqual(parseArgs(['--verbose', '--subject']), {
    verbose: true,
    subject: true,
    help: false,
  });
  assert.equal(parseArgs(['--help']).help, true);
  assert.equal(parseArgs(['-h']).help, true);
});

test('parseArgs rejects unknown options', () => {
  assert.throws(() => parseArgs(['--bogus']), /Unknown option: --bogus/);
});

test('askTone accepts shortcuts and re-prompts on invalid input', async () => {
  const warmAnswers = ['bogus', 'w'];
  const warmReader = { ask: async () => warmAnswers.shift() };
  assert.equal(await askTone(warmReader), 'warm');

  const directAnswers = ['d'];
  const directReader = { ask: async () => directAnswers.shift() };
  assert.equal(await askTone(directReader), 'direct');

  const defaultAnswers = [''];
  const defaultReader = { ask: async () => defaultAnswers.shift() };
  assert.equal(await askTone(defaultReader), 'direct');
});

test('missing key fails fast with a clear message', () => {
  const result = runCli([]);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /OPENAI_API_KEY is not set/);
});

test('unknown options fail before prompting', () => {
  const result = runCli(['--bogus']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown option: --bogus/);
});

test('--help exits zero and prints usage', () => {
  const result = runCli(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stderr, /Usage: npm start/);
});
