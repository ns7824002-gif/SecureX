const express = require('express');
const router = express.Router();

const { analyzeWithRules } = require('../services/ruleEngine');
const { analyzeTextWithGemini } = require('../services/geminiService');
const { computeFinalResult } = require('../services/riskScorer');
const { redactSensitiveInfo } = require('../services/privacyRedactor');

router.post('/analyze', async (req, res) => {
  const {
    text,
    appName,
    isKnownContact = false,
    mode = 'hybrid'
  } = req.body || {};

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return res.status(400).json({ error: 'Field "text" (string) is required.' });
  }
  if (text.length > 5000) {
    return res.status(400).json({ error: 'Text too long (max 5000 characters).' });
  }

  const normalizedMode = ['hybrid', 'rules', 'gemini'].includes(mode) ? mode : 'hybrid';
  const startTime = Date.now();

  try {
    const ruleResult =
      normalizedMode === 'gemini' ? { matches: [], ruleScore: 0 } : analyzeWithRules(text);

    const { sanitizedText, redactedTypes } = redactSensitiveInfo(text);

    const geminiResult =
      normalizedMode === 'rules' ? null : await analyzeTextWithGemini(sanitizedText);

    const finalResult = computeFinalResult(ruleResult, geminiResult, {
      isKnownContact: Boolean(isKnownContact),
      mode: normalizedMode
    });

    const latencyMs = Date.now() - startTime;

    return res.json({
      ...finalResult,
      analyzedApp: appName || 'unknown',
      privacy: {
        piiRedacted: redactedTypes.length > 0,
        redactedTypes
      },
      latencyMs,
      analyzedAt: new Date().toISOString()
    });
  } catch (err) {
    console.error('[notification route] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal error while analyzing message.' });
  }
});

module.exports = router;
