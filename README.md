# SecureX — Intelligent Cyber Threat Detection and Risk Analysis

A college MVP with two consumers of one shared backend:

1. **Android App (User Mode)** — monitors notifications the user grants access to,
   and analyzes suspicious messages for phishing/scam/social-engineering patterns.
2. **Developer Portal (Web)** — lets a developer submit a URL or a source-code ZIP
   and get back a vulnerability report (SQLi, XSS, hardcoded secrets, etc).

Both talk to one **Node.js backend**, which is the *only* place the Gemini API key
lives. Neither the Android app nor the browser ever sees the key.

```
                ┌────────────────────┐
                │   Gemini API       │
                └─────────▲──────────┘
                          │ (key stays here)
                ┌─────────┴──────────┐
                │   Backend (Node)   │
                │  /api/notification │
                │  /api/website      │
                │  /api/code-scan    │
                └───▲────────────▲───┘
                    │            │
        ┌───────────┘            └───────────┐
┌───────┴────────┐                  ┌─────────┴─────────┐
│  Android App    │                  │  Developer Portal  │
│  (User Mode)    │                  │  (browser, opened  │
│  Kotlin         │                  │   from Dev Mode)   │
└─────────────────┘                  └────────────────────┘
```

## Folder layout

```
SecureX/
├── backend/            # Node.js + Express API, Gemini integration, rule engine
│   └── src/
│       ├── routes/       # /api/notification, /api/website, /api/code-scan
│       ├── services/     # geminiService, ruleEngine, riskScorer, codeScanner
│       ├── middleware/   # upload limits, error handling, validation
│       ├── utils/
│       └── config/
├── developer-portal/   # Plain HTML/CSS/JS site opened from the app's Developer Mode
├── android-app/        # Kotlin Android Studio project — SecureX app
└── docs/               # Architecture notes, permission justifications, API docs
```

## Build plan (4-day MVP, incremental)

| Day | Milestone | Status |
|---|---|---|
| 1 | Backend skeleton + Gemini connectivity test + rule-based analyzer for text | ✅ done |
| 2 | Android app: Home screen (User/Developer mode), notification listener, permission flow, results UI | ✅ done |
| 3 | Developer Portal: URL scan + code scan → backend website/code scanners (headers, exposed files, SQLi/XSS/secrets) | ✅ done |
| 4 | Polish: deploy backend, real-device testing, signed APK, project report | ⏳ pending |

## Honesty / scope guardrails (by design)
- The app **never** claims access to other apps' private data — only notification
  **text content** exposed via Android's `NotificationListenerService` API, and only
  after the user explicitly grants that permission.
- The app **never** guarantees detection of every scam — results always show a
  risk score + confidence framing, not a binary "safe/unsafe" guarantee.
- The Developer Portal **never executes** uploaded code — it performs **static**
  pattern/AST-based analysis only.
- Gemini API key lives only in `backend/.env` (git-ignored), read via `process.env`.

## Getting started
See `backend/README.md` and `android-app/README.md` (added as each part is built).
