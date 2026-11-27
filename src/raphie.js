/**
 * The only product claims the model is allowed to make.
 *
 * Edit this file to match what Raphie actually ships. The prompt builder reads
 * this constant directly. Anything not listed under `capabilities` must not be
 * asserted in an email. `doesNotClaim` is injected as an explicit ban list.
 */

export const PRODUCT_FACTS = Object.freeze({
  name: 'Raphie',
  whatWeDo:
    'customer service automation for sports betting, online gambling and esports businesses',
  positioning:
    'best-in-class CX for high-stakes, high-volume, regulated support, not generic chatbot deflection',
  capabilities: [
    'automates repetitive, high-volume support workflows such as verification, withdrawals, promo eligibility and account access',
    'contains common questions with fast, policy-aware replies',
    'gives agents suggested replies and the full context in one place',
    'routes complex or sensitive cases to human agents with clean handoffs',
    'keeps human approval and escalation paths for higher-risk cases',
    'preserves an audit trail for sensitive decisions',
    'helps teams handle big-event and match-day volume spikes',
    'automates repetitive ticket handling so agents can focus on higher-risk cases',
  ],
  doesNotClaim: [
    'named customers, logos or case studies',
    'statistics, benchmarks, ROI figures or response-time promises',
    'awards, rankings or analyst recognition',
    'named integrations, partnerships or certifications',
    'compliance certifications, legal guarantees, security guarantees or compliance guarantees',
    'statements that Raphie ensures, guarantees or maintains compliance, security or regulatory approval',
    'statements that decisions or workflows are compliant',
    'guaranteed handoff, resolution, player-experience or retention outcomes',
    'cost savings, revenue lift or retention guarantees',
    'knowledge of the prospect\'s internal ticket volumes or metrics',
    'fully autonomous handling of sensitive or regulated decisions',
    'player acquisition, gambling encouragement or player targeting',
  ],
});

/**
 * Format the editable facts for the system prompt.
 *
 * @returns {string}
 */
export function formatProductFacts() {
  return [
    `What Raphie does: ${PRODUCT_FACTS.whatWeDo}.`,
    `Positioning: ${PRODUCT_FACTS.positioning}.`,
    '',
    'Allowed capability claims. Do not go beyond this list:',
    ...PRODUCT_FACTS.capabilities.map((claim) => `- ${claim}`),
    '',
    'Never claim or imply:',
    ...PRODUCT_FACTS.doesNotClaim.map((claim) => `- ${claim}`),
  ].join('\n');
}
