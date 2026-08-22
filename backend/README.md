# SecureX Backend

Node.js + Express API. This is the only part of the project that ever touches
the Gemini API key.

## Setup

### Which Gemini model, and why
This backend uses **`gemini-3.5-flash-lite`** (set in `backend/src/config/config.js`,
overridable via `GEMINI_MODEL` in `.env`). It was chosen because:
- It's a Flash-Lite model — Google's tier specifically built for high-volume
  classification and low-latency tasks — exactly what phishing/scam text
  analysis is, rather than deep multi-step reasoning or agentic workflows.
- As of August 2026 it's **generally available (GA)**, i.e. stable and
  production-ready — not a preview model that could change or vanish. Google
  released it (alongside Gemini 3.6 Flash) specifically to move stable
  workloads off the 2.5 generation.
- It's still in the cheap/cost-efficient tier appropriate for a per-notification
  call on a phone.

**Migration history (so you know why the model name has changed twice):**
1. Originally `gemini-1.5-flash` → retired, all 1.5 models return `404`.
2. Then `gemini-2.5-flash-lite` → also retired/unavailable (confirmed by your
   local `404` on `/api/health/gemini-test`).
3. Now `gemini-3.5-flash-lite` → current GA stable model as of this writing.

Google deprecates/retires Gemini models fairly often. If this endpoint ever
404s again, check https://ai.google.dev/gemini-api/docs/models for the current
GA Flash-Lite model name and update `GEMINI_MODEL` in `backend/.env` (no code
change needed — you don't have to touch `config.js` for a model swap, `.env`
overrides the default).

The SDK used is `@google/genai` (Google's current unified SDK). The older
`@google/generative-ai` package is deprecated and is not used anywhere in
this project.

```bash
cd backend
npm install
cp .env.example .env
```

Then open `backend/.env` in VS Code and paste your real Gemini key in:

```
GEMINI_API_KEY=your_real_key_here
```

**That file — `backend/.env` — is the ONLY place the key ever goes.** It is
listed in the root `.gitignore`, so `git status` will never show it and it can
never be accidentally pushed to GitHub.

## Run

```bash
npm start
```

You should see:
```
SecureX backend running on http://localhost:3000
✔ Gemini API key detected — AI analysis is ACTIVE
```

If you haven't added a key yet, it still runs fine in **rules-only mode**:
```
⚠ No Gemini API key found — running in RULES-ONLY mode (this is fine for now)
```

## Endpoints (Day 1)

### `GET /health`
Quick check that the server is alive and whether Gemini is configured.

### `GET /api/health/gemini-test`
Quick standalone check that your Gemini key actually works, separate from the
full analysis logic. Use this first whenever you add/change your key.

- No key in `.env` yet → `200` with `{ "ok": false, "geminiConfigured": false, "message": "..." }`
- Key present but invalid/blocked → `502` with `{ "ok": false, "geminiConfigured": true, "message": "Gemini call failed: ..." }`
- Key valid → `200` with `{ "ok": true, "geminiConfigured": true, "latencyMs": <number>, "message": "Gemini responded successfully..." }`

```bash
curl http://localhost:3000/api/health/gemini-test
```

### `POST /api/notification/analyze`
Body:
```json
{ "text": "message content to analyze", "appName": "SMS" }
```
Response:
```json
{
  "isSuspicious": true,
  "threatType": "OTP/Payment Scam",
  "riskScore": 65,
  "severity": "High",
  "reason": "...",
  "recommendedAction": "...",
  "engine": "gemini+rules",
  "matchedRules": ["urgency_language", "otp_request"]
}
```

## Manual test (no API key needed)

```bash
curl -X POST http://localhost:3000/api/notification/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"URGENT: Share your OTP now or your account will be locked.","appName":"SMS"}'
```

## What's NOT built yet (coming Days 3-4)
- `/api/website` — Developer Portal URL scanning
- `/api/code-scan` — ZIP upload static analysis
