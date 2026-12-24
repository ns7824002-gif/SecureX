// Developer Portal client logic.
// Talks to the SAME backend as the Android app (rules/Gemini/OSV lookups all
// happen server-side only — this page never touches a secret key). Since
// server.js serves this folder as a static site, relative fetch URLs like
// "/api/..." work as-is. If you deploy the portal separately from the
// backend, change API_BASE below.

const API_BASE = ''; // '' = same origin.
const HISTORY_KEY = 'securex_scan_history';
const MAX_HISTORY = 25;

// ---------- Tabs ----------
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    if (btn.dataset.tab === 'history') renderHistory();
  });
});

// ---------- Backend health check ----------
async function checkBackendStatus() {
  const pill = document.getElementById('backendStatus');
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    pill.textContent = data.geminiConfigured ? 'Backend connected · Gemini active' : 'Backend connected · rules-only mode';
    pill.className = 'status-pill status-ok';
  } catch (err) {
    pill.textContent = 'Backend unreachable';
    pill.className = 'status-pill status-error';
  }
}
checkBackendStatus();

// ---------- Shared helpers ----------
function severityRank(sev) {
  return { Critical: 0, High: 1, Medium: 2, Low: 3, Info: 4 }[sev] ?? 5;
}
function colorForSeverity(sev) {
  return { Critical: '#ef4444', High: '#fb923c', Medium: '#facc15', Low: '#34d399' }[sev] || '#64748b';
}
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function renderScoreBanner(score, severity, meta, exportId) {
  return `
    <div class="score-banner">
      <div>
        <div class="score-value" style="color:${colorForSeverity(severity)}">${score}/100</div>
        <div class="score-meta">Risk severity: <strong>${escapeHtml(severity)}</strong> · ${meta}</div>
      </div>
      <div class="banner-actions">
        <button class="btn-export" onclick="exportToPdf('${exportId}')">⬇ Export PDF</button>
      </div>
    </div>
  `;
}

function findingLocation(f) {
  const parts = [];
  if (f.file) parts.push(escapeHtml(f.file));
  if (f.line) parts.push(`line ${f.line}`);
  if (f.package) parts.push(`${escapeHtml(f.package)}${f.installedVersion ? '@' + escapeHtml(f.installedVersion) : ''}`);
  return parts.join(' · ');
}

function renderFindings(findings) {
  if (!findings || findings.length === 0) {
    return `<div class="empty-state">✔ No issues detected by the checks we ran. This isn't a guarantee of full security — treat it as a first pass.</div>`;
  }
  const sorted = [...findings].sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
  return sorted
    .map((f) => {
      const location = findingLocation(f);
      return `
    <div class="finding ${f.severity}">
      <div class="finding-head">
        <span class="severity-tag ${f.severity}">${escapeHtml(f.severity)}</span>
        <span class="finding-category">${escapeHtml(f.category)}</span>
        ${location ? `<span class="finding-location">${location}</span>` : ''}
      </div>
      <div class="finding-message">${escapeHtml(f.message)}</div>
      ${f.snippet ? `<div class="finding-snippet">${escapeHtml(f.snippet)}</div>` : ''}
      ${f.fix ? `<div class="finding-fix"><span class="fix-label">FIX:</span><span>${escapeHtml(f.fix)}</span></div>` : ''}
      ${f.reference ? `<div class="finding-reference"><a href="${escapeHtml(f.reference)}" target="_blank" rel="noopener">Reference: ${escapeHtml(f.reference)}</a></div>` : ''}
    </div>`;
    })
    .join('');
}

// ---------- History (browser localStorage only — never sent to the backend) ----------
function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveToHistory(entry) {
  const history = loadHistory();
  history.unshift({ ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
}

function renderHistory() {
  const list = document.getElementById('historyList');
  const history = loadHistory();
  if (history.length === 0) {
    list.innerHTML = `<div class="empty-state">No scans yet. Run a scan from any tab and it'll show up here.</div>`;
    return;
  }
  list.innerHTML = history
    .map(
      (item) => `
    <div class="history-item" onclick="viewHistoryItem('${item.id}')">
      <div class="history-item-left">
        <span class="history-type-badge">${escapeHtml(item.typeLabel)}</span>
        <div>
          <div class="history-target">${escapeHtml(item.target)}</div>
          <div class="history-time">${new Date(item.timestamp).toLocaleString()}</div>
        </div>
      </div>
      <div class="history-item-right">
        <span class="history-score" style="color:${colorForSeverity(item.severity)}">${item.score}/100</span>
        <button class="history-delete" title="Delete" onclick="event.stopPropagation(); deleteHistoryItem('${item.id}')">✕</button>
      </div>
    </div>`
    )
    .join('');
}

window.deleteHistoryItem = function (id) {
  const history = loadHistory().filter((h) => h.id !== id);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  renderHistory();
};

document.getElementById('clearHistoryBtn').addEventListener('click', () => {
  if (confirm('Clear all scan history from this browser?')) {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
  }
});

// Clicking a history entry re-renders that scan's full results in the
// matching tab, so you can revisit an old report without re-scanning.
window.viewHistoryItem = function (id) {
  const item = loadHistory().find((h) => h.id === id);
  if (!item) return;

  const tabMap = { website: 'website', code: 'code', github: 'github', deps: 'deps' };
  const targetTab = tabMap[item.type];
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === targetTab));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${targetTab}`));

  const resultsEl = document.getElementById(`${item.type}Results`);
  const exportId = `hist-${item.id}`;
  window.__exportCache = window.__exportCache || {};
  window.__exportCache[exportId] = item;
  resultsEl.innerHTML = renderScoreBanner(item.score, item.severity, item.meta, exportId) + renderFindings(item.findings);
};

// ---------- PDF export ----------
window.exportToPdf = function (exportId) {
  const data = window.__exportCache?.[exportId];
  if (!data) return;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = margin;

  doc.setFontSize(16);
  doc.text('SecureX Vulnerability Report', margin, y);
  y += 22;
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`${data.typeLabel} · ${data.target}`, margin, y);
  y += 14;
  doc.text(`Scanned: ${new Date(data.timestamp).toLocaleString()}`, margin, y);
  y += 14;
  doc.text(`Risk score: ${data.score}/100 (${data.severity})`, margin, y);
  y += 24;
  doc.setDrawColor(200);
  doc.line(margin, y, doc.internal.pageSize.getWidth() - margin, y);
  y += 20;

  const sorted = [...(data.findings || [])].sort((a, b) => severityRank(a.severity) - severityRank(b.severity));

  if (sorted.length === 0) {
    doc.setTextColor(0, 120, 0);
    doc.text('No issues detected by the checks that were run.', margin, y);
  }

  sorted.forEach((f, idx) => {
    const lines = [];
    const loc = findingLocation(f);
    lines.push(`${idx + 1}. [${f.severity}] ${f.category}${loc ? ' — ' + loc : ''}`);
    lines.push(...doc.splitTextToSize(f.message || '', 500));
    if (f.fix) lines.push(...doc.splitTextToSize(`Fix: ${f.fix}`, 500));
    if (f.reference) lines.push(`Reference: ${f.reference}`);

    const blockHeight = lines.length * 13 + 10;
    if (y + blockHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }

    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.setFont(undefined, 'bold');
    doc.text(lines[0], margin, y);
    doc.setFont(undefined, 'normal');
    y += 14;
    for (let i = 1; i < lines.length; i++) {
      doc.text(lines[i], margin + 12, y);
      y += 13;
    }
    y += 8;
  });

  doc.save(`securex-report-${data.type}-${Date.now()}.pdf`);
};

// ---------- Website scan ----------
const websiteForm = document.getElementById('websiteForm');
const websiteResults = document.getElementById('websiteResults');
const websiteBtn = document.getElementById('websiteScanBtn');

websiteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = document.getElementById('websiteUrl').value.trim();
  if (!url) return;

  websiteBtn.disabled = true;
  websiteBtn.textContent = 'Scanning…';
  websiteResults.innerHTML = `<div class="empty-state">Running checks against ${escapeHtml(url)}…</div>`;

  try {
    const res = await fetch(`${API_BASE}/api/website/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) {
      websiteResults.innerHTML = `<div class="error-state">${escapeHtml(data.error || 'Scan failed.')}</div>`;
      return;
    }
    const meta = data.reachable ? `HTTP ${data.statusCode} · ${escapeHtml(data.finalUrl)}` : 'Site unreachable';
    const exportId = `live-website-${Date.now()}`;
    const entry = {
      type: 'website', typeLabel: 'Website', target: data.finalUrl || url,
      score: data.websiteScore, severity: data.severity, meta, findings: data.findings,
      timestamp: new Date().toISOString(),
    };
    window.__exportCache = window.__exportCache || {};
    window.__exportCache[exportId] = entry;
    saveToHistory(entry);

    websiteResults.innerHTML = renderScoreBanner(data.websiteScore, data.severity, meta, exportId) + renderFindings(data.findings);
  } catch (err) {
    websiteResults.innerHTML = `<div class="error-state">Could not reach the SecureX backend: ${escapeHtml(err.message)}</div>`;
  } finally {
    websiteBtn.disabled = false;
    websiteBtn.textContent = 'Scan';
  }
});

// ---------- Code scan ----------
const codeForm = document.getElementById('codeForm');
const codeResults = document.getElementById('codeResults');
const codeBtn = document.getElementById('codeScanBtn');
const codeFileInput = document.getElementById('codeFile');
const codeTextArea = document.getElementById('codeText');

codeFileInput.addEventListener('change', () => {
  const file = codeFileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { codeTextArea.value = reader.result; };
  reader.readAsText(file);
});

codeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = codeTextArea.value;
  if (!code.trim()) return;

  codeBtn.disabled = true;
  codeBtn.textContent = 'Scanning…';
  codeResults.innerHTML = `<div class="empty-state">Scanning ${code.split('\n').length} lines…</div>`;

  const filename = codeFileInput.files[0]?.name || 'pasted-code';
  try {
    const res = await fetch(`${API_BASE}/api/code-scan/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, filename }),
    });
    const data = await res.json();
    if (!res.ok) {
      codeResults.innerHTML = `<div class="error-state">${escapeHtml(data.error || 'Scan failed.')}</div>`;
      return;
    }
    const meta = `${escapeHtml(data.filename)} · ${data.lineCount} lines`;
    const exportId = `live-code-${Date.now()}`;
    const entry = {
      type: 'code', typeLabel: 'Code File', target: data.filename,
      score: data.codeScore, severity: data.severity, meta, findings: data.findings,
      timestamp: new Date().toISOString(),
    };
    window.__exportCache = window.__exportCache || {};
    window.__exportCache[exportId] = entry;
    saveToHistory(entry);

    codeResults.innerHTML = renderScoreBanner(data.codeScore, data.severity, meta, exportId) + renderFindings(data.findings);
  } catch (err) {
    codeResults.innerHTML = `<div class="error-state">Could not reach the SecureX backend: ${escapeHtml(err.message)}</div>`;
  } finally {
    codeBtn.disabled = false;
    codeBtn.textContent = 'Scan Code';
  }
});

// ---------- GitHub repo scan ----------
const githubForm = document.getElementById('githubForm');
const githubResults = document.getElementById('githubResults');
const githubBtn = document.getElementById('githubScanBtn');

githubForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const repoUrl = document.getElementById('githubUrl').value.trim();
  if (!repoUrl) return;

  githubBtn.disabled = true;
  githubBtn.textContent = 'Scanning repo…';
  githubResults.innerHTML = `<div class="empty-state">Walking ${escapeHtml(repoUrl)} and scanning files — this can take up to a minute for larger repos…</div>`;

  try {
    const res = await fetch(`${API_BASE}/api/github-scan/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoUrl }),
    });
    const data = await res.json();
    if (!res.ok) {
      githubResults.innerHTML = `<div class="error-state">${escapeHtml(data.error || 'Scan failed.')}</div>`;
      return;
    }
    const meta = `${data.filesScanned} files scanned (of ${data.totalFilesInRepo} total)${data.truncated ? ' · scan capped at file limit' : ''} · branch: ${escapeHtml(data.defaultBranch)}`;
    const target = `${data.owner}/${data.repo}`;
    const exportId = `live-github-${Date.now()}`;
    const entry = {
      type: 'github', typeLabel: 'GitHub Repo', target,
      score: data.repoScore, severity: data.severity, meta, findings: data.findings,
      timestamp: new Date().toISOString(),
    };
    window.__exportCache = window.__exportCache || {};
    window.__exportCache[exportId] = entry;
    saveToHistory(entry);

    githubResults.innerHTML = renderScoreBanner(data.repoScore, data.severity, meta, exportId) + renderFindings(data.findings);
  } catch (err) {
    githubResults.innerHTML = `<div class="error-state">Could not reach the SecureX backend: ${escapeHtml(err.message)}</div>`;
  } finally {
    githubBtn.disabled = false;
    githubBtn.textContent = 'Scan Repo';
  }
});

// ---------- Dependency scan ----------
const depsForm = document.getElementById('depsForm');
const depsResults = document.getElementById('depsResults');
const depsBtn = document.getElementById('depsScanBtn');
const depsFileInput = document.getElementById('depsFile');
const depsTextArea = document.getElementById('depsText');

depsFileInput.addEventListener('change', () => {
  const file = depsFileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { depsTextArea.value = reader.result; };
  reader.readAsText(file);
});

depsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const packageJson = depsTextArea.value;
  if (!packageJson.trim()) return;

  depsBtn.disabled = true;
  depsBtn.textContent = 'Checking…';
  depsResults.innerHTML = `<div class="empty-state">Checking dependencies against OSV.dev…</div>`;

  try {
    const res = await fetch(`${API_BASE}/api/dependency-scan/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageJson }),
    });
    const data = await res.json();
    if (!res.ok) {
      depsResults.innerHTML = `<div class="error-state">${escapeHtml(data.error || 'Scan failed.')}</div>`;
      return;
    }
    const meta = `${data.packagesChecked} packages checked`;
    const exportId = `live-deps-${Date.now()}`;
    const entry = {
      type: 'deps', typeLabel: 'Dependencies', target: `package.json (${data.packagesChecked} packages)`,
      score: data.dependencyScore, severity: data.severity, meta, findings: data.findings,
      timestamp: new Date().toISOString(),
    };
    window.__exportCache = window.__exportCache || {};
    window.__exportCache[exportId] = entry;
    saveToHistory(entry);

    depsResults.innerHTML = renderScoreBanner(data.dependencyScore, data.severity, meta, exportId) + renderFindings(data.findings);
  } catch (err) {
    depsResults.innerHTML = `<div class="error-state">Could not reach the SecureX backend: ${escapeHtml(err.message)}</div>`;
  } finally {
    depsBtn.disabled = false;
    depsBtn.textContent = 'Check Dependencies';
  }
});
