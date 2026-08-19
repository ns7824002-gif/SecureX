// Central place that reads environment variables.
// Nothing else in the codebase should call process.env directly for secrets —
// always import from here so there's exactly ONE place the key is read.

require('dotenv').config();

const config = {
  port: process.env.PORT || 3000,
  geminiApiKey: process.env.GEMINI_API_KEY || null,
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim()),
  isGeminiConfigured: Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
  ),
};

module.exports = config;
