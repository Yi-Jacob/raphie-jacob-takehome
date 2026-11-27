/**
 * Client for the company-analysis helper endpoint.
 *
 * Returns a result object instead of throwing so the CLI can always continue
 * with description-only generation.
 */

import {
  HELPER_URL,
  HELPER_TIMEOUT_MS,
  HELPER_MAX_ATTEMPTS,
  HELPER_BACKOFF_BASE_MS,
  HELPER_BACKOFF_JITTER_MS,
} from './config.js';

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Validate and normalize the helper payload. Unknown or malformed fields become
 * null or an empty list. A missing or invalid confidence makes the whole payload
 * unusable, because no tier can be trusted without it.
 *
 * @param {unknown} payload
 * @returns {{
 *   vertical: string|null,
 *   companyType: string|null,
 *   operatingRegions: string[],
 *   supportMotion: string|null,
 *   isCryptoRelated: boolean|null,
 *   kycAmlIntensity: string|null,
 *   confidence: number,
 * }|null}
 */
export function normalizeHelperResponse(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const { confidence } = payload;
  if (
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return null;
  }

  const readString = (value) =>
    typeof value === 'string' && value.trim() ? value.trim() : null;

  const operatingRegions = Array.isArray(payload.operatingRegions)
    ? payload.operatingRegions
        .filter((region) => typeof region === 'string' && region.trim())
        .map((region) => region.trim())
        .slice(0, 12)
    : [];

  return {
    vertical: readString(payload.vertical),
    companyType: readString(payload.companyType),
    operatingRegions,
    supportMotion: readString(payload.supportMotion),
    isCryptoRelated:
      typeof payload.isCryptoRelated === 'boolean' ? payload.isCryptoRelated : null,
    kycAmlIntensity: readString(payload.kycAmlIntensity),
    confidence,
  };
}

/**
 * @param {number} attempt 1-based attempt that just failed
 * @param {number} baseMs
 * @param {number} jitterMs
 * @param {() => number} random
 * @returns {number}
 */
function backoffDelay(attempt, baseMs, jitterMs, random) {
  const exponential = baseMs * 2 ** (attempt - 1);
  return exponential + Math.floor(random() * jitterMs);
}

/**
 * Fetch company analysis. Retries 503, network errors and timeouts. Other HTTP
 * statuses fail immediately.
 *
 * @param {string} companyName
 * @param {{
 *   fetchImpl?: typeof fetch,
 *   url?: string,
 *   timeoutMs?: number,
 *   maxAttempts?: number,
 *   backoffBaseMs?: number,
 *   jitterMs?: number,
 *   random?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 * }} [options]
 * @returns {Promise<{
 *   ok: boolean,
 *   data: ReturnType<typeof normalizeHelperResponse>,
 *   reason?: string,
 *   status?: number,
 *   attempts: number,
 * }>}
 */
export async function fetchCompanyAnalysis(companyName, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    url = HELPER_URL,
    timeoutMs = HELPER_TIMEOUT_MS,
    maxAttempts = HELPER_MAX_ATTEMPTS,
    backoffBaseMs = HELPER_BACKOFF_BASE_MS,
    jitterMs = HELPER_BACKOFF_JITTER_MS,
    random = Math.random,
    sleep = defaultSleep,
  } = options;

  if (typeof fetchImpl !== 'function') {
    return { ok: false, data: null, reason: 'fetch is not available', attempts: 0 };
  }

  let lastReason = 'helper request failed';
  let lastStatus;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ name: companyName }),
        signal: controller.signal,
      });

      lastStatus = response.status;

      if (response.status === 503) {
        lastReason = 'helper returned HTTP 503';
      } else if (!response.ok) {
        return {
          ok: false,
          data: null,
          reason: `helper returned HTTP ${response.status}`,
          status: response.status,
          attempts: attempt,
        };
      } else {
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        const data = normalizeHelperResponse(payload);
        if (!data) {
          return {
            ok: false,
            data: null,
            reason: 'helper returned an invalid response shape',
            status: response.status,
            attempts: attempt,
          };
        }

        return { ok: true, data, status: response.status, attempts: attempt };
      }
    } catch (error) {
      if (error?.name === 'AbortError') {
        lastReason = `helper timed out after ${timeoutMs}ms`;
      } else {
        lastReason = `helper request failed: ${error?.message ?? 'unknown network error'}`;
      }
    } finally {
      clearTimeout(timer);
    }

    if (attempt < maxAttempts) {
      await sleep(backoffDelay(attempt, backoffBaseMs, jitterMs, random));
    }
  }

  return {
    ok: false,
    data: null,
    reason: lastReason,
    status: lastStatus,
    attempts: maxAttempts,
  };
}
