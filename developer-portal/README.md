# SecureX — Developer Portal

A plain HTML/CSS/JS site (no framework, no build step) — this **is** the
"other link" that Developer Mode in the Android app opens in the browser.

It calls four backend endpoints:
- `POST /api/website/scan` — checks a URL for missing security headers,
  exposed `.env`/`.git` files, plaintext HTTP, and server version leaks.
- `POST /api/code-scan/scan` — checks pasted/uploaded source code for
  hardcoded secrets, SQL injection patterns, XSS-prone code, weak crypto,
  and a few other common issues — with exact line numbers.
- `POST /api/github-scan/scan` — walks an entire **public** GitHub repo file
  by file (via the GitHub API, no cloning) and runs the same code checks
  across every source file, tagging each finding with its file path.
- `POST /api/dependency-scan/scan` — checks every package in a `package.json`
  against [OSV.dev](https://osv.dev) (the same vulnerability database
  GitHub Dependabot uses) and tells you the exact version to upgrade to.

Every finding from every scan type includes a **"fix"** field — a concrete,
actionable next step (not just "this is bad"), so nobody has to go research
the vulnerability separately.

Other features:
- **Scan history** — your last 25 scans are saved in your browser
  (`localStorage`, never sent to the server) and revisitable from the
  History tab.
- **Export PDF** — every result set can be exported as a shareable PDF
  report (client-side, via jsPDF — no server round-trip).

## Running it

The backend serves this folder automatically — you don't need a separate
web server. With the backend running (`cd backend && npm start`), just open:

```
http://localhost:3000/
```

That's it. On the Android emulator, the app's "Open Developer Portal" button
opens `http://10.0.2.2:3000/` by default, which resolves to this same page.

## Deploying separately (optional)

If you'd rather host this as a static site (Netlify, GitHub Pages, Vercel)
instead of letting the backend serve it:
1. Deploy `developer-portal/` as a static site.
2. Open `js/app.js` and change `const API_BASE = ''` to your deployed
   backend's URL, e.g. `const API_BASE = 'https://securex-backend.onrender.com'`.
3. Make sure that backend URL is listed in `backend/.env`'s `ALLOWED_ORIGINS`
   so CORS doesn't block requests from the portal's domain.

## Files

```
developer-portal/
├── index.html      Page structure, tabs for Website / Code scanning
├── css/style.css    Dark theme styling
└── js/app.js        Fetch calls to the backend, renders findings by severity
```
