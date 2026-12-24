const express = require('express');
const router = express.Router();

const { scanWebsite } = require('../services/websiteScanner');
const { severityFromScore } = require('../services/riskScorer');

// POST /api/website/scan
// Body: { "url": "https://example.com" }
router.post('/scan', async (req, res) => {
  const { url } = req.body || {};

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Field "url" (string) is required.' });
  }

  let normalizedUrl = url.trim();
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`; // default to https if scheme omitted
  }

  try {
    new URL(normalizedUrl); // throws if malformed
  } catch {
    return res.status(400).json({ error: 'That doesn\'t look like a valid URL.' });
  }

  try {
    const result = await scanWebsite(normalizedUrl);
    return res.json({
      ...result,
      severity: severityFromScore(result.websiteScore),
      scannedUrl: normalizedUrl,
      scannedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[website route] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal error while scanning website.' });
  }
});

module.exports = router;
