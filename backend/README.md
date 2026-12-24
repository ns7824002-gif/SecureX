# SecureX Backend

Node.js + Express API. This is the only part of the project that ever touches
the Gemini API key.

## Setup

### Which Gemini model, and why
This backend uses **`gemini-3.5-flash-lite`** (set in `backend/src/config/config.js`,
overridable via `GEMINI_MODEL` in `.env`). It was chosen because:
- Google positions Flash-Lite specifically for high-volume classification and
  low-latency tasks — exactly what phishing/scam text analysis is — rather
  than deep multi-step reasoning or agentic workflows.
- It's the cheapest paid tier available ($0.10 / $0.40 per 1M input/output
  tokens) and free-with-rate-limits for development, which matters since this
  gets called per-notification on a phone.
- The Gemini 2.5 line is the stable, proven fallback generation (as opposed to
  the newer, faster-moving Gemini 3.x preview/GA churn), which suits a college
  MVP that needs to keep working reliably without chasing model migrations.
- The old `gemini-1.5-flash` model this project originally used is fully
  retired — all Gemini 1.0/1.5 models now return `404`.
- The SDK used is `@google/genai` (Google's current unified SDK). The older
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

### `POST /api/website/scan`
Body:
```json
{ "url": "example.com" }
```
Fetches the URL (read-only), checks for missing security headers (HSTS, CSP,
X-Frame-Options, etc.), plaintext HTTP, exposed `.env`/`.git` paths, and
server-version leakage. Response:
```json
{
  "findings": [
    { "id": "missing-header-content-security-policy", "category": "Missing Security Header",
      "severity": "High", "message": "..." }
  ],
  "websiteScore": 65,
  "severity": "High",
  "finalUrl": "https://example.com/",
  "statusCode": 403,
  "reachable": true
}
```

### `POST /api/code-scan/scan`
Body (JSON):
```json
{ "code": "const password = \"hardcoded123\";", "filename": "app.js" }
```
Or `multipart/form-data` with a `file` field. Scans for hardcoded secrets, SQL
injection patterns, `eval()`, XSS-prone DOM writes, weak hashes, disabled TLS
verification, and command injection — each finding includes the exact line
number. Response:
```json
{
  "findings": [
    { "id": "hardcoded-secret", "category": "Hardcoded Secret", "severity": "Critical",
      "line": 1, "snippet": "const password = \"hardcoded123\";", "message": "..." }
  ],
  "codeScore": 30,
  "severity": "Medium",
  "filename": "app.js",
  "lineCount": 1
}
```

### `POST /api/github-scan/scan`
Body:
```json
{ "repoUrl": "https://github.com/owner/repo" }
```
Walks a **public** repo's file tree via the GitHub API (no cloning, no auth
token needed — unauthenticated GitHub API allows 60 requests/hour per IP),
skips `node_modules`/build output/vendored code, and runs the same checks as
`/api/code-scan/scan` across every source file (capped at 40 files to stay
fast). Every finding includes which file it's in. Response:
```json
{
  "findings": [
    { "id": "hardcoded-secret", "category": "Hardcoded Secret", "severity": "Critical",
      "file": "src/config.js", "line": 4, "message": "...", "fix": "..." }
  ],
  "repoScore": 45,
  "severity": "Medium",
  "filesScanned": 18,
  "totalFilesInRepo": 42,
  "defaultBranch": "main"
}
```

### `POST /api/dependency-scan/scan`
Body (JSON):
```json
{ "packageJson": "{ \"dependencies\": { \"lodash\": \"4.17.15\" } }" }
```
Or `multipart/form-data` with a `file` field. Checks every dependency against
[OSV.dev](https://osv.dev) (Google's free, open vulnerability database — the
same data source GitHub Dependabot uses). Response:
```json
{
  "findings": [
    { "id": "GHSA-xxxx", "category": "Vulnerable Dependency", "severity": "High",
      "package": "lodash", "installedVersion": "4.17.15",
      "message": "...", "fix": "Upgrade lodash to version 4.17.21 or later. Run: npm install lodash@4.17.21",
      "reference": "https://github.com/advisories/GHSA-xxxx" }
  ],
  "dependencyScore": 20,
  "severity": "Medium",
  "packagesChecked": 12
}
```

## Manual test (no API key needed)

```bash
curl -X POST http://localhost:3000/api/notification/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"URGENT: Share your OTP now or your account will be locked.","appName":"SMS"}'

curl -X POST http://localhost:3000/api/website/scan \
  -H "Content-Type: application/json" \
  -d '{"url":"example.com"}'

curl -X POST http://localhost:3000/api/code-scan/scan \
  -H "Content-Type: application/json" \
  -d '{"code":"var q = \"SELECT * FROM users WHERE id=\" + userId;","filename":"test.js"}'
```

## Developer Portal (served automatically)

This server also serves `../developer-portal` as a static site — so the
website/code scan UI is available at `http://localhost:3000/` with zero
extra setup. See `../developer-portal/README.md` for details.
