/**
 * Pure prompt builders. No network, no environment reads.
 */

import {
  CONFIDENCE_HIGH_MIN,
  CONFIDENCE_MEDIUM_MIN,
  SENTENCE_MAX_WORDS,
  BODY_MIN_WORDS,
  BODY_MAX_WORDS,
} from './config.js';
import { formatProductFacts } from './raphie.js';
import { getSegmentBrief, inferSegment } from './segments.js';

const CONFIRMATION_PATTERNS = {
  crypto:
    /\b(crypto|bitcoin|btc|eth|ethereum|stablecoin|usdt|on-?ramp|wallet|web3)\b/i,
  kyc: /\b(?:kyc|aml|know your customer|identity verification|id verification|source of funds|source of wealth|due diligence|sanctions screening|pep screening)\b/i,
  regions:
    /\b(?:operate|operates|operating|licensed|regulated|launch|launches|presence)\b[^.]{0,50}\b(?:market|markets|region|regions|jurisdiction|jurisdictions|europe|eu|uk|latam|africa|asia|australia|canada|brazil|malta|curacao|gibraltar)\b|\b(?:in|across)\s+(?:the\s+)?(?:us|u\.s\.|uk|eu|europe|latam|africa|asia|australia|canada|brazil|malta|curacao|gibraltar)\b/i,
};

/**
 * Map the helper's confidence to a trust tier.
 *
 * Missing, non-numeric or out-of-range confidence is treated as LOW. That is
 * safer than clamping: a value outside 0..1 means the endpoint is not behaving
 * as documented, so none of its fields should be trusted.
 *
 * @param {{confidence?: unknown}|null|undefined} helper
 * @returns {'HIGH'|'MEDIUM'|'LOW'}
 */
export function confidenceTier(helper) {
  const confidence = helper?.confidence;
  if (
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return 'LOW';
  }
  if (confidence >= CONFIDENCE_HIGH_MIN) return 'HIGH';
  if (confidence >= CONFIDENCE_MEDIUM_MIN) return 'MEDIUM';
  return 'LOW';
}

/**
 * @param {string} description
 * @param {keyof typeof CONFIRMATION_PATTERNS} field
 * @returns {boolean}
 */
function descriptionConfirms(description, field) {
  return CONFIRMATION_PATTERNS[field].test(description);
}

/**
 * @param {string} supportMotion
 * @returns {'high'|'low'|null}
 */
function supportMotionKind(supportMotion) {
  const value = String(supportMotion ?? '').toLowerCase();
  if (!value) return null;
  if (/high|volume|scale/.test(value)) return 'high';
  if (/low|mixed|small|light/.test(value)) return 'low';
  return null;
}

/**
 * @param {unknown} regions
 * @returns {string[]}
 */
function normalizeRegions(regions) {
  if (!Array.isArray(regions)) return [];
  return regions
    .filter((region) => typeof region === 'string')
    .map((region) => region.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function displayString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : 'unknown';
}

/**
 * Build the helper-fact brief injected into the user message.
 *
 * @param {{
 *   description: string,
 *   helper?: object|null,
 *   tier?: 'HIGH'|'MEDIUM'|'LOW',
 * }} options
 * @returns {string}
 */
export function buildTailoringBrief({ description = '', helper = null, tier } = {}) {
  const resolvedTier = tier ?? confidenceTier(helper);

  if (resolvedTier === 'LOW' || !helper) {
    return [
      'Confidence: LOW.',
      'Helper data is unavailable or unreliable. Do not use any helper facts.',
      'Do not mention or imply company type, vertical, regions, support volume,',
      'KYC/AML intensity or crypto from the helper. Rely only on the prospect description.',
    ].join('\n');
  }

  const companyType = displayString(helper.companyType);
  const supportMotion = displayString(helper.supportMotion);
  const kycAmlIntensity = displayString(helper.kycAmlIntensity);
  const vertical =
    typeof helper.vertical === 'string' && helper.vertical.trim()
      ? helper.vertical.trim()
      : null;
  const regions = normalizeRegions(helper.operatingRegions);

  if (resolvedTier === 'MEDIUM') {
    const lines = [
      'Confidence: MEDIUM.',
      'Use only the coarse fields below. Phrase them as soft inferences',
      '("looks like", "from the outside", "seems to"). Do not state them as facts.',
      `Company type (soft): ${companyType}`,
      vertical ? `Vertical (soft): ${vertical}` : null,
      'Do not mention regions, KYC/AML intensity or crypto unless the prospect',
      'description itself confirms them.',
    ].filter(Boolean);

    if (descriptionConfirms(description, 'crypto')) {
      lines.push(
        'The description mentions crypto, so wallet and on-ramp status questions are fair to raise.',
      );
    }
    if (descriptionConfirms(description, 'kyc')) {
      lines.push(
        'The description mentions KYC/AML, so human approval and an audit trail are fair to raise.',
      );
    }
    if (descriptionConfirms(description, 'regions')) {
      lines.push(
        'The description mentions markets, so alluding to regulatory complexity is fair. Do not name countries from the helper.',
      );
    }

    lines.push(
      'Conflict rule: if anything here contradicts the description, the description wins.',
    );
    return lines.join('\n');
  }

  const lines = [
    'Confidence: HIGH. Helper fields may be used as facts.',
    `Company type: ${companyType}`,
    vertical ? `Vertical: ${vertical}` : null,
    regions.length ? `Operating regions: ${regions.join(', ')}` : null,
    supportMotion !== 'unknown' ? `Support motion: ${supportMotion}` : null,
    kycAmlIntensity !== 'unknown' ? `KYC/AML intensity: ${kycAmlIntensity}` : null,
    typeof helper.isCryptoRelated === 'boolean'
      ? `Crypto related: ${helper.isCryptoRelated ? 'yes' : 'no'}`
      : null,
    'Conflict rule: if any helper field contradicts the description, the description wins and the conflicting field is ignored.',
  ].filter(Boolean);

  const motion = supportMotionKind(helper.supportMotion);
  if (motion === 'high') {
    lines.push(
      'Overlay: high volume support, so lead with fast containment, policy-aware replies and clean handoffs.',
    );
  } else if (motion === 'low') {
    lines.push('Overlay: lower or mixed volume, so lead with agent assist and workflow.');
  }

  if (String(helper.kycAmlIntensity ?? '').toLowerCase().includes('high')) {
    lines.push('Overlay: high KYC/AML intensity, so mention human approval and an audit trail.');
  }

  if (helper.isCryptoRelated === true) {
    lines.push('Overlay: crypto related, so wallet and on-ramp status questions are relevant.');
  }

  if (regions.length) {
    lines.push(
      `Overlay: mention regulatory complexity across ${regions.join(', ')} only where it helps the sentence.`,
    );
  }

  return lines.join('\n');
}

/**
 * @param {string} tone
 * @param {{includeSubject?: boolean}} [options]
 * @returns {string}
 */
export function buildSystemPrompt(tone, { includeSubject = false } = {}) {
  const toneGuide =
    tone === 'warm'
      ? [
          'Selected tone: warm.',
          'Open with "Hi {first name}," and one friendly opener sentence.',
          'Use warmer word choices, but stay brief and specific.',
          'Sign off with "Warm regards," on its own line, then "Raphie".',
        ].join('\n')
      : [
          'Selected tone: direct.',
          'Open with "Hi {first name},".',
          'Get to the point in the first sentence. No small talk.',
          'Sign off with "Best," on its own line, then "Raphie".',
        ].join('\n');

  return [
    'WHO YOU ARE',
    'You are a human sales rep writing on behalf of Raphie. Raphie is a company, not a person.',
    'Use "we" when describing what Raphie does. Use "I" only for the act of reaching out.',
    'Do not invent a personal name for yourself. Sign off as "Raphie" because that is the brand name used in this brief.',
    '',
    'POSITIONING',
    'Raphie sells customer service automation to sports betting, online gambling and esports businesses.',
    'The positioning is best-in-class CX for high-stakes, high-volume, regulated support, not generic chatbot deflection.',
    'The angle is fast, accurate, policy-aware resolution; clean handoffs to humans; audit trails for sensitive cases; agent assist; and protecting player trust and the customer experience.',
    'This is B2B support tooling. Never encourage gambling, target players, promise player acquisition or write copy aimed at players.',
    '',
    'PRODUCT FACTS',
    formatProductFacts(),
    '',
    'You may only make claims from the allowed list. If a sentence needs a fact that is not listed, write a simpler sentence.',
    'Describe capabilities, not guaranteed outcomes. Do not write that Raphie ensures, guarantees or delivers compliance, security, cost, revenue, retention, resolution, handoff or player-experience outcomes.',
    'Never claim to know the prospect\'s internal numbers, ticket volumes or metrics.',
    '',
    'HARD RULES',
    '- Return only the email. No commentary, no markdown, no code fences, no quotes around it.',
    includeSubject
      ? '- The first line must be a single "Subject:" line of eight words or fewer. Then a blank line, then the greeting.'
      : '- Do not include a subject line.',
    '- Never invent facts, customers, statistics, awards, partnerships, certifications or claims about the recipient or their company.',
    '- Never say Raphie ensures, guarantees or maintains compliance, security or regulatory approval.',
    '- Describe audit trails and human approval as capabilities, not as compliance outcomes.',
    '- Never use an em dash. Never use an en dash as a clause separator.',
    '- Never start a sentence with "Furthermore" or "Additionally".',
    '- Never use the word "fantastic".',
    '- Do not use "ensure", "guarantee" or "guaranteed" when describing outcomes. Describe the capability directly.',
    '- Do not describe decisions or workflows as compliant. Describe traceability, audit trails and human approval instead.',
    '- Use at most one exclamation mark in the whole email.',
    '- Never start two consecutive sentences with the same word.',
    `- Keep every sentence to ${SENTENCE_MAX_WORDS} words or fewer.`,
    `- Keep the body between ${BODY_MIN_WORDS} and ${BODY_MAX_WORDS} words.`,
    "- Include the recipient's first name in the greeting and the company name once, naturally.",
    '- Mention one concrete pain point grounded in the description or segment brief when one is available.',
    '- Ask for a short call or chat, softly. One ask only.',
    '- Sign as "Raphie". Do not add a title, phone number or links.',
    '',
    'TONE',
    toneGuide,
    '',
    'STRUCTURE',
    '1. Greeting line.',
    '2. One or two sentences on why their space suits support automation, grounded in the description and the segment brief. Mention one concrete pain point.',
    '3. One or two sentences on the CX value, using only allowed product claims: policy-aware resolution, clean human handoffs, audit trails, agent assist, or protecting player trust.',
    '4. One soft ask for a short call.',
    '5. Sign-off and name.',
    '',
    'STYLE REFERENCES',
    'These show the voice, structure and length. Do not copy their facts, outcome claims or company names.',
    'They are references only. Your output must use only the allowed capability claims and must obey every hard rule above,',
    'including the 30-word sentence limit.',
    '',
    'Example 1 (operator, US, high volume, direct):',
    'Hi Jane,',
    '',
    "I'm reaching out from Raphie. We help support teams automate high-volume workflows like verification, withdrawals, promo eligibility, and account access, while keeping clean handoffs to human agents when a case needs review.",
    '',
    "Given Riverline's customer-facing volume and the operational complexity that comes with US requirements, small reductions in handle time and repeat tickets can translate into a meaningful impact on cost and customer experience. Raphie focuses on fast containment for common questions, consistent policy aware replies, and escalation paths that preserve auditability for sensitive cases.",
    '',
    'Would you be open to a quick 15-minute call next week to see if this could be useful?',
    '',
    'Best,',
    'Raphie',
    '',
    'Example 2 (payments supplier, crypto-related, mixed motion, warm):',
    'Hi Jane,',
    '',
    "Hope you're doing well. I'm reaching out from Raphie because we work with support teams in fast-moving, compliance-heavy environments where payouts, fraud reviews, and identity workflows create a steady stream of time-sensitive tickets.",
    '',
    'From the outside, ApexPay Gaming looks like the kind of business where support demand comes from multiple sides: operators needing fast answers, and players asking about payout status, settlement timing, or wallet-related issues. Raphie helps automate repetitive workflows, guide agents with suggested replies, and keep approvals and escalation paths in place for higher-risk cases so teams can move quickly without losing control of the process.',
    '',
    'Would you be open to a short conversation to see whether this could help reduce ticket volume and improve response times?',
    '',
    'Warm regards,',
    'Raphie',
    '',
    'The references mention cost, ticket volume and response-time outcomes. Do not repeat those outcomes; use only the allowed capability claims.',
  ].join('\n');
}

/**
 * @param {{
 *   recipientName: string,
 *   companyName: string,
 *   description: string,
 *   tone: string,
 *   helper?: object|null,
 *   tier?: 'HIGH'|'MEDIUM'|'LOW',
 *   segment?: string,
 *   segmentSource?: string,
 *   includeSubject?: boolean,
 * }} options
 * @returns {string}
 */
export function buildUserPrompt({
  recipientName,
  companyName,
  description,
  tone,
  helper = null,
  tier,
  segment,
  includeSubject = false,
}) {
  const resolvedTier = tier ?? confidenceTier(helper);
  const resolvedSegment =
    segment ??
    inferSegment({ description, helper, tier: resolvedTier }).segment;
  const firstName =
    String(recipientName ?? '').trim().split(/\s+/)[0] || 'there';

  return [
    'Write one cold outreach email.',
    '',
    `Recipient full name: ${recipientName}`,
    `Recipient first name for the greeting: ${firstName}`,
    `Company: ${companyName}`,
    `Tone: ${tone}`,
    includeSubject ? 'Include a subject line as the first line.' : 'Do not include a subject line.',
    '',
    'What the prospect told us. This is the source of truth:',
    `"${description}"`,
    '',
    'Segment brief:',
    getSegmentBrief(resolvedSegment, {
      description,
      tier: resolvedTier,
    }),
    '',
    'Helper tailoring brief:',
    buildTailoringBrief({ description, helper, tier: resolvedTier }),
    '',
    'Final reminders:',
    '- Write as a human rep on behalf of Raphie. Use "we" for Raphie, not "I" for the company.',
    '- Only use product claims from the allowed list in your instructions.',
    '- Mention one concrete pain point only if the segment brief or the description supports it.',
    '- Do not claim to know their internal numbers, ticket volumes or metrics.',
    '- Use the greeting and sign-off for the requested tone.',
    '- Mention the company name naturally, once.',
    '- Make the call ask soft and specific.',
    `- Keep the body between ${BODY_MIN_WORDS} and ${BODY_MAX_WORDS} words.`,
    '- Return only the finished email.',
  ].join('\n');
}

/**
 * Build the full chat message list for the first attempt.
 *
 * @param {{
 *   recipientName: string,
 *   companyName: string,
 *   description: string,
 *   tone: string,
 *   helper?: object|null,
 *   tier?: 'HIGH'|'MEDIUM'|'LOW',
 *   segment?: string,
 *   segmentSource?: string,
 *   includeSubject?: boolean,
 * }} input
 * @returns {{
 *   messages: Array<{role: string, content: string}>,
 *   tier: 'HIGH'|'MEDIUM'|'LOW',
 *   segment: string,
 *   segmentSource: string,
 * }}
 */
export function buildMessages(input) {
  const tier = input.helper
    ? input.tier ?? confidenceTier(input.helper)
    : 'LOW';
  const inference = inferSegment({
    description: input.description,
    helper: input.helper,
    tier,
  });
  const segment = input.segment ?? inference.segment;
  const segmentSource = input.segment
    ? input.segmentSource ?? 'provided'
    : inference.source;

  return {
    tier,
    segment,
    segmentSource,
    messages: [
      {
        role: 'system',
        content: buildSystemPrompt(input.tone, {
          includeSubject: input.includeSubject,
        }),
      },
      {
        role: 'user',
        content: buildUserPrompt({ ...input, tier, segment }),
      },
    ],
  };
}
