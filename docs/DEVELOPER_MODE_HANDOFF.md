# SecureX Developer Mode: Handoff

Written for Nargis, who now owns Developer Mode. This covers what exists, how to run it, what is verified, what is missing, and the rules that keep us from breaking each other's work.

## 1. What Developer Mode is

A web portal (plain HTML/CSS/JS, no framework) served by the same Node.js backend as User Mode. The Android app's "Open Developer Portal" button just opens this website in the phone browser.

```
Android app (User Mode)  ->  Node backend (backend/)  <-  Developer Portal (developer-portal/)
                                  |
                      Gemini API (User Mode only)
                      OSV.dev, GitHub API (Developer Mode)
```

Developer Mode does **not** use Gemini. All its checks are deterministic: pattern matching, real HTTP requests, and lookups in the OSV.dev vulnerability database. The same input gives the same result every time, and that is worth saying in the paper.

## 2. File map

```
backend/src/
  server.js                      shared; mounts all routes and serves developer-portal/
  routes/website.js              POST /api/website/scan
  routes/codeScan.js             POST /api/code-scan/scan
  routes/githubScan.js           POST /api/github-scan/scan
  routes/dependencyScan.js       POST /api/dependency-scan/scan
  services/websiteScanner.js     headers, HTTPS, exposed paths, server leak
  services/codeScanner.js        12 regex patterns, each with a "fix" text
  services/githubScanner.js      walks a public repo through the GitHub API
  services/dependencyScanner.js  package.json checked against OSV.dev
  services/riskScorer.js         shared; severityFromScore() is used by all scans
developer-portal/
  index.html, css/style.css, js/app.js   5 tabs: Website, Code, GitHub Repo, Dependencies, History
```

## 3. Endpoints

Every scan returns `findings[]`, a numeric score (0-100), a `severity` label, and a `scannedAt` timestamp.

| Endpoint | Body | What it checks |
|---|---|---|
| `POST /api/website/scan` | `{ "url": "example.com" }` | HTTPS use, 5 security headers, `/.env`, `/.git/*`, backup files, Server header version leak |
| `POST /api/code-scan/scan` | `{ "code": "...", "filename": "app.js" }` or multipart `file` | Hardcoded secrets, AWS keys, private keys, SQL string-building, eval, innerHTML, document.write, disabled TLS, MD5/SHA1, command injection, http:// URLs, wildcard CORS |
| `POST /api/github-scan/scan` | `{ "repoUrl": "https://github.com/owner/repo" }` | Same code checks over up to 40 source files, each finding tagged with file and line |
| `POST /api/dependency-scan/scan` | `{ "packageJson": "<file text>" }` | Every npm dependency against OSV.dev, with the fixed version |

Each finding has: `severity`, `category`, `message`, `fix`, plus `file`/`line`/`snippet` for code findings, or `package`/`installedVersion`/`reference` for dependency findings.

The portal also does scan history (browser localStorage only) and PDF export (jsPDF, client side).

## 4. Running it

Needs Node 18 or newer (the scanners use the built-in `fetch`).

```
cd backend
npm install
copy .env.example .env      (then put your own Gemini key in .env)
npm start
```

Open http://localhost:3000/. On Windows PowerShell, if `npm` is blocked, use `npm.cmd start`.

## 5. What is verified, and what is not

Verified by running it:
- GitHub Repo scan on `expressjs/cors`: 13 of 17 files scanned, findings with file and line, fix shown.
- Dependency scan with lodash 4.17.15 and express 4.17.1: real GHSA advisories, fix versions and reference links shown.
- History tab saves and lists both scans.
- Code scan with a planted password, SQL concatenation and eval: all three caught with correct line numbers.
- Website scan on example.com and github.com (server-side test).

**Not yet verified:**
- The mobile layout (a media query exists in `style.css` but nobody has looked at it in a phone-size view).
- PDF export on a long report.
- Any measurement of accuracy. We have no false-positive or false-negative numbers yet.

## 6. Known limits (be honest about these in the paper)

- Code scanning is regex matching, not code-structure analysis. It cannot find anything outside its 12 patterns, and it will raise false positives, for example in test files.
- It is not a zero-day detector. OSV.dev only knows about published vulnerabilities.
- Dependency scanning covers npm only (`package.json`). There is no `requirements.txt` or PyPI support.
- The GitHub scan uses the unauthenticated GitHub API: 60 requests per hour per IP, public repos only, 40 files maximum.
- Scores are simple weighted sums of severity, and the weights are not calibrated against anything.

## 7. Work for you (suggested order)

**A. Security hardening. Do this before any public deployment.**
1. **SSRF protection.** The website and GitHub scanners fetch whatever URL the user supplies. Block localhost, private ranges (10.x, 172.16-31.x, 192.168.x, 169.254.x) and non-http(s) schemes. Resolve the hostname first and check the resulting IP.
2. **Ownership check** for website scans (DNS TXT record or a file on the site), so people cannot scan sites they do not own.
3. **Auth or an API key** on the backend. Today only a per-IP rate limit exists, so anyone with the URL can call it.
4. A `GITHUB_TOKEN` environment variable to raise the GitHub limit from 60 to 5000 requests per hour.

**B. Make it stronger**
5. PyPI support (`requirements.txt`) in the dependency scanner.
6. More code patterns (insecure deserialization, path traversal, weak random, JWT with `alg: none`), and ignore test and example folders.
7. Severity filter, sort options, and compare two scans of the same target.
8. Check the portal on a real phone through the app, and fix anything that looks cramped.

**C. Evaluation (needed for the paper)**
9. Scan deliberately vulnerable projects (OWASP Juice Shop, NodeGoat) whose flaws are documented. Record true positives, false positives and misses.
10. Run the same projects through Semgrep and `npm audit` and compare.

## 8. Rules for working together

1. **Never commit `.env`.** It is in `.gitignore`. Each of us uses our own Gemini key, and nobody shares keys in chats or in the repo. The repo is public.
2. **Developer Mode is yours, User Mode is mine.** Do not edit `android-app/`, `notification.js`, `geminiService.js` or `ruleEngine.js` without telling me. I will not touch the four scanner services or `developer-portal/`.
3. **`server.js` and `riskScorer.js` are shared.** Message the other person before changing them. `severityFromScore()` is used by both modes.
4. **Do not change the response shape of an endpoint** without telling me. The Android app and the portal both depend on field names such as `riskScore`, `severity` and `findings`.
5. **Commit small and often, and pull before you push.** Use `git pull origin main` first. If Git reports a conflict, stop and message me. Do not pick "ours" or "theirs" at random.
6. The Android app opens the portal at `http://10.0.2.2:3000` in the emulator. On a real phone, set your PC's LAN IP in the app's Settings.
7. Do not scan sites or repos you do not own or have permission to test.
