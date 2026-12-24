// Live vulnerability checks for a website URL.
// Uses Node's built-in fetch (Node 18+) — no extra HTTP client dependency.
// Everything here is a NON-INTRUSIVE, read-only check (fetching public pages
// and well-known paths) — nothing that could be considered an attack, so
// it's safe to run against sites the user has permission to test.
// Every finding includes a "fix" field — the exact config/header to add —
// so nobody has to go look it up separately.

const SECURITY_HEADERS = [
  {
    header: 'strict-transport-security',
    severity: 'High',
    message: 'Missing Strict-Transport-Security (HSTS). Without it, browsers may allow the site to be loaded over plain HTTP, exposing users to downgrade attacks.',
    fix: 'Add this response header from your server: Strict-Transport-Security: max-age=31536000; includeSubDomains. In Express: app.use(helmet.hsts({ maxAge: 31536000 })) (npm install helmet).',
  },
  {
    header: 'content-security-policy',
    severity: 'High',
    message: 'Missing Content-Security-Policy (CSP). CSP is one of the strongest defenses against XSS — without it, any injected script runs with no restriction.',
    fix: 'Add a CSP header, starting strict and loosening as needed: Content-Security-Policy: default-src \'self\'. In Express with helmet: app.use(helmet.contentSecurityPolicy({ directives: { defaultSrc: ["\'self\'"] } })).',
  },
  {
    header: 'x-frame-options',
    severity: 'Medium',
    message: 'Missing X-Frame-Options (or a CSP frame-ancestors directive). The site can be embedded in an iframe on another domain, enabling clickjacking attacks.',
    fix: 'Add header: X-Frame-Options: DENY (or SAMEORIGIN if you need same-site framing). In Express with helmet: app.use(helmet.frameguard({ action: "deny" })).',
  },
  {
    header: 'x-content-type-options',
    severity: 'Medium',
    message: 'Missing X-Content-Type-Options: nosniff. Browsers may MIME-sniff responses, which can turn an upload endpoint into an XSS vector.',
    fix: 'Add header: X-Content-Type-Options: nosniff. In Express with helmet: app.use(helmet.noSniff()) — or just app.use(helmet()) to get this and most of the others at once.',
  },
  {
    header: 'referrer-policy',
    severity: 'Low',
    message: 'Missing Referrer-Policy. The full URL (which may contain sensitive query params) can leak to third-party sites via the Referer header.',
    fix: 'Add header: Referrer-Policy: strict-origin-when-cross-origin. In Express with helmet: app.use(helmet.referrerPolicy({ policy: "strict-origin-when-cross-origin" })).',
  },
];

// Common paths that should never be publicly reachable on a production site.
const SENSITIVE_PATHS = [
  { path: '/.env', severity: 'Critical', message: 'A .env file is publicly accessible. This file typically contains database credentials and API keys.', fix: 'Immediately rotate every secret in that .env file — treat it as compromised. Then block dotfile access at the web-server level (Nginx: location ~ /\\. { deny all; }) and make sure .env is never placed inside your public/static folder.' },
  { path: '/.git/config', severity: 'Critical', message: 'The .git directory is publicly exposed, which can let an attacker reconstruct your entire source code history, including any secrets ever committed.', fix: 'Block access to /.git/ at the web-server level (Nginx: location ~ /\\.git { deny all; }), or better, make sure your deploy process only ships the built app, not the .git folder, to the public web root.' },
  { path: '/.git/HEAD', severity: 'Critical', message: 'The .git directory is publicly exposed (HEAD file readable).', fix: 'Same fix as above — block /.git/ entirely at the web-server level and exclude it from your deployment artifact.' },
  { path: '/wp-config.php.bak', severity: 'High', message: 'A backup config file is publicly reachable and may contain database credentials in plaintext.', fix: 'Delete backup files (*.bak, *.old, *.swp) from the public web root, or move them outside of it entirely. Never leave editor/backup files in a deployed directory.' },
  { path: '/.well-known/security.txt', severity: 'Info', message: 'security.txt found — this is good practice, not a vulnerability (listed for completeness).', fix: null },
];

function severityWeight(sev) {
  return { Critical: 30, High: 20, Medium: 10, Low: 5, Info: 0 }[sev] || 0;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {string} targetUrl
 * @returns {Promise<{findings: Array, websiteScore: number, finalUrl: string, statusCode: number}>}
 */
async function scanWebsite(targetUrl) {
  const findings = [];
  let mainResponse;

  try {
    mainResponse = await fetchWithTimeout(targetUrl, { method: 'GET' });
  } catch (err) {
    return {
      findings: [
        {
          id: 'unreachable',
          category: 'Connectivity',
          severity: 'Info',
          message: `Could not reach ${targetUrl}: ${err.message}. Check the URL is correct and publicly reachable.`,
          fix: null,
        },
      ],
      websiteScore: 0,
      finalUrl: targetUrl,
      statusCode: null,
      reachable: false,
    };
  }

  const finalUrl = mainResponse.url || targetUrl;
  const headers = mainResponse.headers;

  if (finalUrl.startsWith('http://')) {
    findings.push({
      id: 'no-https',
      category: 'Insecure Transport',
      severity: 'Critical',
      message: 'The site is served over plain HTTP, not HTTPS. All traffic (including logins) can be intercepted or modified in transit.',
      fix: 'Get a free TLS certificate (Let\'s Encrypt / Certbot, or your host\'s built-in HTTPS option), configure your server to serve on 443, and redirect all HTTP traffic to HTTPS with a 301 redirect.',
    });
  }

  for (const check of SECURITY_HEADERS) {
    if (!headers.get(check.header)) {
      findings.push({
        id: `missing-header-${check.header}`,
        category: 'Missing Security Header',
        severity: check.severity,
        message: check.message,
        fix: check.fix,
      });
    }
  }

  const serverHeader = headers.get('server');
  if (serverHeader && /\d/.test(serverHeader)) {
    findings.push({
      id: 'server-version-leak',
      category: 'Information Disclosure',
      severity: 'Low',
      message: `The Server header reveals version info ("${serverHeader}"). Attackers can match this against known CVEs for that exact version.`,
      fix: 'Suppress or genericize the Server header. Nginx: server_tokens off; — Express: app.disable("x-powered-by") and remove/override the Server header via helmet.hidePoweredBy().',
    });
  }

  const base = new URL(finalUrl);
  const pathChecks = await Promise.allSettled(
    SENSITIVE_PATHS.map(async (item) => {
      const checkUrl = `${base.protocol}//${base.host}${item.path}`;
      const res = await fetchWithTimeout(checkUrl, { method: 'GET' }, 5000);
      return { item, ok: res.status === 200 };
    })
  );

  for (const result of pathChecks) {
    if (result.status === 'fulfilled' && result.value.ok) {
      const { item } = result.value;
      if (item.severity !== 'Info') {
        findings.push({
          id: `exposed-path-${item.path}`,
          category: 'Exposed File',
          severity: item.severity,
          message: `${item.path} — ${item.message}`,
          fix: item.fix,
        });
      }
    }
  }

  const websiteScore = Math.min(
    100,
    findings.reduce((sum, f) => sum + severityWeight(f.severity), 0)
  );

  return {
    findings,
    websiteScore,
    finalUrl,
    statusCode: mainResponse.status,
    reachable: true,
  };
}

module.exports = { scanWebsite };
