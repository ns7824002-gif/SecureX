const express = require('express');
const router = express.Router();

const { analyzeWithRules } = require('../services/ruleEngine');
const { analyzeTextWithGemini } = require('../services/geminiService');
const { computeFinalResult } = require('../services/riskScorer');

// POST /api/notification/analyze
// Body: { "text": "...", "appName": "optional, e.g. 'SMS' or 'WhatsApp'" }
router.post('/analyze', async (req, res) => {
  const { text, appName } = req.body || {};

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return res.status(400).json({ error: 'Field "text" (string) is required.' });
  }
  if (text.length > 5000) {
    return res.status(400).json({ error: 'Text too long (max 5000 characters).' });
  }

  try {
    const ruleResult = analyzeWithRules(text);
    const geminiResult = await analyzeTextWithGemini(text);
    const finalResult = computeFinalResult(ruleResult, geminiResult);

    return res.json({
      ...finalResult,
      analyzedApp: appName || 'unknown',
      analyzedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[notification route] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal error while analyzing message.' });
  }
});

module.exports = router;
