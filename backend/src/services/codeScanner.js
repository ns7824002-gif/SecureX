// Static analysis for pasted/uploaded source code.
// Deliberately regex/pattern based (no AST parsing) so it works on ANY
// language without per-language parser dependencies — same philosophy as
// ruleEngine.js for messages. Each pattern is tagged with a severity, a
// human-readable explanation, AND a concrete "fix" — what to actually change,
// so the person reading the report doesn't have to go research it themselves.

const PATTERNS = [
  {
    id: 'hardcoded-secret',
    severity: 'Critical',
    category: 'Hardcoded Secret',
    regex: /(api[_-]?key|secret[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*['"][A-Za-z0-9\-_/+=]{8,}['"]/gi,
    message: 'A credential-looking value is hardcoded directly in source.',
    fix: 'Move the value to your .env file (e.g. API_KEY=xxxx), add .env to .gitignore, then read it in code with process.env.API_KEY instead of the literal string. If this was ever pushed to a public repo, rotate the credential immediately — assume it is already compromised.',
  },
  {
    id: 'aws-access-key',
    severity: 'Critical',
    category: 'Hardcoded Secret',
    regex: /AKIA[0-9A-Z]{16}/g,
    message: 'This matches the format of an AWS Access Key ID.',
    fix: 'Go to AWS IAM → Security Credentials → deactivate/delete this key immediately, generate a new one, and store it only in environment variables or AWS Secrets Manager — never in source.',
  },
  {
    id: 'private-key-block',
    severity: 'Critical',
    category: 'Hardcoded Secret',
    regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    message: 'A private key is embedded in source code.',
    fix: 'Delete the key block from source, store the .pem/.key file outside the repo (or in a secret manager), and load its path via an environment variable at runtime. Regenerate the key pair if this was ever committed to git history.',
  },
  {
    id: 'sql-string-concat',
    severity: 'High',
    category: 'SQL Injection',
    regex: /(SELECT|INSERT|UPDATE|DELETE)[^;'"]{0,80}['"]\s*\+\s*\w+|`[^`]*\$\{[^}]+\}[^`]*`\s*.{0,20}(SELECT|INSERT|UPDATE|DELETE)/gi,
    message: 'SQL query built by concatenating a variable directly into the string.',
    fix: 'Replace string concatenation with a parameterized query. Example (Node/mysql2): instead of `"SELECT * FROM users WHERE id=" + userId`, use `connection.query("SELECT * FROM users WHERE id = ?", [userId])`. The `?` placeholder makes injection impossible regardless of what userId contains.',
  },
  {
    id: 'eval-usage',
    severity: 'High',
    category: 'Code Injection',
    regex: /\beval\s*\(/g,
    message: 'eval() executes arbitrary strings as code.',
    fix: 'Remove eval() entirely. If you\'re parsing JSON, use JSON.parse() instead. If you\'re doing dynamic math, use a safe expression-evaluation library (e.g. mathjs) rather than eval.',
  },
  {
    id: 'insecure-innerhtml',
    severity: 'Medium',
    category: 'Cross-Site Scripting (XSS)',
    regex: /\.innerHTML\s*=\s*(?!['"`]\s*['"`])/g,
    message: 'Assigning to innerHTML with dynamic content can allow XSS.',
    fix: 'If you\'re only setting plain text, switch to element.textContent = value. If you actually need to render HTML, sanitize it first: element.innerHTML = DOMPurify.sanitize(value) (npm install dompurify).',
  },
  {
    id: 'document-write',
    severity: 'Medium',
    category: 'Cross-Site Scripting (XSS)',
    regex: /document\.write\s*\(/g,
    message: 'document.write() with dynamic content is a classic XSS vector.',
    fix: 'Replace with DOM methods: document.getElementById(id).textContent = value, or build elements with document.createElement() and appendChild().',
  },
  {
    id: 'tls-verification-disabled',
    severity: 'Critical',
    category: 'Insecure Configuration',
    regex: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/g,
    message: 'TLS certificate verification is being disabled.',
    fix: 'Delete this line/option entirely so Node uses its default (secure) TLS verification. If a specific self-signed cert is the actual problem, add that cert to Node\'s trusted CA list instead of disabling verification globally: NODE_EXTRA_CA_CERTS=/path/to/cert.pem.',
  },
  {
    id: 'weak-hash',
    severity: 'Medium',
    category: 'Weak Cryptography',
    regex: /\b(md5|sha1)\s*\(/gi,
    message: 'MD5/SHA-1 are cryptographically broken for security purposes.',
    fix: 'For passwords: use bcrypt (`npm install bcrypt`) — `const hash = await bcrypt.hash(password, 10)`. For file/data integrity checks (not passwords): use SHA-256 via Node\'s built-in crypto module — `crypto.createHash("sha256")`.',
  },
  {
    id: 'command-injection',
    severity: 'Critical',
    category: 'Command Injection',
    regex: /(exec|execSync|spawn)\s*\(\s*[`'"]?[^)]*\+/g,
    message: 'A shell command is being built with string concatenation.',
    fix: 'Use execFile()/spawn() with an ARRAY of arguments instead of a single concatenated string, e.g. `spawn("convert", [inputPath, outputPath])` instead of `exec("convert " + inputPath + " " + outputPath)`. Arrays are never shell-interpreted, so injection is impossible.',
  },
  {
    id: 'insecure-http-url',
    severity: 'Low',
    category: 'Insecure Transport',
    regex: /['"]http:\/\/(?!localhost|127\.0\.0\.1|10\.0\.2\.2)[^'"]+['"]/g,
    message: 'Hardcoded plain-HTTP URL.',
    fix: 'Change the scheme from http:// to https:// if the target server supports it (most do). If it doesn\'t, that\'s itself worth flagging to whoever owns that server.',
  },
  {
    id: 'disabled-cors-wildcard',
    severity: 'Medium',
    category: 'Insecure Configuration',
    regex: /Access-Control-Allow-Origin['"]?\s*[:=]\s*['"]\*['"]/g,
    message: 'CORS is wide open to any origin.',
    fix: 'Replace the wildcard with an explicit allow-list, e.g. in Express: `cors({ origin: ["https://yourapp.com"] })` instead of `cors({ origin: "*" })`. Only widen this if the endpoint is truly meant to be public and has no session/cookie-based auth.',
  },
];

/**
 * @param {string} code
 * @param {string} [filename] optional — attached to every finding so multi-file scans (GitHub repo) can show which file each issue is in
 * @returns {{findings: Array, codeScore: number}}
 */
function scanCode(code, filename = null) {
  const lines = code.split('\n');
  const findings = [];

  for (const pattern of PATTERNS) {
    // Reset lastIndex since these regexes are reused with the global flag
    pattern.regex.lastIndex = 0;
    let match;
    while ((match = pattern.regex.exec(code)) !== null) {
      const upToMatch = code.slice(0, match.index);
      const lineNumber = upToMatch.split('\n').length;
      const lineText = (lines[lineNumber - 1] || '').trim().slice(0, 200);

      findings.push({
        id: pattern.id,
        category: pattern.category,
        severity: pattern.severity,
        file: filename,
        line: lineNumber,
        snippet: lineText,
        message: pattern.message,
        fix: pattern.fix,
      });

      // Avoid infinite loops on zero-length matches
      if (match.index === pattern.regex.lastIndex) pattern.regex.lastIndex++;
    }
  }

  const weight = { Critical: 30, High: 20, Medium: 10, Low: 5 };
  const codeScore = Math.min(
    100,
    findings.reduce((sum, f) => sum + (weight[f.severity] || 0), 0)
  );

  return { findings, codeScore };
}

module.exports = { scanCode, PATTERNS };
