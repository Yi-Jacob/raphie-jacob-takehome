/**
 * OpenAI call, validation retry loop and deterministic repair.
 */

import OpenAI from 'openai';

import {
  MODEL,
  TEMPERATURE,
  MAX_TOKENS,
  LLM_MAX_RETRIES,
  LLM_BACKOFF_BASE_MS,
  GENERATION_MAX_ATTEMPTS,
  SENTENCE_MAX_WORDS,
} from './config.js';
import { buildMessages } from './prompt.js';
import { sanitizeEmail, validateEmail } from './validate.js';

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {string} apiKey
 * @returns {OpenAI}
 */
export function createOpenAIClient(apiKey) {
  return new OpenAI({ apiKey });
}

/**
 * @param {string} value
 * @param {string} apiKey
 * @returns {string}
 */
function redact(value, apiKey) {
  let text = String(value ?? '');
  if (apiKey) {
    text = text.split(apiKey).join('[REDACTED]');
  }
  return text.replace(/sk-[A-Za-z0-9_-]{8,}/g, '[REDACTED]');
}

/**
 * @param {unknown} error
 * @returns {number|undefined}
 */
function errorStatus(error) {
  const value =
    /** @type {{status?: number, statusCode?: number, response?: {status?: number}}} */ (
      error
    );
  return value?.status ?? value?.statusCode ?? value?.response?.status;
}

/**
 * Strip fences and common model preambles.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripCodeFences(text) {
  let output = String(text ?? '').trim();

  const fenced = output.match(/^```[A-Za-z]*\s*\n([\s\S]*?)\n```$/);
  if (fenced) output = fenced[1].trim();

  output = output.replace(
    /^(?:here(?:'s| is) (?:the|your) (?:email|draft|message)[^\n]*\n+)/i,
    '',
  );

  if (
    output.length > 1 &&
    ((output.startsWith('"') && output.endsWith('"')) ||
      (output.startsWith("'") && output.endsWith("'")))
  ) {
    output = output.slice(1, -1).trim();
  }

  return output
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * @param {string[]} violations
 * @returns {string}
 */
export function buildRetryInstruction(violations) {
  return [
    'Your draft broke the rules below. Fix every item and return the full email only.',
    '',
    ...violations.map((violation) => `- ${violation}`),
    '',
    'Do not explain. Do not use markdown. Do not use an em dash.',
  ].join('\n');
}

/**
 * Validate a draft against the hard output rules.
 *
 * @param {string} email
 * @param {{recipientName: string, companyName: string, includeSubject?: boolean}} input
 * @returns {string[]}
 */
function validateDraft(email, input) {
  return validateEmail(email, {
    recipientName: input.recipientName,
    companyName: input.companyName,
    expectSubject: Boolean(input.includeSubject),
    maxSentenceWords: SENTENCE_MAX_WORDS,
  });
}

/**
 * @param {{
 *   client: {chat: {completions: {create: Function}}},
 *   messages: Array<{role: string, content: string}>,
 *   model: string,
 *   temperature: number,
 *   maxTokens: number,
 *   apiKey?: string,
 *   sleep: (ms: number) => Promise<void>,
 *   random: () => number,
 *   log: (message: string) => void,
 * }} options
 * @returns {Promise<string>}
 */
async function completeWithRetry(options) {
  const {
    client,
    messages,
    model,
    temperature,
    maxTokens,
    apiKey,
    sleep,
    random,
    log,
  } = options;

  for (let attempt = 0; attempt <= LLM_MAX_RETRIES; attempt += 1) {
    try {
      const response = await client.chat.completions.create({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      });

      const content = response?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('OpenAI returned an empty completion.');
      }
      return content;
    } catch (error) {
      const status = errorStatus(error);

      if (status === 401) {
        throw new Error(
          'OpenAI rejected the API key (HTTP 401). Check OPENAI_API_KEY and try again.',
        );
      }

      const retryable = status === 429 || (status >= 500 && status <= 599);
      if (!retryable || attempt === LLM_MAX_RETRIES) {
        const detail = error?.message ?? 'unknown error';
        throw new Error(
          `OpenAI request failed${status ? ` (HTTP ${status})` : ''}: ${redact(detail, apiKey)}`,
        );
      }

      const delay =
        LLM_BACKOFF_BASE_MS * 2 ** attempt + Math.floor(random() * 250);
      log(
        `OpenAI HTTP ${status}, retrying in ${delay}ms (${attempt + 1}/${LLM_MAX_RETRIES})`,
      );
      await sleep(delay);
    }
  }

  throw new Error('OpenAI request failed: retries exhausted.');
}

/**
 * Generate, validate, retry, then sanitize.
 *
 * @param {{
 *   input: {
 *     recipientName: string,
 *     companyName: string,
 *     description: string,
 *     tone: string,
 *     helper?: object|null,
 *     tier?: 'HIGH'|'MEDIUM'|'LOW',
 *     segment?: string,
 *     segmentSource?: string,
 *     includeSubject?: boolean,
 *   },
 *   client: {chat: {completions: {create: Function}}},
 *   model?: string,
 *   temperature?: number,
 *   maxTokens?: number,
 *   maxAttempts?: number,
 *   apiKey?: string,
 *   sleep?: (ms: number) => Promise<void>,
 *   random?: () => number,
 *   log?: (message: string) => void,
 * }} options
 * @returns {Promise<{
 *   email: string,
 *   attempts: number,
 *   sanitized: boolean,
 *   tier: 'HIGH'|'MEDIUM'|'LOW',
 *   segment: string,
 *   violations: string[],
 * }>}
 */
export async function generateEmail(options) {
  const {
    input,
    client,
    model = MODEL,
    temperature = TEMPERATURE,
    maxTokens = MAX_TOKENS,
    maxAttempts = GENERATION_MAX_ATTEMPTS,
    apiKey,
    sleep = defaultSleep,
    random = Math.random,
    log = () => {},
  } = options;

  const { messages: baseMessages, tier, segment } = buildMessages(input);
  let messages = baseMessages;
  let lastDraft = '';
  let lastViolations = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const draft = stripCodeFences(
      await completeWithRetry({
        client,
        messages,
        model,
        temperature,
        maxTokens,
        apiKey,
        sleep,
        random,
        log,
      }),
    );

    lastDraft = draft;
    const violations = validateDraft(draft, input);
    log(
      `generation attempt ${attempt}/${maxAttempts}: ${violations.length} violation(s)`,
    );

    if (violations.length === 0) {
      return {
        email: draft,
        attempts: attempt,
        sanitized: false,
        tier,
        segment,
        violations: [],
      };
    }

    lastViolations = violations;
    messages = [
      ...messages,
      { role: 'assistant', content: draft },
      { role: 'user', content: buildRetryInstruction(violations) },
    ];
  }

  const sanitized = sanitizeEmail(lastDraft);
  const remaining = validateDraft(sanitized, input);
  log(
    `sanitizer applied: ${lastViolations.length} issue(s) before, ${remaining.length} after`,
  );

  if (remaining.length === 0) {
    return {
      email: sanitized,
      attempts: maxAttempts,
      sanitized: true,
      tier,
      segment,
      violations: [],
    };
  }

  const error = new Error(
    'Generated email failed validation after retries and sanitization.',
  );
  error.name = 'EmailValidationError';
  error.violations = remaining;
  throw error;
}
