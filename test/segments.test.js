import test from 'node:test';
import assert from 'node:assert/strict';

import {
  inferSegment,
  segmentFromDescription,
  segmentFromHelper,
  getSegmentBrief,
} from '../src/segments.js';

test('segmentFromHelper maps helper values and prefers esports', () => {
  assert.equal(segmentFromHelper({ companyType: 'operator', vertical: 'igaming' }), 'operator');
  assert.equal(segmentFromHelper({ companyType: 'b2b_supplier' }), 'b2b');
  assert.equal(segmentFromHelper({ companyType: 'payments' }), 'payments');
  assert.equal(segmentFromHelper({ companyType: 'affiliate' }), 'affiliate');
  assert.equal(segmentFromHelper({ companyType: 'risk_data_compliance' }), 'risk');
  assert.equal(segmentFromHelper({ companyType: 'operator', vertical: 'esports' }), 'esports');
  assert.equal(segmentFromHelper(null), null);
  assert.equal(segmentFromHelper({}), null);
});

test('segmentFromDescription recognizes explicit company types', () => {
  const cases = [
    ['A sportsbook operator with high withdrawal volume.', 'operator'],
    ['An esports tournament platform that runs weekly competitions.', 'esports'],
    ['A payments provider for iGaming operators.', 'payments'],
    ['An affiliate site that compares sportsbook offers.', 'affiliate'],
    ['A B2B supplier/platform for operators.', 'b2b'],
    ['A risk and compliance vendor for gaming companies.', 'risk'],
  ];

  for (const [description, expected] of cases) {
    const result = segmentFromDescription(description);
    assert.equal(result.segment, expected, description);
    assert.equal(result.explicit, true, description);
  }
});

test('segmentFromDescription falls back to keywords when no explicit phrase exists', () => {
  const casino = segmentFromDescription('An online casino with a lean support team.');
  assert.equal(casino.segment, 'operator');
  assert.equal(casino.explicit, false);

  const risk = segmentFromDescription('The team handles KYC checks and fraud reviews.');
  assert.equal(risk.segment, 'risk');
  assert.equal(risk.explicit, false);
});

test('segmentFromDescription returns null for ambiguous keyword ties', () => {
  const result = segmentFromDescription('A casino with esports partnerships.');
  assert.equal(result.segment, null);
  assert.equal(result.explicit, false);
});

test('LOW tier ignores helper data and uses the description', () => {
  const result = inferSegment({
    description: 'A sportsbook operator with a lean support team.',
    helper: { companyType: 'payments', vertical: 'igaming', confidence: 0.95 },
    tier: 'LOW',
  });

  assert.deepEqual(result, { segment: 'operator', source: 'description' });
});

test('an explicit description conflict beats the helper', () => {
  const result = inferSegment({
    description: 'An esports tournament platform.',
    helper: { companyType: 'operator', vertical: 'igaming', confidence: 0.95 },
    tier: 'HIGH',
  });

  assert.deepEqual(result, { segment: 'esports', source: 'description-conflict' });
});

test('the helper wins when the description is vague or tied', () => {
  assert.deepEqual(
    inferSegment({
      description: 'A fast-growing company in the betting space.',
      helper: { companyType: 'payments', vertical: 'igaming', confidence: 0.9 },
      tier: 'HIGH',
    }),
    { segment: 'payments', source: 'helper' },
  );

  assert.deepEqual(
    inferSegment({
      description: 'A casino with esports partnerships.',
      helper: { companyType: 'operator', vertical: 'igaming', confidence: 0.9 },
      tier: 'HIGH',
    }),
    { segment: 'operator', source: 'helper' },
  );
});

test('MEDIUM tier may use the helper segment', () => {
  assert.deepEqual(
    inferSegment({
      description: 'A company with a lean support team.',
      helper: { companyType: 'esports', confidence: 0.55 },
      tier: 'MEDIUM',
    }),
    { segment: 'esports', source: 'helper' },
  );
});

test('unknown falls back to a generic segment', () => {
  assert.deepEqual(
    inferSegment({
      description: 'A small private company with a lean support team.',
      helper: null,
      tier: 'LOW',
    }),
    { segment: 'unknown', source: 'default' },
  );
});

test('segment briefs expose segment-specific pain points', () => {
  const esports = getSegmentBrief('esports');
  assert.match(esports, /match-day support spikes/);
  assert.match(esports, /prize payout status/);
  assert.match(esports, /Do not claim to know their ticket volumes/);

  const unknown = getSegmentBrief('unknown');
  assert.match(unknown, /generic and honest/);
  assert.ok(!unknown.includes('pain points'));
});

test('MEDIUM and LOW briefs list only pain points confirmed by the description', () => {
  const description =
    'An esports tournament platform with match-day spikes, prize payouts and age and region checks.';

  for (const tier of ['MEDIUM', 'LOW']) {
    const brief = getSegmentBrief('esports', { description, tier });
    assert.match(brief, /match-day support spikes/);
    assert.match(brief, /prize payout status/);
    assert.match(brief, /age and region restrictions/);
    assert.ok(!brief.includes('skin, crypto'));
    assert.ok(!brief.includes('community and Discord'));
  }
});

test('MEDIUM helper-derived segments with vague descriptions get no pain-point list', () => {
  const description = 'A small private company with a lean support team.';
  const b2b = getSegmentBrief('b2b', { description, tier: 'MEDIUM' });

  assert.match(b2b, /No specific pain point is confirmed/);
  assert.ok(!b2b.includes('operator-facing tickets'));
  assert.ok(!b2b.includes('integration and incident questions'));

  const esports = getSegmentBrief('esports', { description, tier: 'MEDIUM' });
  assert.match(esports, /No specific pain point is confirmed/);
  assert.ok(!esports.includes('skin, crypto'));
  assert.ok(!esports.includes('age and region restrictions'));

  // "with" must not confirm "withdraw"; short prefixes must not confirm stems.
  const operator = getSegmentBrief('operator', { description, tier: 'MEDIUM' });
  assert.match(operator, /No specific pain point is confirmed/);
  assert.ok(!operator.includes('withdrawals and payout queues'));
});

test('MEDIUM confirmation ignores short prefix false positives', () => {
  assert.match(
    getSegmentBrief('esports', {
      description: 'Our agents handle chat.',
      tier: 'MEDIUM',
    }),
    /No specific pain point is confirmed/,
  );
  assert.match(
    getSegmentBrief('payments', {
      description: 'We set our own SLAs for support.',
      tier: 'MEDIUM',
    }),
    /No specific pain point is confirmed/,
  );
  assert.match(
    getSegmentBrief('b2b', {
      description: 'An incidentally mentioned platform.',
      tier: 'MEDIUM',
    }),
    /No specific pain point is confirmed/,
  );
  assert.match(
    getSegmentBrief('operator', {
      description: 'Finally we hired support.',
      tier: 'MEDIUM',
    }),
    /No specific pain point is confirmed/,
  );

  const withdrawals = getSegmentBrief('operator', {
    description: 'High withdrawal volume and payout queues.',
    tier: 'MEDIUM',
  });
  assert.match(withdrawals, /withdrawals and payout queues/);
});

test('HIGH briefs keep the full pain-point list', () => {
  const brief = getSegmentBrief('esports', {
    description: 'A small company.',
    tier: 'HIGH',
  });
  assert.match(brief, /match-day support spikes/);
  assert.match(brief, /skin, crypto and wallet payouts/);
  assert.match(brief, /age and region restrictions/);
});
