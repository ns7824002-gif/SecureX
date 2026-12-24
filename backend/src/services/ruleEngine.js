// Rule-based checks for common phishing / scam / social-engineering signals.
// This runs BEFORE (and independently of) Gemini, so the app still gives useful
// results even if the AI call fails, is slow, or is rate-limited.
//
// Each rule contributes points toward a 0-100 risk score and tags a threat type.

const RULES = [
  {
    id: 'urgency_language',
    threatType: 'Social Engineering',
    weight: 15,
    pattern: /\b(urgent|immediately|act now|right away|final warning|last chance|within\s?\d+\s?(hours|minutes|hrs))\b/i,
    reason: 'Uses urgency/pressure language, a common social-engineering tactic.',
  },
  {
    id: 'account_suspended',
    threatType: 'Fake Account Alert',
    weight: 20,
    pattern: /\b(account (has been |is )?(suspended|locked|limited|compromised|disabled)|verify your account|unusual (login|activity|sign-?in))\b/i,
    reason: 'Claims your account is suspended/compromised to pressure a quick reaction.',
  },
  {
    id: 'otp_request',
    threatType: 'OTP/Payment Scam',
    weight: 30,
    pattern: /\b(otp|one[- ]?time password|verification code|cvv|pin number)\b.*\b(share|send|enter|provide|tell)\b|\b(share|send|enter|provide|tell).{0,20}\b(otp|code|cvv|pin)\b/i,
    reason: 'Asks the recipient to share an OTP/verification code/CVV — legitimate services never ask for this.',
  },
  {
    id: 'payment_request',
    threatType: 'OTP/Payment Scam',
    weight: 20,
    pattern: /\b(pay(ment)? (now|immediately|pending|failed)|refund (pending|failed)|update.{0,15}(payment|billing) (details|information)|gift card|wire transfer|crypto(currency)?)\b/i,
    reason: 'References an urgent payment, refund, or unusual payment method (gift cards/crypto).',
  },
  {
    id: 'suspicious_link',
    threatType: 'Suspicious Link',
    weight: 20,
    pattern: /(https?:\/\/)?(bit\.ly|tinyurl\.com|t\.co|is\.gd|goo\.gl|[a-z0-9-]+\.(xyz|top|zip|click|country|kim|work|gq|tk))\b/i,
    reason: 'Contains a shortened URL or a domain extension commonly abused for phishing.',
  },
  {
    id: 'raw_ip_link',
    threatType: 'Suspicious Link',
    weight: 25,
    pattern: /https?:\/\/(\d{1,3}\.){3}\d{1,3}/i,
    reason: 'Contains a link pointing to a raw IP address instead of a domain name — a strong phishing signal.',
  },
  {
    id: 'impersonation_keywords',
    threatType: 'Impersonation',
    weight: 15,
    pattern: /\b(official (notice|department|team)|customer support team|security team|billing department)\b/i,
    reason: 'Uses generic "official/support team" phrasing often used to impersonate real organizations.',
  },
  {
    id: 'prize_lottery',
    threatType: 'Scam',
    weight: 25,
    pattern: /\b(you('ve| have) won|congratulations.{0,20}(selected|winner)|claim your (prize|reward|gift))\b/i,
    reason: 'Classic lottery/prize scam phrasing.',
  },
  {
    id: 'mismatched_sender_bank',
    threatType: 'Impersonation',
    weight: 10,
    pattern: /\b(bank|paypal|amazon|netflix|apple id|microsoft)\b.{0,40}\b(link|click|verify|update)\b/i,
    reason: 'References a well-known brand alongside a request to click/verify — check the sender carefully.',
  },
];

/**
 * Runs all rules against a message and returns matched rules + a partial risk score.
 * @param {string} text
 * @returns {{ matches: Array<{id:string, threatType:string, weight:number, reason:string}>, ruleScore: number }}
 */
function analyzeWithRules(text) {
  if (!text || typeof text !== 'string') {
    return { matches: [], ruleScore: 0 };
  }

  const matches = RULES.filter((rule) => rule.pattern.test(text)).map((rule) => ({
    id: rule.id,
    threatType: rule.threatType,
    weight: rule.weight,
    reason: rule.reason,
  }));

  // Cap the rule-only contribution at 70 so Gemini's judgment can still move the
  // needle; rules alone shouldn't be able to declare "100% certain scam".
  const ruleScore = Math.min(
    70,
    matches.reduce((sum, m) => sum + m.weight, 0)
  );

  return { matches, ruleScore };
}

module.exports = { analyzeWithRules, RULES };
