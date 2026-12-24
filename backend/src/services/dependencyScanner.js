// Checks a package.json's dependencies against OSV.dev — Google's free, open
// Open Source Vulnerabilities database (no API key required). This is the
// same underlying data source GitHub's Dependabot draws from.
// Docs: https://osv.dev/docs/

const OSV_BATCH_URL = 'https://api.osv.dev/v1/querybatch';
const OSV_VULN_URL = 'https://api.osv.dev/v1/vulns/';

function parsePackageJson(raw) {
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('That doesn\'t look like valid JSON. Paste the exact contents of your package.json file.');
  }
  const deps = { ...(json.dependencies || {}), ...(json.devDependencies || {}) };
  return Object.entries(deps).map(([name, versionRange]) => ({
    name,
    // Strip range prefixes (^, ~, >=) — OSV wants a concrete version.
    version: String(versionRange).replace(/^[\^~>=<\s]+/, '').split(' ')[0],
  }));
}

/**
 * @param {string} packageJsonContent raw text of a package.json file
 * @returns {Promise<{findings: Array, dependencyScore: number, packagesChecked: number}>}
 */
async function scanDependencies(packageJsonContent) {
  const packages = parsePackageJson(packageJsonContent);
  if (packages.length === 0) {
    return { findings: [], dependencyScore: 0, packagesChecked: 0 };
  }

  const queries = packages.map((p) => ({
    package: { name: p.name, ecosystem: 'npm' },
    version: p.version,
  }));

  const batchRes = await fetch(OSV_BATCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ queries }),
  });
  if (!batchRes.ok) {
    throw new Error(`OSV.dev lookup failed: HTTP ${batchRes.status}. Try again shortly.`);
  }
  const batchData = await batchRes.json();
  const results = batchData.results || [];

  const findings = [];

  // Batch endpoint returns minimal info (just vuln IDs) — fetch full details
  // for each one found, but only the FIRST couple per package to stay fast.
  await Promise.all(
    results.map(async (result, idx) => {
      const pkg = packages[idx];
      const vulnIds = (result.vulns || []).slice(0, 3).map((v) => v.id);
      if (vulnIds.length === 0) return;

      const details = await Promise.all(
        vulnIds.map(async (id) => {
          try {
            const res = await fetch(`${OSV_VULN_URL}${id}`);
            if (!res.ok) return null;
            return res.json();
          } catch {
            return null;
          }
        })
      );

      for (const vuln of details) {
        if (!vuln) continue;
        const severity = mapOsvSeverity(vuln);
        const fixedVersion = extractFixedVersion(vuln, pkg.name);
        findings.push({
          id: vuln.id,
          category: 'Vulnerable Dependency',
          severity,
          package: pkg.name,
          installedVersion: pkg.version,
          message: `${pkg.name}@${pkg.version} is affected by ${vuln.id}: ${(vuln.summary || 'No summary available.').slice(0, 220)}`,
          fix: fixedVersion
            ? `Upgrade ${pkg.name} to version ${fixedVersion} or later. Run: npm install ${pkg.name}@${fixedVersion}`
            : `No fixed version published yet for ${pkg.name}. Check ${vuln.id.startsWith('GHSA') ? `https://github.com/advisories/${vuln.id}` : `https://osv.dev/vulnerability/${vuln.id}`} for updates, or consider an alternative package.`,
          reference: vuln.id.startsWith('GHSA') ? `https://github.com/advisories/${vuln.id}` : `https://osv.dev/vulnerability/${vuln.id}`,
        });
      }
    })
  );

  const weight = { Critical: 30, High: 20, Medium: 10, Low: 5 };
  const dependencyScore = Math.min(
    100,
    findings.reduce((sum, f) => sum + (weight[f.severity] || 0), 0)
  );

  return { findings, dependencyScore, packagesChecked: packages.length };
}

function mapOsvSeverity(vuln) {
  // OSV severity is inconsistent across sources (CVSS score string, or a
  // database_specific severity label) — normalize to our 4-tier scale.
  const cvssEntry = (vuln.severity || []).find((s) => s.type === 'CVSS_V3');
  if (cvssEntry) {
    const scoreMatch = cvssEntry.score.match(/(\d+\.\d+)$/); // vector strings sometimes end in a score
    const numeric = parseFloat(scoreMatch ? scoreMatch[1] : cvssEntry.score);
    if (!isNaN(numeric)) {
      if (numeric >= 9) return 'Critical';
      if (numeric >= 7) return 'High';
      if (numeric >= 4) return 'Medium';
      return 'Low';
    }
  }
  const dbSeverity = vuln.database_specific?.severity;
  if (dbSeverity) {
    const s = String(dbSeverity).toUpperCase();
    if (s.includes('CRITICAL')) return 'Critical';
    if (s.includes('HIGH')) return 'High';
    if (s.includes('MODERATE') || s.includes('MEDIUM')) return 'Medium';
  }
  return 'Medium'; // sensible default when OSV doesn't specify
}

function extractFixedVersion(vuln, packageName) {
  for (const affected of vuln.affected || []) {
    if (affected.package?.name !== packageName) continue;
    for (const range of affected.ranges || []) {
      const fixEvent = (range.events || []).find((e) => e.fixed);
      if (fixEvent) return fixEvent.fixed;
    }
  }
  return null;
}

module.exports = { scanDependencies };
