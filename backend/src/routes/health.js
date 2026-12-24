const express = require('express');
const router = express.Router();

const config = require('../config/config');
const { testGeminiConnection } = require('../services/geminiService');

// GET /api/health/gemini-test
// Quick connectivity check: confirms backend/.env has a working GEMINI_API_KEY
// and that the key can actually reach the Gemini API — without running the
// full notification-analysis prompt.
router.get('/gemini-test', async (req, res) => {
  if (!config.isGeminiConfigured) {
    return res.status(200).json({
      geminiConfigured: false,
      ok: false,
      message:
        'No GEMINI_API_KEY found in backend/.env. Add your key there and restart the server, then hit this endpoint again.',
    });
  }

  const result = await testGeminiConnection();

  return res.status(result.ok ? 200 : 502).json({
    geminiConfigured: true,
    model: config.geminiModel,
    ...result,
  });
});

module.exports = router;
