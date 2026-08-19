const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const config = require('./config/config');
const notificationRoutes = require('./routes/notification');
const healthRoutes = require('./routes/health');

// Catch anything that would otherwise silently crash the process, and log it
// loudly so failures are debuggable instead of invisible.
process.on('unhandledRejection', (reason) => {
  console.error('[server] UNHANDLED REJECTION:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[server] UNCAUGHT EXCEPTION:', err);
});

const app = express();

// --- Security basics ---
app.use(express.json({ limit: '1mb' }));
app.use(
  cors({
    origin: config.allowedOrigins,
  })
);
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 30, // 30 requests/minute/IP - generous for a college MVP, prevents abuse
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// --- Health check (useful for testing the server is alive) ---
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: config.isGeminiConfigured,
    time: new Date().toISOString(),
  });
});

// --- Routes ---
app.use('/api/health', healthRoutes);
app.use('/api/notification', notificationRoutes);
// app.use('/api/website', websiteRoutes);     // added on Day 3
// app.use('/api/code-scan', codeScanRoutes);  // added on Day 3

// --- 404 handler ---
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// --- Central error handler ---
app.use((err, req, res, next) => {
  console.error('[server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(config.port, () => {
  console.log(`SecureX backend running on http://localhost:${config.port}`);
  console.log(
    config.isGeminiConfigured
      ? '✔ Gemini API key detected — AI analysis is ACTIVE'
      : '⚠ No Gemini API key found — running in RULES-ONLY mode (this is fine for now)'
  );
});
