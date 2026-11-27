import test from 'node:test';
import assert from 'node:assert/strict';

import {
  confidenceTier,
  buildTailoringBrief,
  buildSystemPrompt,
  buildUserPrompt,
  buildMessages,
} from '../src/prompt.js';

const HIGH_HELPER = {
  vertical: 'igaming',
  companyType: 'operator',
  operatingRegions: ['Nigeria', 'Kenya'],
  supportMotion: 'high_volume',
  isCryptoRelated: true,
  kycAmlIntensity: 'high',
  confidence: 0.91,
};

test('confidenceTier uses the documented boundaries', () => {
  assert.equal(confidenceTier({ confidence: 0.7 }), 'HIGH');
  assert.equal(confidenceTier({ confidence: 0.85 }), 'HIGH');
  assert.equal(confidenceTier({ confidence: 1 }), 'HIGH');
  assert.equal(confidenceTier({ confidence: 0.6999 }), 'MEDIUM');
  assert.equal(confidenceTier({ confidence: 0.4 }), 'MEDIUM');
  assert.equal(confidenceTier({ confidence: 0.3999 }), 'LOW');
  assert.equal(confidenceTier({ confidence: 0 }), 'LOW');
});

test('confidenceTier treats missing or odd confidence as LOW', () => {
  assert.equal(confidenceTier(null), 'LOW');
  assert.equal(confidenceTier({}), 'LOW');
  assert.equal(confidenceTier({ confidence: '0.9' }), 'LOW');
  assert.equal(confidenceTier({ confidence: Number.NaN }), 'LOW');
  assert.equal(confidenceTier({ confidence: 1.2 }), 'LOW');
  assert.equal(confidenceTier({ confidence: -0.1 }), 'LOW');
});

test('HIGH brief uses every helper field and the overlays', () => {
  const brief = buildTailoringBrief({
    description: 'A sportsbook operator in Lagos.',
    helper: HIGH_HELPER,
    tier: 'HIGH',
  });

  assert.match(brief, /Confidence: HIGH/);
  assert.match(brief, /Company type: operator/);
  assert.match(brief, /Vertical: igaming/);
  assert.match(brief, /Operating regions: Nigeria, Kenya/);
  assert.match(brief, /Support motion: high_volume/);
  assert.match(brief, /KYC\/AML intensity: high/);
  assert.match(brief, /Crypto related: yes/);
  assert.match(brief, /fast containment/);
  assert.match(brief, /human approval and an audit trail/);
  assert.match(brief, /wallet and on-ramp status questions/);
  assert.match(brief, /regulatory complexity across Nigeria, Kenya/);
  assert.match(brief, /Conflict rule/);
});

test('MEDIUM brief uses only coarse fields and hedged language', () => {
  const brief = buildTailoringBrief({
    description: 'A small odds comparison site with a lean support team.',
    helper: {
      ...HIGH_HELPER,
      companyType: 'affiliate',
      confidence: 0.5,
      operatingRegions: ['Nigeria'],
    },
    tier: 'MEDIUM',
  });

  assert.match(brief, /Confidence: MEDIUM/);
  assert.match(brief, /soft inference/i);
  assert.match(brief, /Company type \(soft\): affiliate/);
  assert.match(brief, /Vertical \(soft\): igaming/);
  assert.ok(!brief.includes('Nigeria'));
  assert.ok(!brief.includes('wallet and on-ramp'));
  assert.ok(!brief.includes('human approval'));
  assert.match(brief, /description wins/);
});

test('MEDIUM brief allows crypto, KYC and regions only when the description confirms them', () => {
  const base = {
    companyType: 'payments',
    confidence: 0.5,
    operatingRegions: ['Malta'],
    supportMotion: 'mixed',
    isCryptoRelated: true,
    kycAmlIntensity: 'high',
  };

  const plain = buildTailoringBrief({
    description: 'A payments provider with a lean team.',
    helper: base,
    tier: 'MEDIUM',
  });
  assert.ok(!plain.includes('wallet and on-ramp'));
  assert.ok(!plain.includes('human approval'));
  assert.ok(!plain.includes('Malta'));

  const confirmed = buildTailoringBrief({
    description: 'A crypto payments provider in Malta with KYC checks.',
    helper: base,
    tier: 'MEDIUM',
  });
  assert.match(confirmed, /wallet and on-ramp status questions are fair/);
  assert.match(confirmed, /human approval and an audit trail are fair/);
  assert.match(confirmed, /description mentions markets/);
  assert.ok(!confirmed.includes('Malta'));
});

test('LOW brief and prompt contain no helper facts', () => {
  const lowHelper = {
    ...HIGH_HELPER,
    companyType: 'affiliate',
    operatingRegions: ['Nigeria'],
    confidence: 0.2,
  };
  const description = 'A small odds provider with a lean support team.';

  const brief = buildTailoringBrief({
    description,
    helper: lowHelper,
    tier: 'LOW',
  });
  assert.match(brief, /Confidence: LOW/);
  assert.ok(!brief.includes('Nigeria'));
  assert.ok(!brief.includes('affiliate'));
  assert.ok(!brief.includes('high_volume'));

  const prompt = buildUserPrompt({
    recipientName: 'Alex Gould',
    companyName: 'Big Bet Sports',
    description,
    tone: 'direct',
    helper: lowHelper,
  });
  assert.equal(confidenceTier(lowHelper), 'LOW');
  assert.ok(!prompt.includes('Nigeria'));
  assert.ok(!prompt.includes('affiliate'));
  assert.ok(!prompt.includes('high_volume'));
  assert.match(prompt, /Rely only on the prospect description/);
});

test('buildSystemPrompt contains the company persona, product facts, rules and examples', () => {
  const direct = buildSystemPrompt('direct');
  assert.match(direct, /Raphie is a company, not a person/);
  assert.match(direct, /Use "we" when describing what Raphie does/);
  assert.match(direct, /customer service automation for sports betting/);
  assert.match(direct, /Allowed capability claims/);
  assert.match(direct, /Never claim or imply/);
  assert.match(direct, /Never encourage gambling/);
  assert.match(direct, /Never use an em dash/);
  assert.match(direct, /Best,/);
  assert.match(direct, /Riverline/);
  assert.match(direct, /ApexPay Gaming/);
  assert.match(direct, /Do not include a subject line/);

  const warm = buildSystemPrompt('warm', { includeSubject: true });
  assert.match(warm, /Warm regards,/);
  assert.match(warm, /friendly opener/);
  assert.match(warm, /Subject:/);
});

test('buildUserPrompt carries the input, segment brief and helper brief', () => {
  const prompt = buildUserPrompt({
    recipientName: 'Jane Doe',
    companyName: 'Riverline Sportsbook',
    description: 'A sportsbook operator with high withdrawal volume.',
    tone: 'warm',
    helper: HIGH_HELPER,
    includeSubject: true,
  });

  assert.match(prompt, /Recipient full name: Jane Doe/);
  assert.match(prompt, /Recipient first name for the greeting: Jane/);
  assert.match(prompt, /Company: Riverline Sportsbook/);
  assert.match(prompt, /Tone: warm/);
  assert.match(prompt, /Include a subject line/);
  assert.match(prompt, /Segment: sportsbook or casino operator/);
  assert.match(prompt, /withdrawals and payout queues/);
  assert.match(prompt, /Operating regions: Nigeria, Kenya/);
  assert.match(prompt, /Only use product claims from the allowed list/);
});

test('esports input yields esports pain points', () => {
  const { messages, segment, segmentSource } = buildMessages({
    recipientName: 'Mia Chen',
    companyName: 'Nexus Arena',
    description:
      'An esports tournament platform that runs weekly competitions, handles prize payouts and age and region checks, and sees support spikes on match days.',
    tone: 'direct',
    helper: null,
    tier: 'LOW',
  });

  assert.equal(segment, 'esports');
  assert.equal(segmentSource, 'description');
  assert.match(messages[1].content, /match-day support spikes/);
  assert.match(messages[1].content, /prize payout status/);
});

test('an explicit description segment beats a conflicting helper segment', () => {
  const { messages, segment, segmentSource } = buildMessages({
    recipientName: 'Mia Chen',
    companyName: 'Nexus Arena',
    description: 'An esports tournament platform for live competitions.',
    tone: 'direct',
    helper: {
      companyType: 'operator',
      vertical: 'igaming',
      confidence: 0.95,
    },
    tier: 'HIGH',
  });

  assert.equal(segment, 'esports');
  assert.equal(segmentSource, 'description-conflict');
  assert.match(messages[1].content, /match-day support spikes/);
});

test('buildMessages returns system and user messages with tier and segment', () => {
  const { messages, tier, segment, segmentSource } = buildMessages({
    recipientName: 'Jane Doe',
    companyName: 'Riverline Sportsbook',
    description: 'A sportsbook operator.',
    tone: 'direct',
    helper: HIGH_HELPER,
  });

  assert.equal(tier, 'HIGH');
  assert.equal(segment, 'operator');
  assert.equal(segmentSource, 'helper');
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[1].role, 'user');
});

test('MEDIUM helper-derived segment does not inject unconfirmed pain points', () => {
  const prompt = buildUserPrompt({
    recipientName: 'Alex Gould',
    companyName: 'Juniper Row Studio',
    description:
      'A small private company with a lean support team and no public details about its market.',
    tone: 'direct',
    helper: { companyType: 'b2b', vertical: 'igaming', confidence: 0.5 },
    tier: 'MEDIUM',
  });

  assert.match(prompt, /No specific pain point is confirmed/);
  assert.ok(!prompt.includes('operator-facing tickets'));
  assert.ok(!prompt.includes('integration and incident questions'));
});

test('MEDIUM confirmation ignores generic markets and promo compliance', () => {
  const brief = buildTailoringBrief({
    description: 'An affiliate site with promo compliance and betting markets coverage.',
    helper: {
      ...HIGH_HELPER,
      companyType: 'affiliate',
      confidence: 0.5,
      operatingRegions: ['Malta'],
    },
    tier: 'MEDIUM',
  });

  assert.ok(!brief.includes('human approval and an audit trail are fair'));
  assert.ok(!brief.includes('description mentions markets'));
  assert.ok(!brief.includes('Malta'));
});

test('MEDIUM confirmation accepts explicit KYC and operating-market language', () => {
  const brief = buildTailoringBrief({
    description: 'A payments provider operating in Malta with KYC checks.',
    helper: {
      ...HIGH_HELPER,
      companyType: 'payments',
      confidence: 0.5,
      operatingRegions: ['Malta'],
    },
    tier: 'MEDIUM',
  });

  assert.match(brief, /human approval and an audit trail are fair/);
  assert.match(brief, /description mentions markets/);
  assert.ok(!brief.includes('Malta'));
});
