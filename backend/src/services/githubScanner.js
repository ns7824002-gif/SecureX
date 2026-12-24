// Scans an entire public GitHub repository by walking its file tree via the
// GitHub REST API (no auth token required for public repos, but unauthenticated
// requests are rate-limited to 60/hour — fine for a class project demo).
//
// For each text/code file under the size limit, we download its raw content
// and run it through the SAME codeScanner.js used for single-file scans, just
// tagging every finding with which file it came from.

const { scanCode } = require('./codeScanner');

const MAX_FILES_TO_SCAN = 40;       // keep scans fast + within rate limits
const MAX_FILE_SIZE_BYTES = 200_000; // skip huge generated/minified files
const SCANNABLE_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.php', '.rb', '.go',
  '.c', '.cpp', '.cs', '.kt', '.swift', '.env', '.yml', '.yaml', '.json',
]);
// Never descend into these — they're either generated, vendored, or irrelevant.
const SKIP_DIR_SEGMENTS = new Set([
  'node_modules', '.git', 'dist', 'build', 'vendor', '.next', '__pycache__',
  'venv', '.venv', 'target', 'out',
]);

function parseGithubUrl(input) {
  // Accepts "https://github.com/owner/repo", "github.com/owner/repo", or "owner/repo"
  const cleaned = input.trim().replace(/^https?:\/\//, '').replace(/^github\.com\//, '').replace(/\.git$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

async function githubApiFetch(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SecureX-DeveloperPortal',
    },
  });
  if (!res.ok) {
    if (res.status === 403) {
      throw new Error('GitHub API rate limit reached (60 requests/hour for unauthenticated scans). Try again shortly, or scan a smaller repo.');
    }
    if (res.status === 404) {
      throw new Error('Repository not found — check the URL and that it is public.');
    }
    throw new Error(`GitHub API error: HTTP ${res.status}`);
  }
  return res.json();
}

function isInSkippedDir(path) {
  return path.split('/').some((segment) => SKIP_DIR_SEGMENTS.has(segment));
}

/**
 * @param {string} repoInput e.g. "https://github.com/owner/repo"
 * @returns {Promise<{findings: Array, repoScore: number, filesScanned: number, totalFilesInRepo: number, defaultBranch: string, owner: string, repo: string}>}
 */
async function scanGithubRepo(repoInput) {
  const parsed = parseGithubUrl(repoInput);
  if (!parsed) {
    throw new Error('Could not parse a GitHub owner/repo from that input. Use a URL like https://github.com/owner/repo.');
  }
  const { owner, repo } = parsed;

  // 1. Get repo metadata (for default branch)
  const repoMeta = await githubApiFetch(`https://api.github.com/repos/${owner}/${repo}`);
  const defaultBranch = repoMeta.default_branch || 'main';

  // 2. Get the FULL recursive file tree in one call
  const tree = await githubApiFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`
  );

  const candidateFiles = (tree.tree || [])
    .filter((entry) => entry.type === 'blob')
    .filter((entry) => !isInSkippedDir(entry.path))
    .filter((entry) => {
      const dot = entry.path.lastIndexOf('.');
      const ext = dot >= 0 ? entry.path.slice(dot) : '';
      return SCANNABLE_EXTENSIONS.has(ext.toLowerCase()) || entry.path.split('/').pop().startsWith('.env');
    })
    .filter((entry) => !entry.size || entry.size <= MAX_FILE_SIZE_BYTES)
    .slice(0, MAX_FILES_TO_SCAN);

  const allFindings = [];

  // 3. Fetch + scan each candidate file (raw.githubusercontent.com — no API rate limit for raw content)
  await Promise.all(
    candidateFiles.map(async (entry) => {
      try {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${entry.path}`;
        const res = await fetch(rawUrl);
        if (!res.ok) return;
        const content = await res.text();
        const { findings } = scanCode(content, entry.path);
        allFindings.push(...findings);
      } catch {
        // Skip files that fail to fetch/decode (binary, etc.) — don't fail the whole scan.
      }
    })
  );

  const weight = { Critical: 30, High: 20, Medium: 10, Low: 5 };
  // Repo-level score: average severity weight per finding, capped — a repo
  // with 1 critical issue shouldn't score identically to one with 40.
  const repoScore = allFindings.length === 0
    ? 0
    : Math.min(100, Math.round(
        allFindings.reduce((sum, f) => sum + (weight[f.severity] || 0), 0) / Math.max(1, candidateFiles.length) * 3
      ));

  return {
    findings: allFindings,
    repoScore,
    filesScanned: candidateFiles.length,
    totalFilesInRepo: (tree.tree || []).filter((e) => e.type === 'blob').length,
    defaultBranch,
    owner,
    repo,
    truncated: (tree.tree || []).filter((e) => e.type === 'blob' && !isInSkippedDir(e.path) &&
      SCANNABLE_EXTENSIONS.has(e.path.slice(e.path.lastIndexOf('.')).toLowerCase())).length > MAX_FILES_TO_SCAN,
  };
}

module.exports = { scanGithubRepo };
