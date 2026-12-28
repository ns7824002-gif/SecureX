// The ONLY file in this project that talks to the Gemini API.
// The API key is read from config (which reads it from backend/.env) and is
// NEVER sent to the Android app or the browser — they only ever see this
// server's JSON responses.
//
// Uses @google/genai, Google's current unified SDK (the older
// @google/generative-ai package is deprecated/EOL and is not used here).

const { GoogleGenAI } = require('@google/genai');
const config = require('../config/config');

let client = null;
function getClient() {
  if (!config.isGeminiConfigured) return null;
  if (!client) client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  return client;
}

const NOTIFICATION_PROMPT = `You are a cybersecurity assistant embedded in a mobile app called SecureX.
Analyze the following notification/message text (which may be in English, Hindi, or Hinglish) for signs of phishing, scams, impersonation, fake account alerts, suspicious links, OTP/payment scams, or social engineering.

Pay special attention to Indian and Hinglish scam patterns:
- UPI collect scams (asking the user to approve a request or enter their UPI PIN to receive money or cashback).
- Fake KYC, PAN, Aadhaar, SIM card, FASTag, or electricity disconnection threats.
- "Digital arrest" or fake police, CBI, Cyber Cell, NCB, customs, or courier seizure threats demanding immediate calls or transfers.
- Urgent Hinglish pressure tactics (e.g., "jaldi", "turant", "abhi", "account band ho jayega", "OTP batao").

Privacy note: Sensitive values have been locally masked as [REDACTED_OTP], [REDACTED_UPI], [REDACTED_PHONE], [REDACTED_ACCOUNT], or [REDACTED_EMAIL]. Treat these placeholders as normal masked user data, not as suspicious indicators on their own—judge the intent of the message around them (for example, a legitimate bank OTP notification vs. someone asking you to share your OTP).

Respond with ONLY valid JSON (no markdown, no code fences, no preamble) in
exactly this shape:
{
  "isSuspicious": boolean,
  "threatType": string,        // one of: "Phishing","Scam","Impersonation","Fake Account Alert","Suspicious Link","OTP/Payment Scam","Social Engineering","None"
  "aiRiskScore": number,       // 0-100, your independent estimate
  "severity": string,          // "Low" | "Medium" | "High" | "Critical"
  "reason": string,            // 1-2 sentences, plain language, for a non-technical user
  "recommendedAction": string  // 1 short actionable sentence
}

Be careful not to overclaim certainty — if it's ambiguous, say so in "reason"
and use a moderate score rather than 0 or 100.

Message to analyze:
"""${'{{TEXT}}'}"""`;

/**
 * @param {string} text - the sanitized notification/message text to analyze
 * @returns {Promise<object|null>} parsed Gemini result, or null if Gemini isn't configured/fails
 */
async function analyzeTextWithGemini(text) {
  const ai = getClient();
  if (!ai) {
    return null; // caller falls back to rule-engine-only result
  }

  try {
    const prompt = NOTIFICATION_PROMPT.replace('{{TEXT}}', text.slice(0, 2000));
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: prompt,
    });
    const raw = response.text.trim();

    // Strip accidental markdown code fences if the model adds them anyway
    const cleaned = raw.replace(/^```json\s*|^```\s*|```$/gm, '').trim();
    const parsed = JSON.parse(cleaned);
    return parsed;
  } catch (err) {
    console.error('[geminiService] Gemini call failed, falling back to rules only:', err.message);
    return null;
  }
}

module.exports = { analyzeTextWithGemini };
