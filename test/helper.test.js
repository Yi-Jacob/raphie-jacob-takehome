import test from 'node:test';
import assert from 'node:assert/strict';

import { fetchCompanyAnalysis, normalizeHelperResponse } from '../src/helper.js';

const PAYLOAD = {
  vertical: 'igaming',
  companyType: 'operator',
  operatingRegions: ['US'],
  supportMotion: 'high_volume',
  isCryptoRelated: false,
  kycAmlIntensity: 'high',
  confidence: 0.85,
};

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

test('normalizeHelperResponse keeps valid fields and trims strings', () => {
  const data = normalizeHelperResponse({
    ...PAYLOAD,
    vertical: '  igaming ',
    operatingRegions: [' US ', '', 42, null],
  });

  assert.deepEqual(data, {
    vertical: 'igaming',
    companyType: 'operator',
    operatingRegions: ['US'],
    supportMotion: 'high_volume',
    isCryptoRelated: false,
    kycAmlIntensity: 'high',
    confidence: 0.85,
  });
});

test('normalizeHelperResponse turns odd fields into null or empty values', () => {
  const data = normalizeHelperResponse({
    confidence: 0.6,
    vertical: 12,
    companyType: {},
    operatingRegions: 'US',
    supportMotion: null,
    isCryptoRelated: 'yes',
    kycAmlIntensity: ['high'],
  });

  assert.deepEqual(data, {
    vertical: null,
    companyType: null,
    operatingRegions: [],
    supportMotion: null,
    isCryptoRelated: null,
    kycAmlIntensity: null,
    confidence: 0.6,
  });
});

test('normalizeHelperResponse rejects missing or invalid confidence', () => {
  assert.equal(normalizeHelperResponse({ ...PAYLOAD, confidence: undefined }), null);
  assert.equal(normalizeHelperResponse({ ...PAYLOAD, confidence: '0.8' }), null);
  assert.equal(normalizeHelperResponse({ ...PAYLOAD, confidence: 1.4 }), null);
  assert.equal(normalizeHelperResponse(null), null);
  assert.equal(normalizeHelperResponse([]), null);
});

test('retries a 503 and succeeds on the next attempt', async () => {
  let calls = 0;
  const sleeps = [];

  const result = await fetchCompanyAnalysis('Big Bet Sports', {
    fetchImpl: async () => {
      calls += 1;
      return calls === 1 ? jsonResponse({}, 503) : jsonResponse(PAYLOAD);
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
  });

  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [300]);
  assert.equal(result.data.companyType, 'operator');
});

test('retries network errors and then succeeds', async () => {
  let calls = 0;

  const result = await fetchCompanyAnalysis('Big Bet Sports', {
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) throw new Error('ECONNRESET');
      return jsonResponse(PAYLOAD);
    },
    sleep: async () => {},
    random: () => 0,
  });

  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
});

test('times out via AbortController and retries', async () => {
  let calls = 0;

  const result = await fetchCompanyAnalysis('Slow Co', {
    fetchImpl: (url, { signal }) => {
      calls += 1;
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    },
    timeoutMs: 5,
    maxAttempts: 2,
    sleep: async () => {},
    random: () => 0,
  });

  assert.equal(result.ok, false);
  assert.equal(result.data, null);
  assert.equal(result.attempts, 2);
  assert.equal(calls, 2);
  assert.match(result.reason, /timed out/);
});

test('returns no helper data for a bad shape without retrying', async () => {
  let calls = 0;

  const result = await fetchCompanyAnalysis('Odd Co', {
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ confidence: 'high', companyType: 'operator' });
    },
    sleep: async () => {},
  });

  assert.equal(result.ok, false);
  assert.equal(result.data, null);
  assert.equal(result.attempts, 1);
  assert.equal(calls, 1);
  assert.match(result.reason, /invalid response shape/);
});

test('does not retry other 4xx responses', async () => {
  let calls = 0;

  const result = await fetchCompanyAnalysis('Missing Co', {
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ error: 'not found' }, 404);
    },
    sleep: async () => {},
  });

  assert.equal(result.ok, false);
  assert.equal(result.attempts, 1);
  assert.equal(calls, 1);
  assert.equal(result.status, 404);
  assert.match(result.reason, /HTTP 404/);
});

test('gives up after three attempts on repeated 503s', async () => {
  let calls = 0;
  const sleeps = [];

  const result = await fetchCompanyAnalysis('Down Co', {
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({}, 503);
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
  });

  assert.equal(result.ok, false);
  assert.equal(result.attempts, 3);
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [300, 600]);
  assert.match(result.reason, /503/);
});
