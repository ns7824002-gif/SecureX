/**
 * Deterministic Heuristic Rule Engine
 * Fast, zero-latency pattern matching for phishing, OTP/payment scams,
 * Indian UPI/KYC/Digital Arrest fraud, and Hinglish social engineering.
 */

const RULES = [
  {
    id: 'urgent_account_threat',
    threatType: 'Phishing',
    weight: 25,
    pattern: /\b(account|wallet|card|netbanking)\b.{0,30}\b(suspend(ed)?|block(ed)?|compromis(ed)?|deactivat(ed)?|terminat(ed)?|frozen|restricted)\b/i,
    reason: 'Claims your account is suspended or blocked to pressure a quick reaction.'
  },
  {
    id: 'otp_request',
    threatType: 'OTP/Payment Scam',
    weight: 35,
    pattern: /\b(otp|one[- ]?time password|verification code|cvv|pin number|upi pin)\b.{0,25}\b(share|send|enter|provide|tell|forward|batao|bhejo)\b|\b(share|send|enter|provide|tell|batao|bhejo)\b.{0,25}\b(otp|code|cvv|pin)\b/i,
    reason: 'Asks you to share an OTP, PIN, or CVV — legitimate services never ask for this.'
  },
  {
    id: 'payment_request',
    threatType: 'OTP/Payment Scam',
    weight: 25,
    pattern: /\b(pay(ment)?|transfer|send)\s+(now|immediately|urgent(ly)?|fast)\b|\b(pending|failed)\s+(payment|refund|transaction)\b|\b(gift card|wire transfer|crypto(currency)?)\b/i,
    reason: 'References an urgent payment, refund, or unusual payment method.'
  },
  {
    id: 'upi_collect_scam',
    threatType: 'OTP/Payment Scam',
    weight: 35,
    pattern: /\b(upi|gpay|phonepe|paytm|bhim)\b.{0,35}\b(collect|request|approve|enter pin|pin dalo|receive money|cashback|qr code scan)\b/i,
    reason: 'Asks you to approve a UPI collect request or enter your PIN to receive money — PIN is only needed to send money.'
  },
  {
    id: 'fake_kyc_block',
    threatType: 'Phishing',
    weight: 30,
    pattern: /\b(kyc|pan card|aadhaar|aadhar|fastag|electricity bill|power supply|sim card)\b.{0,35}\b(update|expir(e|ed|ing)|suspend|disconnect|block|incomplete|pending)\b/i,
    reason: 'Uses fake KYC, PAN/Aadhaar, or utility disconnection threats common in Indian phishing scams.'
  },
  {
    id: 'digital_arrest_scam',
    threatType: 'Impersonation',
    weight: 40,
    pattern: /\b(digital arrest|cbi|cyber cell|ncb|ed|enforcement directorate|customs|fedex|courier seized|arrest warrant|money laundering|trai)\b.{0,40}\b(case|parcel|drugs|illegal|video call|skype|whatsapp call|verify|fine|pay)\b/i,
    reason: 'Impersonates police, customs, CBI, or Cyber Cell with legal/arrest threats — Indian law enforcement never conducts "digital arrests".'
  },
  {
    id: 'hinglish_urgency_scam',
    threatType: 'Social Engineering',
    weight: 25,
    pattern: /\b(jaldi|turant|abhi ke abhi|aaj hi)\b.{0,30}\b(paisa|paise|rupay|rs|upi|link|click|update|block|band ho jayega|verify)\b|\b(account|sim|number)\s+(band|block)\s+ho\s+jayega\b/i,
    reason: 'Uses urgent Hinglish pressure tactics to rush you into clicking a link or sending money.'
  },
  {
    id: 'suspicious_link',
    threatType: 'Suspicious Link',
    weight: 25,
    pattern: /(https?:\/\/[^\s]+|bit\.ly\/|tinyurl\.com\/|t\.co\/|is\.gd\/|cutt\.ly\/|rb\.gy\/|\b[a-z0-9-]+\.(xyz|top|click|loan|win|gq|tk|ml|cf|buzz|icu)\b)/i,
    reason: 'Contains a shortened or high-risk domain link.'
  },
  {
    id: 'prize_lottery_bait',
    threatType: 'Scam',
    weight: 25,
    pattern: /\b(congratulations|you (have )?won|lucky winner|lottery|jackpot|claim your (prize|reward|bonus|gift)|kbc winner)\b/i,
    reason: 'Promises an unexpected prize, lottery, or reward.'
  },
  {
    id: 'impersonation_authority',
    threatType: 'Impersonation',
    weight: 20,
    pattern: /\b(rbi|reserve bank|income tax|it department|sbi|hdfc|icici|axis bank|amazon|flipkart|hr department|ceo|boss)\b.{0,35}\b(urgent|verify|click|refund|tax|penalty|gift card|confidential)\b/i,
    reason: 'Claims to be a bank, government agency, or authority figure demanding urgent action.'
  }
];

function analyzeWithRules(text = '') {
  if (!text || typeof text !== 'string') {
    return { matches: [], ruleScore: 0 };
  }

  const matches = [];
  let rawScore = 0;

  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      matches.push({
        id: rule.id,
        threatType: rule.threatType,
        weight: rule.weight,
        reason: rule.reason
      });
      rawScore += rule.weight;
    }
  }

  const ruleScore = Math.min(100, rawScore);
  return { matches, ruleScore };
}

module.exports = { analyzeWithRules, RULES };
