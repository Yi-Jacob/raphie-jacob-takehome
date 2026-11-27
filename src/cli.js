#!/usr/bin/env node

/**
 * Interactive CLI. Readline prompts and orchestration only.
 */

import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import dotenv from 'dotenv';

import { DEFAULT_TONE } from './config.js';
import { fetchCompanyAnalysis } from './helper.js';
import { confidenceTier } from './prompt.js';
import { inferSegment } from './segments.js';
import { createOpenAIClient, generateEmail } from './generate.js';

dotenv.config({ quiet: true });

const HELP = `Usage: npm start -- [options]

Generates one cold outreach email from Raphie.

Options:
  --verbose   Send helper status and generation diagnostics to stderr
  --subject   Ask the model for a Subject: line
  -h, --help  Show this help

Environment:
  OPENAI_API_KEY  Required. Put it in .env (see .env.example).
  OPENAI_MODEL    Optional. Defaults to gpt-4o-mini.

The final email is written to stdout. Everything else goes to stderr.
`;

/**
 * @param {string[]} argv
 * @returns {{verbose: boolean, subject: boolean, help: boolean}}
 */
export function parseArgs(argv) {
  const options = { verbose: false, subject: false, help: false };

  for (const arg of argv) {
    if (arg === '--verbose') options.verbose = true;
    else if (arg === '--subject') options.subject = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }

  return options;
}

/**
 * Pull lines from readline with an async iterator. This keeps piped input
 * reliable, unlike sequential rl.question() calls, which can drop buffered
 * lines when stdin is not a TTY.
 *
 * @param {import('node:readline/promises').Interface} rl
 * @returns {{ask: (promptText: string) => Promise<string>}}
 */
function createLineReader(rl) {
  const iterator = rl[Symbol.asyncIterator]();

  return {
    async ask(promptText) {
      process.stderr.write(promptText);
      const { value, done } = await iterator.next();
      if (done) {
        throw new Error('Input closed before all prompts were answered.');
      }
      return value;
    },
  };
}

/**
 * @param {{ask: (promptText: string) => Promise<string>}} reader
 * @param {string} label
 * @param {string} [hint]
 * @returns {Promise<string>}
 */
async function askRequired(reader, label, hint = '') {
  for (;;) {
    const answer = (await reader.ask(`${label}${hint}: `)).trim();
    if (answer) return answer;
    process.stderr.write(`${label} is required.\n`);
  }
}

/**
 * @param {{ask: (promptText: string) => Promise<string>}} reader
 * @returns {Promise<'direct'|'warm'>}
 */
export async function askTone(reader) {
  for (;;) {
    const answer = (await reader.ask('Tone [direct/warm] (d/w) [direct]: '))
      .trim()
      .toLowerCase();

    if (!answer) return DEFAULT_TONE;
    if (answer === 'd' || answer === 'direct') return 'direct';
    if (answer === 'w' || answer === 'warm') return 'warm';

    process.stderr.write(
      `Invalid tone "${answer}". Enter "direct" (d) or "warm" (w).\n`,
    );
  }
}

/**
 * @param {{
 *   verbose: boolean,
 *   subject: boolean,
 *   apiKey: string,
 * }} options
 * @returns {Promise<void>}
 */
async function run({ verbose, subject, apiKey }) {
  const rl = createInterface({
    input: process.stdin,
    output: process.stderr,
    terminal: process.stdin.isTTY,
  });

  rl.on('SIGINT', () => {
    process.stderr.write('\n');
    process.exit(130);
  });

  try {
    const reader = createLineReader(rl);
    const recipientName = await askRequired(reader, 'Recipient name');
    const companyName = await askRequired(reader, 'Company name');
    const description = await askRequired(reader, 'Short company description');
    const tone = await askTone(reader);

    if (verbose) {
      process.stderr.write('\nResearching the company...\n');
    }
    const helperResult = await fetchCompanyAnalysis(companyName);

    if (verbose) {
      if (helperResult.ok) {
        process.stderr.write(
          `[verbose] helper ok: ${helperResult.attempts} attempt(s), confidence ${helperResult.data.confidence}\n`,
        );
      } else {
        process.stderr.write(
          `[verbose] helper failed after ${helperResult.attempts} attempt(s): ${helperResult.reason}\n`,
        );
      }
    }

    if (!helperResult.ok) {
      process.stderr.write(
        `${verbose ? '' : '\n'}Company analysis unavailable. Continuing with the description only.\n`,
      );
    }

    const helper = helperResult.ok ? helperResult.data : null;
    const tier = confidenceTier(helper);
    const { segment, source: segmentSource } = inferSegment({
      description,
      helper,
      tier,
    });

    if (verbose) {
      process.stderr.write(`[verbose] confidence tier: ${tier}\n`);
      process.stderr.write(
        `[verbose] segment: ${segment} (${segmentSource})\n`,
      );
      process.stderr.write('[verbose] generating email...\n');
    }

    const client = createOpenAIClient(apiKey);
    const log = verbose
      ? (message) => process.stderr.write(`[verbose] ${message}\n`)
      : () => {};

    const result = await generateEmail({
      input: {
        recipientName,
        companyName,
        description,
        tone,
        helper,
        tier,
        segment,
        segmentSource,
        includeSubject: subject,
      },
      client,
      apiKey,
      log,
    });

    if (verbose) {
      process.stderr.write(
        `[verbose] done: ${result.attempts} attempt(s), sanitized=${result.sanitized}, final tier=${result.tier}, segment=${result.segment}\n`,
      );
    }

    if (verbose) {
      process.stderr.write('\n');
    }
    process.stdout.write(`${result.email}\n`);
  } finally {
    rl.close();
  }
}

/**
 * @returns {Promise<void>}
 */
export async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    process.stderr.write(HELP);
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'OPENAI_API_KEY is not set. Add it to .env (see .env.example) and try again.',
    );
  }

  await run({ ...options, apiKey });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    process.stderr.write(`Error: ${error?.message ?? 'unknown error'}\n`);
    if (Array.isArray(error?.violations) && error.violations.length) {
      process.stderr.write('Validation violations:\n');
      for (const violation of error.violations) {
        process.stderr.write(`- ${violation}\n`);
      }
    }
    process.exitCode = 1;
  });
}
