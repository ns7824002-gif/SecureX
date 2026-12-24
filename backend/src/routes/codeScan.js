const express = require('express');
const multer = require('multer');
const router = express.Router();

const { scanCode } = require('../services/codeScanner');
const { severityFromScore } = require('../services/riskScorer');

// In-memory storage: we only need the file contents momentarily to scan them,
// we never write uploaded code to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 512 * 1024 }, // 512KB is plenty for a pasted file
});

// POST /api/code-scan/scan
// Either:
//   - JSON body: { "code": "...", "filename": "optional.js" }
//   - multipart/form-data with a "file" field (for actual file uploads)
router.post('/scan', upload.single('file'), async (req, res) => {
  let code;
  let filename = 'pasted-code';

  if (req.file) {
    code = req.file.buffer.toString('utf-8');
    filename = req.file.originalname;
  } else {
    code = req.body?.code;
    filename = req.body?.filename || filename;
  }

  if (!code || typeof code !== 'string' || code.trim().length === 0) {
    return res.status(400).json({ error: 'Provide code via JSON field "code" or a multipart "file" upload.' });
  }
  if (code.length > 200000) {
    return res.status(400).json({ error: 'Code too large (max ~200KB). Scan one file at a time.' });
  }

  try {
    const result = scanCode(code);
    return res.json({
      ...result,
      severity: severityFromScore(result.codeScore),
      filename,
      lineCount: code.split('\n').length,
      scannedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[code-scan route] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal error while scanning code.' });
  }
});

module.exports = router;
