/**
 * Deterministic output validation and repair. No network, no model calls.
 */

const MASK = '\u0001';

// etc. can end a sentence, so it stays conditional. e.g., i.e. and
// multi-letter initialisms are almost always continuations, so they are always
// masked, including before a capitalized word such as "U.S. Open".
const CONDITIONAL_ABBREVIATIONS = [
  // Keep these non-capturing: the replace callbacks read the offset argument.
  /\b(?:etc|vs|approx|cf|al|fig|no)\./gi,
  /\b(?:a\.m|p\.m)\./gi,
  /\b(?:Inc|Ltd|Co|Corp|Jr|Sr)\./g,
];

const ALWAYS_ABBREVIATIONS = [
  /\b(?:e\.g|i\.e)\./gi,
  /\b(?:[A-Za-z]\.){2,}/g,
  /\b(?:Mr|Mrs|Ms|Dr|Prof|St)\./g,
];

const GREETING_RE = /^(hi|hey|hello|dear|good morning|good afternoon|good evening)\b/i;
const SIGNOFF_RE =
  /^(best|warm regards|kind regards|regards|thanks|thank you|cheers|all the best)[,.!]?$/i;
const NAME_RE = /^raphie[,.!]?$/i;
const SUBJECT_RE = /^subject\s*:/i;
const CLOSING_CHARS_RE = /["'”’)\]]/;
const SENTENCE_TERMINATOR_RE = /[.!?]/;
const GUARANTEE_RE =
  /\b(?:ensure|ensures|ensuring|ensured|guarantee|guarantees|guaranteed|guaranteeing)\b/i;
const COMPLIANT_RE = /\bcompliant\b/i;

/**
 * Mask the dots inside abbreviations, initials and decimals so the splitter
 * does not treat them as sentence boundaries. Masks are length-preserving.
 *
 * @param {string} text
 * @returns {string}
 */
function maskProtectedDots(text) {
  let masked = text.replace(/(\d)\.(?=\d)/g, `$1${MASK}`);

  for (const pattern of CONDITIONAL_ABBREVIATIONS) {
    masked = masked.replace(pattern, (match, offset, whole) => {
      const rest = whole.slice(offset + match.length);
      const endsSentence = rest === '' || /^\s+[A-Z]/.test(rest);
      return endsSentence ? match : match.replace(/\./g, MASK);
    });
  }

  for (const pattern of ALWAYS_ABBREVIATIONS) {
    masked = masked.replace(pattern, (match) => match.replace(/\./g, MASK));
  }

  return masked;
}

/**
 * @param {string} text
 * @param {number} terminatorIndex
 * @returns {number} index of the last character that belongs to the sentence
 */
function sentenceEnd(text, terminatorIndex) {
  let end = terminatorIndex;
  while (end + 1 < text.length && SENTENCE_TERMINATOR_RE.test(text[end + 1])) {
    end += 1;
  }
  while (end + 1 < text.length && CLOSING_CHARS_RE.test(text[end + 1])) {
    end += 1;
  }
  return end;
}

/**
 * @param {string} text
 * @param {number} endIndex
 * @returns {boolean}
 */
function boundaryFollows(text, endIndex) {
  const next = text[endIndex + 1];
  return next === undefined || /\s/.test(next);
}

/**
 * @param {string} line
 * @returns {boolean}
 */
function isGreetingLine(line) {
  return GREETING_RE.test(line);
}

/**
 * @param {string} line
 * @returns {boolean}
 */
function isSignoffLine(line) {
  return SIGNOFF_RE.test(line);
}

/**
 * @param {string} line
 * @returns {boolean}
 */
function isNameLine(line) {
  return NAME_RE.test(line);
}

/**
 * Split text into sentences for the style rules.
 *
 * Handles abbreviations, initials, decimals, closing quotes, newlines, and
 * excludes greeting, subject, sign-off and name lines.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function splitSentences(text) {
  const sentences = [];
  let seenContent = false;
  let signedOff = false;

  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (SUBJECT_RE.test(line)) continue;

    if (!seenContent && isGreetingLine(line)) {
      seenContent = true;
      continue;
    }

    if (signedOff || isSignoffLine(line) || isNameLine(line)) {
      if (isSignoffLine(line)) signedOff = true;
      continue;
    }

    seenContent = true;
    const masked = maskProtectedDots(line);
    let start = 0;

    for (let i = 0; i < masked.length; i += 1) {
      if (!SENTENCE_TERMINATOR_RE.test(masked[i])) continue;

      const end = sentenceEnd(masked, i);
      if (!boundaryFollows(masked, end)) {
        i = end;
        continue;
      }

      const sentence = line.slice(start, end + 1).trim();
      if (sentence) sentences.push(sentence);
      start = end + 1;
      i = end;
    }

    const tail = line.slice(start).trim();
    if (tail) sentences.push(tail);
  }

  return sentences;
}

/**
 * @param {string} sentence
 * @returns {string}
 */
export function firstWord(sentence) {
  const stripped = String(sentence ?? '').replace(/^[^A-Za-z0-9]+/, '');
  const match = stripped.match(/^[A-Za-z0-9'’]+/);
  return match ? match[0].toLowerCase() : '';
}

/**
 * @param {string} sentence
 * @returns {number}
 */
export function countWords(sentence) {
  return String(sentence ?? '')
    .trim()
    .split(/\s+/)
    .filter((token) => /[A-Za-z0-9]/.test(token)).length;
}

/**
 * @param {string} haystack
 * @param {string} needle
 * @returns {boolean}
 */
function containsWord(haystack, needle) {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9])${escaped}([^A-Za-z0-9]|$)`, 'i').test(haystack);
}

/**
 * @param {string} value
 * @returns {string}
 */
function normalizeForMatch(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Body text used for the call/meeting ask check.
 *
 * Uses sentence-split body only (no greeting/sign-off) and strips the
 * recipient and company names so brand tokens like "Demo" or "Chat" cannot
 * satisfy the ask on their own.
 *
 * @param {string} email
 * @param {string} recipientName
 * @param {string} companyName
 * @returns {string}
 */
function textForCallAsk(email, recipientName, companyName) {
  let text = splitSentences(email).join(' ');

  for (const phrase of [companyName, recipientName]) {
    const trimmed = String(phrase ?? '').trim();
    if (!trimmed) continue;
    const pattern = trimmed
      .split(/\s+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+');
    text = text.replace(new RegExp(pattern, 'gi'), ' ');
  }

  return text;
}

/**
 * Extract the subject line, if any.
 *
 * @param {string} email
 * @returns {string|null}
 */
export function getSubjectLine(email) {
  const match = String(email ?? '').match(/^[ \t]*Subject[ \t]*:[ \t]*(.*)$/im);
  return match ? match[1].trim() : null;
}

/**
 * Validate a generated email.
 *
 * @param {string} email
 * @param {{
 *   recipientName?: string,
 *   companyName?: string,
 *   expectSubject?: boolean,
 *   maxSentenceWords?: number,
 * }} [options]
 * @returns {string[]} human-readable violations, empty when compliant
 */
export function validateEmail(email, options = {}) {
  const {
    recipientName = '',
    companyName = '',
    expectSubject = false,
    maxSentenceWords = 30,
  } = options;

  const text = String(email ?? '');
  const violations = [];

  if (text.includes('\u2014')) {
    violations.push('em dash found; replace it with a comma or a period');
  }
  if (/\s\u2013\s/.test(text)) {
    violations.push('en dash used as a clause separator; use a comma or a period');
  }

  const sentences = splitSentences(text);

  for (const sentence of sentences) {
    const word = firstWord(sentence);
    if (word === 'furthermore' || word === 'additionally') {
      violations.push(`sentence starts with "${word}": ${sentence}`);
    }
  }

  if (/\bfantastic\b/i.test(text)) {
    violations.push('the word "fantastic" is not allowed');
  }

  const guaranteeMatch = text.match(GUARANTEE_RE);
  if (guaranteeMatch) {
    violations.push(
      `guarantee language found ("${guaranteeMatch[0]}"); describe the capability instead`,
    );
  }

  if (COMPLIANT_RE.test(text)) {
    violations.push(
      'the word "compliant" is a claim; describe traceability, audit trails or human approval instead',
    );
  }

  const exclamationCount = (text.match(/!/g) || []).length;
  if (exclamationCount > 1) {
    violations.push(`too many exclamation marks (${exclamationCount}); at most one is allowed`);
  }

  for (let i = 1; i < sentences.length; i += 1) {
    const previous = firstWord(sentences[i - 1]);
    const current = firstWord(sentences[i]);
    if (previous && current && previous === current) {
      violations.push(
        `two consecutive sentences start with "${current}": ${sentences[i - 1]} / ${sentences[i]}`,
      );
    }
  }

  for (const sentence of sentences) {
    const words = countWords(sentence);
    if (words > maxSentenceWords) {
      violations.push(
        `sentence has ${words} words, max is ${maxSentenceWords}: ${sentence}`,
      );
    }
  }

  if (recipientName.trim()) {
    const firstName = recipientName.trim().split(/\s+/)[0];
    if (!containsWord(text, firstName)) {
      violations.push(`recipient first name "${firstName}" is missing`);
    }
  }

  if (companyName.trim()) {
    if (!normalizeForMatch(text).includes(normalizeForMatch(companyName))) {
      violations.push(`company name "${companyName}" is missing`);
    }
  }

  // Check body sentences only, with recipient/company names stripped, so a
  // company like "Demo Sports" cannot satisfy the meeting ask by itself.
  const askRe =
    /\b(call|chat|talk|conversation|meeting|demo|walkthrough|intro|introduction|discussion|speak|15[- ]minutes?|15[- ]min|quick call|hop on)\b/i;
  if (!askRe.test(textForCallAsk(text, recipientName, companyName))) {
    violations.push('no call or meeting ask found');
  }

  const subject = getSubjectLine(text);
  const firstContentLine = text.split(/\r?\n/).find((line) => line.trim()) || '';
  if (expectSubject) {
    if (subject === null) {
      violations.push('subject line is missing');
    } else if (!SUBJECT_RE.test(firstContentLine.trim())) {
      violations.push('subject line must be the first line');
    } else if (subject.length === 0) {
      violations.push('subject line is empty');
    }
  } else if (subject !== null) {
    violations.push('unexpected subject line; the email body is requested without one');
  }

  return violations;
}

/**
 * Deterministic repair pass for drafts that still fail after model retries.
 * Only fixes mechanical problems, never invents content.
 *
 * @param {string} email
 * @returns {string}
 */
export function sanitizeEmail(email) {
  let text = String(email ?? '').replace(/\r\n/g, '\n');

  text = text.replace(/\s*\u2014\s*/g, (match, offset, whole) => {
    const before = whole[offset - 1] ?? '';
    const after = whole[offset + match.length] ?? '';
    if (/\d/.test(before) && /\d/.test(after)) return '-';
    return ', ';
  });

  text = text.replace(/\s+\u2013\s+/g, (match, offset, whole) => {
    const before = whole[offset - 1] ?? '';
    const after = whole[offset + match.length] ?? '';
    if (/\d/.test(before) && /\d/.test(after)) return '-';
    return ', ';
  });

  text = text.replace(/\bfantastic\b/gi, (match, offset, whole) => {
    const before = whole.slice(0, offset).trimEnd();
    const atSentenceStart = before === '' || /[.!?]$/.test(before);
    return atSentenceStart || match[0] === match[0].toUpperCase()
      ? 'Solid'
      : 'solid';
  });

  text = text.replace(
    /\b(ensure|ensures|ensuring|ensured|guarantee|guarantees|guaranteed|guaranteeing)\b/gi,
    (match) => {
      const lower = match.toLowerCase();
      if (lower === 'ensuring' || lower === 'guaranteeing') return 'supporting';
      if (lower === 'ensures' || lower === 'guarantees') return 'supports';
      if (lower === 'ensured' || lower === 'guaranteed') return 'supported';
      return 'support';
    },
  );

  text = text.replace(/\bcompliant\b/gi, (match) =>
    match[0] === match[0].toUpperCase() ? 'Traceable' : 'traceable',
  );

  let keptExclamation = false;
  text = text.replace(/!/g, () => {
    if (keptExclamation) return '.';
    keptExclamation = true;
    return '!';
  });

  const lines = text.replace(/[ \t]{2,}/g, ' ').split('\n');
  const cleaned = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    if (
      SUBJECT_RE.test(trimmed) ||
      isGreetingLine(trimmed) ||
      isSignoffLine(trimmed) ||
      isNameLine(trimmed)
    ) {
      return line.replace(/[ \t]+$/, '');
    }

    return line
      .replace(/,[ \t]*,/g, ',')
      .replace(/,[ \t]*$/, '')
      .replace(/^[ \t]*,/, '');
  });

  return cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
