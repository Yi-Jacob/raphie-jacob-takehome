# Interview prep cheatsheet

Use this to walk through the take-home without reading code on the spot.

## 60-second pitch

I built a Node CLI that drafts one Raphie cold email from recipient, company, description, and tone. It calls a GTM helper with timeouts and 503 retries, then gates helper fields by confidence: high uses facts, medium uses soft type only, low uses description only. Segment inference picks operator vs payments vs affiliate pain language. OpenAI writes the draft. A validator enforces the anti-AI style rules. We retry with violations, then sanitize. stdout is only the email. The design bias is: never invent confidence you do not have.

## What the brief asked for

1. Node CLI with readline prompts
2. OpenAI cold email under style constraints
3. Helper endpoint with your own confidence policy
4. Meaningful tailoring beyond the description alone
5. Clean code, thoughtful prompts, ideas for more time

## Architecture

```text
CLI prompts
  → helper (optional, tiered)
  → segment + filtered pain brief
  → system prompt (persona + PRODUCT_FACTS + hard rules)
  → user prompt (description truth + helper brief)
  → OpenAI chat.completions
  → validate / retry / sanitize
  → stdout email | stderr diagnostics
```

| File | Job |
| --- | --- |
| `src/cli.js` | prompts, args, orchestration |
| `src/helper.js` | timeout, retries, shape normalize |
| `src/config.js` | thresholds and constants |
| `src/segments.js` | company-type intelligence |
| `src/prompt.js` | tiered briefs and messages |
| `src/raphie.js` | editable allow/deny claims |
| `src/generate.js` | LLM loop + retries |
| `src/validate.js` | style contract + sanitizer |

## Decisions to defend

### 1. Confidence tiers (centerpiece)

Wrong helper facts cost more than missing helper facts.

| Tier | Cutoff | Behavior |
| --- | --- | --- |
| HIGH | ≥ 0.7 | All helper fields as facts; full pain list |
| MEDIUM | ≥ 0.4 | Soft type/vertical only; pain points only if description confirms |
| LOW | else | Description only |

Conflict rule at every tier: **user description wins**.

Why not a boolean? The brief says 0.15 ≠ 0.85. A middle band still helps with “what kind of company” without asserting regions or crypto.

### 2. Prompt vs hard validation

| Soft (prompt) | Hard (validator) |
| --- | --- |
| 90–150 word body | em dash, fantastic, Furthermore/Additionally |
| voice and structure | one `!`, consecutive first words, 30-word sentences |
| most product claims | ensure/guarantee/compliant |
| | name, company, call ask, subject flag |

Interview line: I only hard-validate what I can check without another model.

### 3. Helper reliability

- 8s AbortController timeout
- up to 3 attempts
- retry only 503 / network / timeout
- exponential backoff with jitter
- normalize odd fields; invalid confidence → unusable
- helper failure → stderr notice, continue description-only

A failed helper is not a failed run.

### 4. Segment + pain points

Seven segments from the brief’s ecosystem. At MEDIUM/LOW, pain points need description confirmation so helper-derived crypto/regions/KYC do not leak. Confirmation matching uses exact tokens plus short stems (`withdrawals` → `withdraw`), not reverse prefixes (`with` → `withdraw`).

### 5. Generation loop

Generate → validate → retry up to 3 with draft + violations → sanitize → re-validate → exit 1 if still broken.

Sanitizer fixes mechanical issues only. It does not invent claims.

### 6. Product facts

`src/raphie.js` is the single edit point. Capabilities are the allow list. `doesNotClaim` is the ban list. Raphie is a company: use “we”, sign off as “Raphie”. B2B support tooling, not player gambling promo.

### 7. CLI craft

- readline async iterator so piped input does not drop lines
- tone accepts `d`/`w`, re-prompts invalid input
- email on stdout; prompts and `--verbose` on stderr
- use `npm start --silent` when piping

## Likely Q&A

**Why these thresholds?**  
Conservative defaults for a black-box helper. I would tune them with an eval set of known companies.

**Why not dump every helper field into the prompt?**  
Regions and crypto are easy to get wrong. MEDIUM only gets coarse type, phrased softly.

**How do you stop AI-sounding copy?**  
Hard bans from the brief, structural checks, retry with explicit violations, then a deterministic sanitizer. Prompt alone is not enough.

**Why 83 unit tests with no network?**  
Helper and OpenAI are flaky and costly. Mocks cover tiering, retries, sanitizer, and CLI exit codes.

**What would you do with more time?**  
Eval set across segments, LLM-as-judge for claim adherence, helper cache, batch CSV, soft length warning. Listed in the README.

**What would you fix next?**  
Confirmation regexes for regions still have edge cases (`operate` + `markets`). Claim checks beyond ensure/compliant are still prompt-level.

## Live demo script

```bash
cd raphie-jacob-takehome
npm test
printf 'Jane Doe\nRiverline Sportsbook\nA sportsbook operator with high withdrawal volume, KYC questions, promo eligibility disputes, and periodic support spikes on big game days\nd\n' | npm start --silent -- --verbose
```

Point at stderr for tier/segment, stdout for email only.

## Honest gaps (say these first if asked)

1. Region confirmation can still fire on phrases like “operate betting markets.”
2. Broader claim discipline (ROI, invented customers) is prompt-enforced, not semantically validated.
3. Sample emails are captured non-deterministic runs; reruns can differ.

## Memorize these numbers

- HIGH ≥ **0.7**, MEDIUM ≥ **0.4**
- Helper timeout **8s**, attempts **3**
- Generation attempts **3**, LLM HTTP retries **2**
- Sentence max **30** words
- Body target **90–150** words (prompt only)
- Tests: **83**, no network
