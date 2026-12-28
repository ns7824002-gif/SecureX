/**
 * Privacy Redactor (DPDP / PII Masking)
 * Strips sensitive user identifiers before text leaves the device/backend to an LLM.
 */

const REDACTION_PATTERNS = [
  {
    name: 'OTP',
    regex: /\b(?:otp|one[- ]time[- ]password|verification[- ]code|pin)\s*(?:is|:|-)?\s*\d{4,8}\b/gi,
    replacement: '[REDACTED_OTP]'
  },
  {
    name: 'STANDALONE_OTP',
    regex: /\b\d{4,6}\b(?=\s*(?:is your|for|to verify|valid for|otp))/gi,
    replacement: '[REDACTED_OTP]'
  },
  {
    name: 'CARD_OR_ACCOUNT',
    regex: /\b(?:\d[ -]*?){11,18}\b/g,
    replacement: '[REDACTED_ACCOUNT]'
  },
  {
    name: 'UPI_ID',
    regex: /\b[a-zA-Z0-9._-]{2,}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|upi|apl|fbl|icici|sbi|hdfcbank|kotak)\b/gi,
    replacement: '[REDACTED_UPI]'
  },
  {
    name: 'INDIAN_PHONE',
    regex: /(?:\+91[\s-]?)?[6-9]\d{9}\b/g,
    replacement: '[REDACTED_PHONE]'
  },
  {
    name: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]'
  }
];

function redactSensitiveInfo(text = '') {
  if (!text || typeof text !== 'string') {
    return { sanitizedText: '', redactedTypes: [] };
  }

  let sanitizedText = text;
  const redactedSet = new Set();

  for (const pattern of REDACTION_PATTERNS) {
    if (pattern.regex.test(sanitizedText)) {
      redactedSet.add(pattern.name);
      sanitizedText = sanitizedText.replace(pattern.regex, pattern.replacement);
    }
  }

  return {
    sanitizedText,
    redactedTypes: Array.from(redactedSet)
  };
}

module.exports = { redactSensitiveInfo };
