const express = require('express');
const multer = require('multer');
const router = express.Router();

const { scanDependencies } = require('../services/dependencyScanner');
const { severityFromScore } = require('../services/riskScorer');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 512 * 1024 } });

// POST /api/dependency-scan/scan
// Either JSON body { "packageJson": "...raw text..." } or multipart "file" upload
router.post('/scan', upload.single('file'), async (req, res) => {
  const content = req.file ? req.file.buffer.toString('utf-8') : req.body?.packageJson;

  if (!content || typeof content !== 'string' || content.trim().length === 0) {
    return res.status(400).json({ error: 'Provide the contents of package.json via JSON field "packageJson" or a file upload.' });
  }

  try {
    const result = await scanDependencies(content);
    return res.json({
      ...result,
      severity: severityFromScore(result.dependencyScore),
      scannedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[dependency-scan route] Error:', err.message);
    return res.status(400).json({ error: err.message || 'Failed to check dependencies.' });
  }
});

module.exports = router;
