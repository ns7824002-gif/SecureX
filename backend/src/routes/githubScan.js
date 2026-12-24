const express = require('express');
const router = express.Router();

const { scanGithubRepo } = require('../services/githubScanner');
const { severityFromScore } = require('../services/riskScorer');

// POST /api/github-scan/scan
// Body: { "repoUrl": "https://github.com/owner/repo" }
router.post('/scan', async (req, res) => {
  const { repoUrl } = req.body || {};
  if (!repoUrl || typeof repoUrl !== 'string') {
    return res.status(400).json({ error: 'Field "repoUrl" (string) is required, e.g. https://github.com/owner/repo' });
  }

  try {
    const result = await scanGithubRepo(repoUrl);
    return res.json({
      ...result,
      severity: severityFromScore(result.repoScore),
      scannedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[github-scan route] Error:', err.message);
    return res.status(400).json({ error: err.message || 'Failed to scan repository.' });
  }
});

module.exports = router;
