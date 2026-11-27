/**
 * Segment definitions and deterministic inference.
 *
 * Inference order:
 * 1. The helper's companyType/vertical, when the confidence tier allows it.
 * 2. Keywords in the user description.
 * 3. An explicit company-type phrase in the description beats the helper,
 *    because the user description is always the source of truth.
 * 4. Ambiguous keyword ties fall back to the helper, then to unknown.
 *
 * Pain points carry their own confirmation keywords. At HIGH confidence the
 * full list is allowed. At MEDIUM and LOW, only pain points confirmed by the
 * user description are listed, so helper-derived or inferred pain points cannot
 * leak unconfirmed regions, crypto or KYC assumptions into the email.
 */

export const SEGMENTS = {
  operator: {
    label: 'sportsbook or casino operator',
    painPoints: [
      {
        text: 'withdrawals and payout queues',
        keywords: ['withdraw'],
      },
      {
        text: 'KYC and ID verification',
        keywords: ['kyc', 'id verification', 'identity verification', 'aml'],
      },
      {
        text: 'promo and bonus eligibility disputes',
        keywords: ['promo', 'bonus', 'eligibility'],
      },
      {
        text: 'account access',
        keywords: ['account access'],
      },
      {
        text: 'responsible gambling flags',
        keywords: ['responsible gambling'],
      },
      {
        text: 'big-event spikes on game days, finals and tournaments',
        keywords: ['spike', 'game day', 'finals', 'tournament'],
      },
    ],
  },
  esports: {
    label: 'esports betting, org, platform or tournament operator',
    painPoints: [
      {
        text: 'match-day support spikes',
        keywords: ['match-day', 'spike'],
      },
      {
        text: 'skin, crypto and wallet payouts',
        keywords: ['skin', 'crypto', 'wallet'],
      },
      {
        text: 'age and region restrictions',
        keywords: ['age', 'region'],
      },
      {
        text: 'prize payout status',
        keywords: ['prize'],
      },
      {
        text: 'community and Discord-style support',
        keywords: ['community', 'discord'],
      },
      {
        text: 'fast-moving live events',
        keywords: ['live event'],
      },
    ],
  },
  b2b: {
    label: 'B2B supplier or platform (PAM, odds, game studios, aggregators)',
    painPoints: [
      {
        text: 'operator-facing tickets',
        keywords: ['ticket', 'operator-facing'],
      },
      {
        text: 'integration and incident questions',
        keywords: ['integration', 'incident'],
      },
      {
        text: 'SLA pressure',
        keywords: ['sla'],
      },
    ],
  },
  affiliate: {
    label: 'affiliate',
    painPoints: [
      {
        text: 'commission and payout questions',
        keywords: ['commission'],
      },
      {
        text: 'tracking disputes',
        keywords: ['tracking'],
      },
      {
        text: 'promo compliance',
        keywords: ['promo compliance'],
      },
    ],
  },
  payments: {
    label: 'payments provider',
    painPoints: [
      {
        text: 'payout status',
        keywords: ['payout status'],
      },
      {
        text: 'settlement timing',
        keywords: ['settlement'],
      },
      {
        text: 'fraud review',
        keywords: ['fraud'],
      },
      {
        text: 'chargebacks',
        keywords: ['chargeback'],
      },
      {
        text: 'on-ramps',
        keywords: ['on-ramp'],
      },
    ],
  },
  risk: {
    label: 'risk, data or compliance team',
    painPoints: [
      {
        text: 'case review',
        keywords: ['case review'],
      },
      {
        text: 'evidence trails',
        keywords: ['evidence'],
      },
      {
        text: 'escalation',
        keywords: ['escalation'],
      },
      {
        text: 'audit',
        keywords: ['audit'],
      },
    ],
  },
  unknown: {
    label: 'unknown',
    painPoints: [],
  },
};

const SEGMENT_RULES = [
  {
    segment: 'esports',
    explicit: [
      /\be-?sports?\s+(?:tournament|platform|operator|organization|org|team|betting|book)\b/i,
      /\btournament\s+(?:operator|platform)\b/i,
    ],
    keywords: [
      /\be-?sports?\b/i,
      /\btournaments?\b/i,
      /\bmatch[- ]day\b/i,
      /\bprize payout/i,
      /\bskins?\b/i,
      /\bgaming org/i,
      /\bdiscord\b/i,
    ],
  },
  {
    segment: 'affiliate',
    explicit: [
      /\baffiliate\s+(?:network|program|marketer|publisher|site)\b/i,
      /^(?:a|an|the)\s+affiliate\b/i,
    ],
    keywords: [
      /\baffiliates?\b/i,
      /\bcommission/i,
      /\btracking\b/i,
      /\breferral/i,
    ],
  },
  {
    segment: 'payments',
    explicit: [
      /\bpayments?\s+(?:provider|company|platform|processor|service)\b/i,
      /\b(?:psp|merchant acquirer)\b/i,
    ],
    keywords: [
      /\bpayments?\b/i,
      /\bpsp\b/i,
      /\bmerchant/i,
      /\bacquir/i,
      /\bsettlement\b/i,
      /\bchargeback/i,
      /\bon-?ramp/i,
      /\bcard and ach\b/i,
    ],
  },
  {
    segment: 'risk',
    explicit: [
      /\b(?:risk|compliance|fraud|kyc|aml)\s+(?:provider|vendor|platform|team|specialist|consultancy)\b/i,
    ],
    keywords: [
      /\brisk\b/i,
      /\bfraud\b/i,
      /\bcompliance\b/i,
      /\bkyc\b/i,
      /\baml\b/i,
      /\bidentity\b/i,
      /\bregtech\b/i,
      /\bdata provider/i,
    ],
  },
  {
    segment: 'b2b',
    explicit: [
      /\bb2b\s+(?:supplier|provider|platform|vendor)\b/i,
      /\b(?:supplier|platform)\s+(?:to|for)\s+(?:operators|igaming|sportsbooks)\b/i,
    ],
    keywords: [
      /\bb2b\b/i,
      /\bsupplier/i,
      /\bplatform/i,
      /\bpam\b/i,
      /\bodds provider/i,
      /\bgame studio/i,
      /\baggregator/i,
      /\bsla\b/i,
      /\bintegration/i,
    ],
  },
  {
    segment: 'operator',
    explicit: [
      /\b(?:sportsbook|casino|bookmaker)\s+(?:operator|brand|group)\b/i,
      /\b(?:igaming|gaming)\s+operator\b/i,
    ],
    keywords: [
      /\bsportsbook/i,
      /\bcasino/i,
      /\boperator/i,
      /\bbookmaker/i,
      /\bigaming/i,
      /\bgaming site/i,
    ],
  },
];

/**
 * Infer a segment from the helper values.
 *
 * @param {object|null|undefined} helper
 * @returns {keyof typeof SEGMENTS|null}
 */
export function segmentFromHelper(helper) {
  const text = `${helper?.companyType ?? ''} ${helper?.vertical ?? ''}`
    .toLowerCase()
    .trim();
  if (!text) return null;

  if (/esport/.test(text)) return 'esports';
  if (/affiliate/.test(text)) return 'affiliate';
  if (/payment|psp|merchant|acquir/.test(text)) return 'payments';
  if (/risk|data|compliance|fraud|kyc|aml/.test(text)) return 'risk';
  if (/b2b|supplier|platform|vendor/.test(text)) return 'b2b';
  if (/operator|sportsbook|casino|bookmaker|igaming|gaming/.test(text)) {
    return 'operator';
  }
  return null;
}

/**
 * Infer a segment from the prospect description.
 *
 * Explicit company-type phrases win over incidental keyword mentions. A keyword
 * tie returns null so the helper can decide, or the segment stays unknown.
 *
 * @param {string} description
 * @returns {{segment: keyof typeof SEGMENTS|null, explicit: boolean}}
 */
export function segmentFromDescription(description) {
  const text = String(description ?? '');
  if (!text.trim()) return { segment: null, explicit: false };

  for (const rule of SEGMENT_RULES) {
    if (rule.explicit.some((pattern) => pattern.test(text))) {
      return { segment: rule.segment, explicit: true };
    }
  }

  let best = null;
  let bestScore = 0;
  let tied = false;

  for (const rule of SEGMENT_RULES) {
    const score = rule.keywords.reduce(
      (total, pattern) => total + (pattern.test(text) ? 1 : 0),
      0,
    );

    if (score > bestScore) {
      best = rule.segment;
      bestScore = score;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    }
  }

  if (!best || tied) return { segment: null, explicit: false };
  return { segment: best, explicit: false };
}

/**
 * Resolve the segment used to tailor the email.
 *
 * @param {{
 *   description?: string,
 *   helper?: object|null,
 *   tier?: 'HIGH'|'MEDIUM'|'LOW',
 * }} [options]
 * @returns {{
 *   segment: keyof typeof SEGMENTS,
 *   source: 'helper'|'description'|'description-conflict'|'default',
 * }}
 */
export function inferSegment({
  description = '',
  helper = null,
  tier = 'LOW',
} = {}) {
  const helperSegment = tier === 'LOW' ? null : segmentFromHelper(helper);
  const descriptionResult = segmentFromDescription(description);

  if (
    helperSegment &&
    descriptionResult.segment &&
    helperSegment !== descriptionResult.segment
  ) {
    if (descriptionResult.explicit) {
      return {
        segment: descriptionResult.segment,
        source: 'description-conflict',
      };
    }
    return { segment: helperSegment, source: 'helper' };
  }

  if (helperSegment) return { segment: helperSegment, source: 'helper' };
  if (descriptionResult.segment) {
    return { segment: descriptionResult.segment, source: 'description' };
  }
  return { segment: 'unknown', source: 'default' };
}

/**
 * @param {string} text
 * @returns {string[]}
 */
function words(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Match one keyword token to one description token.
 *
 * Exact matches always count. Longer description forms of a stem also count
 * when the stem is at least 4 characters and the extra suffix is short
 * (withdrawals → withdraw, tickets → ticket). Short description tokens must
 * not confirm a longer keyword (with → withdraw, set → settlement, age → agent).
 *
 * @param {string} descriptionWord
 * @param {string} keywordWord
 * @returns {boolean}
 */
function tokenMatches(descriptionWord, keywordWord) {
  if (descriptionWord === keywordWord) return true;
  if (keywordWord.length < 4) return false;
  if (!descriptionWord.startsWith(keywordWord)) return false;
  return descriptionWord.length - keywordWord.length <= 3;
}

/**
 * @param {string} description
 * @param {string[]} keywords
 * @returns {boolean}
 */
function painPointMatches(description, keywords) {
  const descriptionWords = words(description);
  if (descriptionWords.length === 0) return false;

  return keywords.some((keyword) => {
    const keywordWords = words(keyword);
    if (keywordWords.length === 0) return false;

    return keywordWords.every((keywordWord) =>
      descriptionWords.some((word) => tokenMatches(word, keywordWord)),
    );
  });
}

/**
 * Build the segment-specific brief for the user prompt.
 *
 * At HIGH confidence the full pain-point list is allowed. At MEDIUM and LOW,
 * only pain points confirmed by the user description are listed.
 *
 * @param {keyof typeof SEGMENTS} segment
 * @param {{description?: string, tier?: 'HIGH'|'MEDIUM'|'LOW'}} [options]
 * @returns {string}
 */
export function getSegmentBrief(
  segment,
  { description = '', tier = 'HIGH' } = {},
) {
  const resolved = SEGMENTS[segment] ?? SEGMENTS.unknown;

  if (segment === 'unknown' || resolved.painPoints.length === 0) {
    return [
      'Segment: unknown.',
      'Stay generic and honest. Do not assume a company type, region, support motion or pain point.',
    ].join('\n');
  }

  const confirmed =
    tier === 'HIGH'
      ? resolved.painPoints
      : resolved.painPoints.filter((painPoint) =>
          painPointMatches(description, painPoint.keywords),
        );
  const painPoints = confirmed.map((painPoint) => painPoint.text);

  if (painPoints.length === 0) {
    return [
      `Segment (soft): ${resolved.label}.`,
      'No specific pain point is confirmed in the description. Do not assume one; use the description as written.',
    ].join('\n');
  }

  if (tier === 'HIGH') {
    return [
      `Segment: ${resolved.label}.`,
      `Likely support pain points: ${painPoints.join(', ')}.`,
      'Use one concrete pain point naturally. Do not claim to know their ticket volumes or internal numbers.',
    ].join('\n');
  }

  return [
    `Segment (soft): ${resolved.label}.`,
    `Pain points confirmed by the description: ${painPoints.join(', ')}.`,
    'Use one concrete pain point from that list. Do not add others or claim to know their ticket volumes or internal numbers.',
  ].join('\n');
}
