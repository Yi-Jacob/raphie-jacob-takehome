/**
 * Shared constants for the outreach CLI.
 *
 * Confidence tiers are deliberately conservative. The helper endpoint is an
 * external black box, and a wrong fact in a cold email costs credibility, so
 * the bar for asserting anything about a prospect is high.
 *
 * HIGH (confidence >= 0.7)
 *   Enough signal to use every helper field as a fact: company type, regions,
 *   support motion, KYC/AML intensity and crypto status. The user description
 *   still wins if the two conflict.
 *
 * MEDIUM (0.4 <= confidence < 0.7)
 *   The helper may be guessing. Only coarse fields (companyType, vertical) are
 *   used, and they must be phrased as soft inferences ("looks like", "from the
 *   outside"). Regions, KYC/AML intensity and crypto are ignored unless the
 *   user's own description confirms them.
 *
 * LOW (confidence < 0.4, missing, invalid, or helper failed)
 *   The data is not trustworthy enough to mention. The prompt gets no helper
 *   facts at all and relies only on the user description. Company type,
 *   regions and crypto must never be asserted.
 *
 * Conflict rule: the user description always beats the helper, at every tier.
 */

export const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
export const TEMPERATURE = 0.7;
export const MAX_TOKENS = 600;

export const CONFIDENCE_HIGH_MIN = 0.7;
export const CONFIDENCE_MEDIUM_MIN = 0.4;

export const HELPER_URL =
  'https://code-challenge-basic-463015353641.us-central1.run.app/company-analysis';
export const HELPER_TIMEOUT_MS = 8_000;
export const HELPER_MAX_ATTEMPTS = 3;
export const HELPER_BACKOFF_BASE_MS = 300;
export const HELPER_BACKOFF_JITTER_MS = 300;

export const GENERATION_MAX_ATTEMPTS = 3;
export const LLM_MAX_RETRIES = 2;
export const LLM_BACKOFF_BASE_MS = 500;

export const SENTENCE_MAX_WORDS = 30;
export const BODY_MIN_WORDS = 90;
export const BODY_MAX_WORDS = 150;

export const DEFAULT_TONE = 'direct';
