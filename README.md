# Raphie Outreach CLI

A small Node.js CLI that writes one cold outreach email on behalf of Raphie, a customer service automation company, to sports betting, online gambling/iGaming and esports businesses. It combines the prospect's own description with optional go-to-market data from a company-analysis helper, then enforces a set of hard style and product-claim rules on the output.

Raphie is the company and product. The email is written by a human rep using "we" for Raphie, and it signs off as "Raphie" per the brief.

The CLI writes only the email to stdout. Prompts, helper status and generation diagnostics go to stderr.

## Requirements

- Node.js 20 or newer
- An OpenAI API key

## Setup

```bash
cd raphie-jacob-takehome
npm install
cp .env.example .env
# edit .env and set OPENAI_API_KEY
```

The model defaults to `gpt-4o-mini`. Override it with `OPENAI_MODEL` if needed. The OpenAI SDK also honors `OPENAI_BASE_URL` if you use an OpenAI-compatible gateway.

Run from the project root so `dotenv` finds `.env`.

## Usage

```bash
npm start
npm start -- --verbose
npm start -- --subject
```

The CLI prompts for:

1. Recipient name
2. Company name
3. Short company description
4. Tone: `direct` or `warm` (`d` and `w` are accepted as shortcuts)

`--verbose` adds helper status, confidence tier, segment, segment source, retry and sanitizer diagnostics on stderr. `--subject` adds a `Subject:` first line that is validated with the same character rules.

When piping stdout, use `npm start --silent` or `node src/cli.js`. npm prints its own script banner to stdout, which the CLI cannot suppress.

### Example session

```text
Recipient name: Jane Doe
Company name: Riverline Sportsbook
Short company description: A sportsbook operator with high withdrawal volume, KYC questions, promo eligibility disputes, and periodic support spikes on big game days
Tone [direct/warm] (d/w) [direct]: d
```

## Sample outputs

These are captured runs. Generated emails and helper confidence are not deterministic, so tier, segment source and attempt counts can differ when you rerun. Each output below passed `validateEmail` with `[]`.

### 1. Sportsbook operator: Riverline Sportsbook, direct

Helper confidence `0.965`, tier `HIGH`, segment `operator` from the helper. Two generation attempts. Body: 93 words.

```text
Hi Jane,

I'm reaching out from Raphie. We help sportsbook operators like Riverline Sportsbook automate high-volume support workflows, particularly around KYC questions and promo eligibility disputes, especially during big game spikes.

Our solution focuses on fast, policy-aware resolution for common inquiries and provides agents with suggested replies and full context. It also supports clean handoffs to human agents for more complex cases while maintaining audit trails for sensitive decisions to preserve control over the process.

Would you be open to a short call next week to explore how we can enhance your customer support experience?

Best,
Raphie
```

Validator: `[]`

### 2. Crypto payments provider: ApexPay Gaming, warm

Helper confidence `0.661`, tier `MEDIUM`, segment `payments` from an explicit description conflict. Two generation attempts. Body: 102 words.

```text
Hi Jane,

Hope you're doing well. I'm reaching out from Raphie because we support payments providers in the iGaming space, where high volumes of payout status and fraud review tickets can create pressure on teams.

From the outside, it seems that ApexPay Gaming faces challenges in managing these inquiries efficiently. Our solution automates repetitive workflows like payout queries, provides agents with suggested replies, and maintains clear handoff paths for sensitive cases. This allows your team to respond quickly while preserving an audit trail for critical decisions.

Would you be open to a short call to explore how we can help streamline your support processes?

Warm regards,
Raphie
```

Validator: `[]`

### 3. Esports tournament platform: Nexus Arena, direct

Helper confidence `0.506`, tier `MEDIUM`, segment `esports` from an explicit description conflict. Two generation attempts. Body: 92 words.

```text
Hi Mia,

I'm reaching out from Raphie. It seems like Nexus Arena could benefit from automating high-volume support workflows, especially during match-day spikes when players may inquire about prize payouts and eligibility checks.

We provide a solution that focuses on fast, policy-aware resolution for common questions while keeping clean handoffs to human agents for complex cases. Our platform helps agents with suggested replies and full context, which can enhance the customer experience and protect player trust.

Would you be open to a brief chat to explore how we can help streamline your support processes?

Best,
Raphie
```

Validator: `[]`

### 4. Affiliate: OddsCompare, direct

Helper confidence `0.611`, tier `MEDIUM`, segment `affiliate` from an explicit description conflict. Two generation attempts. Body: 104 words.

```text
Hi Sam,

I'm reaching out from Raphie. It seems that OddsCompare handles numerous commission and payout questions, which can create a steady stream of inquiries that require prompt and accurate responses.

We help automate repetitive support workflows to provide fast, policy-aware replies for common questions. Our platform also assists agents by offering suggested replies and full context in one place, enabling clean handoffs to human agents for more complex issues. This approach helps protect player trust while maintaining transparency through audit trails for sensitive decisions.

Would you be open to a brief 15-minute call next week to discuss how we might help streamline your support operations?

Best,
Raphie
```

Validator: `[]`

### 5. Unknown company: Quiet Harbor LLC, direct

Helper confidence `0.219`, tier `LOW`, segment `unknown` from the default fallback. One generation attempt. Body: 92 words.

```text
Hi Alex,

I'm reaching out from Raphie. We help support teams automate repetitive, high-volume workflows, enabling faster and more accurate responses to customers while maintaining control over sensitive cases with clean handoffs to human agents.

Given that Quiet Harbor LLC has a lean support team, finding ways to streamline operations can significantly improve customer experience. Raphie provides policy-aware replies for common questions and supports agents with suggested replies, preserving an audit trail for sensitive decisions.

Would you be open to a short call next week to explore how we might assist your support efforts?

Best,
Raphie
```

Validator: `[]`

## How it works

```text
readline prompts
      |
      v
POST /company-analysis  (8s timeout, up to 3 attempts)
      |
      v
confidence tier  ->  segment inference  ->  filtered segment brief
      |                    |                      |
      |                    v                      v
      +------------> helper tailoring brief -> system + user prompt
                                                   |
                                                   v
                                  OpenAI chat.completions (temperature 0.7)
                                                   |
                                                   v
                                  validate  --pass-->  stdout
                                                   |
                                                  fail
                                                   |
                                                   v
                                  retry with draft + violation list (max 3)
                                                   |
                                                   v
                                  deterministic sanitizer -> validate -> stdout or exit 1
```

## File map

| Path | Responsibility |
| --- | --- |
| `src/cli.js` | Readline prompts, argument parsing and orchestration only |
| `src/helper.js` | Company-analysis client, timeout, retries and shape validation |
| `src/raphie.js` | Editable `PRODUCT_FACTS` with allowed and banned product claims |
| `src/segments.js` | Segment definitions, pain points, confirmation keywords and inference |
| `src/prompt.js` | Pure prompt builders, confidence tiering and helper brief |
| `src/generate.js` | OpenAI call, LLM retry handling, validation loop and sanitizer |
| `src/validate.js` | Pure sentence splitter, validators and deterministic repair |
| `src/config.js` | Model, thresholds, timeouts and retry constants |
| `test/*.test.js` | `node:test` suites, no network |

## Design decisions

### Plain ESM JavaScript with JSDoc

No build step. Node 20 runs the source directly. JSDoc keeps editor hints without adding TypeScript tooling.

### `chat.completions`

The installed OpenAI SDK is v7. `chat.completions.create` is stable and supports the required temperature and token cap. Requests use `model`, `temperature: 0.7`, and a `max_tokens` cap from `config.js`.

### Who Raphie is

`src/raphie.js` holds a single editable `PRODUCT_FACTS` constant. It contains:

- `whatWeDo` and `positioning`
- `capabilities`, the only product claims the model may make
- `doesNotClaim`, an explicit ban list

The system prompt injects this list and tells the model to use only allowed claims. It also bans guaranteed outcomes and compliance claims.

The validator adds a deterministic guard for the most damaging drift:

- `ensure`, `ensures`, `ensuring`, `guarantee`, `guaranteed` are rejected. The sanitizer softens them to support language.
- `compliant` is rejected. The sanitizer replaces it with `traceable`.

Other claim discipline, such as not inventing customers, statistics, awards, integrations or certifications, is prompt-enforced. An LLM-as-judge claim check is listed under "With more time".

If Raphie ships new capabilities, edit `PRODUCT_FACTS` rather than the prompt. The model stays vague when the list is vague, so keep it concrete and truthful.

### Segments and inference

`src/segments.js` defines the seven segments and their support pain points:

| Segment | Pain points |
| --- | --- |
| sportsbook or casino operator | withdrawals, KYC/ID, promo eligibility, account access, responsible gambling flags, big-event spikes |
| esports | match-day spikes, skin/crypto/wallet payouts, age and region restrictions, prize payout status, community support, live events |
| B2B supplier or platform | operator-facing tickets, integration and incident questions, SLA pressure |
| affiliate | commission and payout questions, tracking disputes, promo compliance |
| payments | payout status, settlement timing, fraud review, chargebacks, on-ramps |
| risk, data, compliance | case review, evidence trails, escalation, audit |
| unknown | generic and honest, no assumptions |

Each pain point has confirmation keywords. At HIGH confidence the full list is allowed. At MEDIUM and LOW, only pain points confirmed by the user's description are listed. If none are confirmed, the brief says to make no pain-point assumption. This prevents helper-derived region, crypto or KYC assumptions from leaking into the prompt.

Inference order:

1. Helper `companyType`/`vertical`, when the confidence tier allows it.
2. Keywords in the user description.
3. An explicit company-type phrase in the description beats the helper, because the description is the source of truth.
4. Ambiguous keyword ties fall back to the helper, then to `unknown`.

`--verbose` prints the chosen segment and whether it came from the helper, the description, a description conflict, or the default.

### Prompt design

The system prompt defines Raphie as a company, instructs the model to write as a human rep using "we" for Raphie, and signs off as "Raphie". It includes the CX positioning, the `PRODUCT_FACTS` list, responsible gambling limits, the hard rules, the tone guide, the email structure, and the two brief examples as style references. The references are explicitly marked as voice guides; their outcome claims are not to be copied.

The user prompt contains:

- the prospect description as the source of truth
- the filtered segment brief
- the confidence-gated helper brief
- reminders about the "we" voice, allowed product claims, no invented internal numbers, tone and length

Tone-specific behavior:

- direct: `Hi X,`, no pleasantries, `Best,`
- warm: `Hi X,` plus one friendly opener, `Warm regards,`

The body target is 90 to 150 words. That target is prompt-enforced, not a hard validator. The enforced rules are listed below.

### Confidence tiers

The helper is an external black box. A wrong fact in a cold email costs credibility, so the tiering is conservative:

- `confidence >= 0.7` is **HIGH**. All fields may be used as facts: company type, vertical, regions, support motion, KYC/AML intensity and crypto status. The full segment pain-point list is allowed. The user description still wins on conflict.
- `0.4 <= confidence < 0.7` is **MEDIUM**. The helper may be guessing. Only `companyType` and `vertical` are used, and they must be phrased as soft inferences ("looks like", "from the outside"). Regions, KYC/AML intensity and crypto are left out unless the prospect's own description confirms them. The segment brief is filtered to description-confirmed pain points, and the helper's region list is never echoed.
- `confidence < 0.4`, a missing value, a non-numeric value, an out-of-range value, or a failed request is **LOW**. No helper facts enter the prompt. The email relies only on the description. The segment brief is still filtered to description-confirmed pain points, and no helper-derived type, regions or crypto are asserted.

Thresholds are constants in `src/config.js`, with the reasoning repeated there. The conflict rule is stated in the HIGH and MEDIUM briefs.

### Helper reliability

- 8 second timeout per attempt via `AbortController`.
- Up to 3 attempts.
- Retries only 503, network errors and timeouts. Other 4xx responses fail immediately.
- Exponential backoff with jitter, 300ms base.
- The response is normalized field by field. Missing or odd fields become `null` or `[]`. A missing or invalid confidence makes the whole payload unusable.
- On total failure the CLI prints a notice to stderr and continues with description-only generation.
- A failed helper is not a failed run.

### Output enforcement

`validate.js` returns a list of human-readable violations. The generation loop sends the previous draft plus that list back to the model, up to three generation attempts. If the draft still fails, a deterministic sanitizer:

- replaces em dashes with commas or periods, keeping numeric ranges as hyphens
- replaces en dashes used as clause separators
- replaces "fantastic" with "solid"
- keeps the first exclamation mark and turns the rest into periods
- replaces guarantee language with support language
- replaces "compliant" with "traceable"
- preserves greeting, sign-off and name lines while cleaning body-line comma artifacts

The sanitized draft is validated again. If it still fails, the CLI exits non-zero and prints every remaining violation.

Validated rules:

1. No em dash. No en dash used as a clause separator.
2. No sentence starts with "Furthermore" or "Additionally".
3. "fantastic" never appears, case-insensitive.
4. At most one exclamation mark.
5. No two consecutive sentences start with the same word, ignoring leading punctuation.
6. No sentence exceeds 30 words.
7. Recipient first name, company name and a call or meeting ask are present.
8. A `Subject:` line is present only with `--subject`, and then it must be the first line.
9. No guarantee language such as `ensure`, `ensuring` or `guarantee`.
10. No `compliant` claim.

The sentence splitter handles `e.g.`, `i.e.`, `etc.`, `U.S.`, decimals, closing quotes and newlines. Abbreviations before capitalized words such as `U.S. Open` and `e.g. Texas` are not treated as sentence boundaries. Greeting, subject, sign-off and name lines are treated as non-sentences for the style rules.

### Readline input

The CLI uses `node:readline/promises` with an async iterator rather than sequential `question()` calls. Sequential questions can drop buffered lines when stdin is piped, which breaks automated runs. The iterator keeps interactive and piped input reliable.

### Security

- The key comes from `process.env.OPENAI_API_KEY`, loaded from `.env` by `dotenv`.
- The process fails fast with a clear message when the key is missing.
- The key is never printed. Error messages are redacted before they reach stderr.
- `.env` and `node_modules` are gitignored.
- `.env.example` contains a placeholder only.
- Use a scoped project key. Rotate it if it is ever exposed.

### Diagnostics

stdout is reserved for the email. Helper success, confidence tier, segment source, generation attempts and sanitizer actions go to stderr under `--verbose`. A helper failure notice is always printed, because the run silently changing to description-only mode would be misleading. The OpenAI API key is never included in diagnostics.

## Tests

```bash
npm test
```

The suite uses `node:test` and makes no network calls. It currently has 83 tests and covers:

- every validation rule with passing and failing cases
- guarantee and compliance-claim guards
- sentence splitter edge cases, including capitalized abbreviations
- sanitizer greeting, sign-off and capitalization behavior
- confidence tiering
- prompt contents for all three tiers
- segment inference for every segment, including esports, explicit description conflicts and ambiguous ties
- MEDIUM and LOW segment pain-point filtering, including short-prefix false positives
- call-ask checks that ignore company-name tokens such as "Demo"
- LOW-tier prompts containing no helper facts
- esports prompts containing esports pain points
- the helper client with mocked fetch (503, network error, timeout, bad shape, non-retryable 4xx)
- the mocked LLM generation and retry loop, including 429/5xx retries, 401 handling, empty completions and key redaction
- CLI argument parsing, tone re-prompt, missing key, unknown option and help exit codes

There are three extra suites beyond the three named in the original brief, `test/generate.test.js`, `test/segments.test.js` and `test/cli.test.js`, because the mocked LLM loop, segment inference and CLI behavior do not belong in the validator, prompt or helper suites.

## With more time

- Build an eval set of 30 companies across operators, suppliers, affiliates, payments, risk and esports, with expected talking points per segment.
- Add an LLM-as-judge pass that scores "sounds human" and flags generic or over-polished drafts.
- Add an LLM-as-judge pass that checks every product claim against `PRODUCT_FACTS`.
- Cache helper responses by company name with a TTL, since the endpoint is slow and occasionally unavailable.
- Add batch CSV mode for list-based outreach.
- Test subject line A/B variants and track reply rates.
- Add structured JSON output for CRM ingestion.
- Add request logging and tracing with a run id, still with secrets redacted.
- Add a CRM export adapter for HubSpot or Salesforce.
- Enforce the 90 to 150 word body target as a soft warning, or add a length-aware rewrite step.
- Add a region and claim fact-check pass that removes any helper-derived statement not supported by the tier.
