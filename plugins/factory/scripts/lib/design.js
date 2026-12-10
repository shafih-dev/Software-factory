'use strict';
// Design gate for frontend work, powered by Impeccable's deterministic detector
// (pbakaus/impeccable, Apache-2.0; installed as a dependency of the factory plugin).
//
//   check     scan the UI files this run changed, at the base branch and now, and report only
//             NEW findings (pre-existing design debt in the client's code is not the run's fault).
//             error/warning findings fail the gate unless waived in .factory/design/design_waivers.md;
//             advisory findings are informational. Writes .factory/reports/design_report.md.
//   before    record the wiring inventory (links, forms, handlers) of UI files before editing them
//   kept      prove that inventory is still present after the change (part of `check` when recorded)
//   scan-url  rendered-page scan (contrast, tiny text, overflow...) of the running app, for QA
//
// The engine is Impeccable's own launcher (it downloads and checksum-verifies its engine once).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./core');

const UI_EXT = /\.(tsx|jsx|html?|vue|svelte|astro|css|scss|sass|less|ts|js|mjs|cjs|erb|hbs|njk|twig|blade\.php|php|cshtml|razor)$/i;
const isWin = process.platform === 'win32';
const reportFile = (root) => path.join(C.factoryDir(root), 'reports', 'design_report.md');
const wiringFile = (root) => path.join(C.runDir(root), 'design_wiring.json');
const waiverFile = (root) => path.join(C.factoryDir(root), 'design', 'design_waivers.md');

// ---------- locate the Impeccable launcher ----------
function findUnder(dir, depth, test) {
  if (depth < 0 || !fs.existsSync(dir)) return null;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isFile() && test(p)) return p;
  }
  for (const e of entries) {
    if (e.isDirectory() && !e.name.startsWith('.git') && e.name !== 'node_modules') {
      const hit = findUnder(path.join(dir, e.name), depth - 1, test);
      if (hit) return hit;
    }
  }
  return null;
}

function resolveEngine() {
  if (process.env.FACTORY_IMPECCABLE && fs.existsSync(process.env.FACTORY_IMPECCABLE)) {
    return { file: process.env.FACTORY_IMPECCABLE, source: 'FACTORY_IMPECCABLE' };
  }
  const launcherName = isWin ? 'impeccable.cmd' : 'impeccable';
  const isLauncher = (p) => p.replace(/\\/g, '/').endsWith(`/skills/impeccable/scripts/${launcherName}`);
  // Installed Impeccable plugin (the factory's declared dependency)
  const plugins = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins');
  const inPlugins = findUnder(plugins, 8, isLauncher);
  if (inPlugins) return { file: inPlugins, source: 'impeccable plugin' };
  // A project/user skill install
  const userSkill = path.join(os.homedir(), '.claude', 'skills', 'impeccable', 'scripts', launcherName);
  if (fs.existsSync(userSkill)) return { file: userSkill, source: 'user skill' };
  // Engine binary installed by Impeccable itself
  const home = path.join(os.homedir(), '.impeccable', 'bin', isWin ? 'impeccable.exe' : 'impeccable');
  if (fs.existsSync(home)) return { file: home, source: '~/.impeccable/bin' };
  return null;
}

function runEngine(root, args, timeoutMs = 300000) {
  const eng = resolveEngine();
  if (!eng) return { ok: false, unavailable: true, error: 'Impeccable is not installed (the factory plugin installs it as a dependency; run "factory doctor").' };
  let r;
  if (/\.cmd$/i.test(eng.file)) {
    const q = (a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);
    r = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[eng.file, ...args].map(q).join(' ')}"`], {
      cwd: root, encoding: 'utf8', timeout: timeoutMs, windowsVerbatimArguments: true, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    });
  } else if (/[\\/]scripts[\\/]impeccable$/.test(eng.file)) {
    r = spawnSync('sh', [eng.file, ...args], { cwd: root, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  } else {
    r = spawnSync(eng.file, args, { cwd: root, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  }
  return { ok: !r.error, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error && r.error.message, engine: eng };
}

// detect --json: exit 0 clean, 2 findings, 1 a target could not be scanned
function detectJson(root, targets, extra = []) {
  if (!targets.length) return { ok: true, findings: [] };
  const r = runEngine(root, ['detect', '--json', ...extra, ...targets]);
  if (!r.ok || r.unavailable) return { ok: false, error: r.error, unavailable: r.unavailable };
  if (r.status !== 0 && r.status !== 2) return { ok: false, error: `detect exited ${r.status}: ${(r.stderr || r.stdout).trim().slice(-600)}` };
  try {
    const parsed = JSON.parse(r.stdout || '[]');
    return { ok: true, findings: Array.isArray(parsed) ? parsed : parsed.findings || [] };
  } catch (e) {
    return { ok: false, error: `could not parse detect output: ${e.message}` };
  }
}

// ---------- which UI files did this run change ----------
function changedUiFiles(root, base) {
  const lines = (args) => (C.git(root, args) || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const set = new Set([
    ...lines(['diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`]),
    ...lines(['diff', '--name-only', '--diff-filter=ACMR']),
    ...lines(['diff', '--name-only', '--cached', '--diff-filter=ACMR']),
    ...lines(['ls-files', '--others', '--exclude-standard']),
  ]);
  return [...set].filter((f) => UI_EXT.test(f) && !/(^|\/)(\.factory|\.impeccable|node_modules|dist|build|coverage)\//.test(f) && fs.existsSync(path.join(root, f)));
}

const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');
const isAdvisory = (f) => f.advisory === true || String(f.severity).toLowerCase() === 'advisory';
const snip = (f) => String(f.snippet || '').replace(/\s+/g, ' ').trim();
const keyOf = (rel, f) => `${rel}|${f.antipattern}|${snip(f)}`;

// Findings for the base-branch version of the same files (copied to a temp dir with the same
// relative paths, so keys line up). Design config (DESIGN.md) is copied too when present.
function baseFindings(root, base, files) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-design-base-'));
  try {
    const present = [];
    for (const f of files) {
      const content = C.git(root, ['show', `${base}:${f}`]);
      if (content === null) continue; // new file: no baseline
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.writeFileSync(path.join(tmp, f), `${content}\n`);
      present.push(f);
    }
    for (const ctx of ['DESIGN.md', 'PRODUCT.md']) {
      if (fs.existsSync(path.join(root, ctx))) fs.copyFileSync(path.join(root, ctx), path.join(tmp, ctx));
    }
    if (!present.length) return { ok: true, groups: new Map() };
    const r = detectJson(tmp, present);
    if (!r.ok) return r;
    const groups = new Map(); // "file|rule" -> [snippet, ...]
    for (const f of r.findings) {
      const rel = norm(path.isAbsolute(f.file || '') ? path.relative(tmp, f.file) : f.file);
      const g = `${rel}|${f.antipattern}`;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(snip(f));
    }
    return { ok: true, groups };
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

// .factory/design/design_waivers.md rows: | rule id | file | reason |
function readWaivers(root) {
  const f = waiverFile(root);
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, 'utf8')
    .split(/\r?\n/)
    .map((l) => /^\s*\|\s*([a-z0-9-]+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/i.exec(l))
    .filter((m) => m && !/^rule/i.test(m[1]) && m[3].trim().length >= 8)
    .map((m) => ({ rule: m[1], file: norm(m[2]), reason: m[3].trim() }));
}

// ---------- wiring check ----------
// The engine inventories static HTML only (verified with engine 0.1.41: "only static .html and .htm
// files are inventoried"). Component files (JSX/TSX/Vue/Svelte...) are skipped with a note; their
// behaviour is protected by unit/e2e tests and the reviewer instead.
function before(root, files) {
  const existing = files.filter((f) => fs.existsSync(path.join(root, f)));
  const targets = existing.filter((f) => /\.html?$/i.test(f));
  const skipped = existing.filter((f) => !targets.includes(f));
  const note = skipped.length ? 'Wiring snapshots cover static .html/.htm files only; protect the behaviour of component files with tests (existing tests must keep passing).' : undefined;
  if (!targets.length) return { ok: true, recorded: [], skipped, note };
  const r = runEngine(root, ['detect', '--before', ...targets]);
  if (!r.ok || r.unavailable || r.status !== 0) return { ok: false, error: r.error || (r.stderr || r.stdout).trim().slice(-600) };
  C.writeJson(wiringFile(root), { targets, recorded_at: new Date().toISOString() });
  return { ok: true, recorded: targets, skipped, note };
}

function kept(root) {
  const rec = C.readJson(wiringFile(root), null);
  if (!rec) return { ok: true, recorded: false };
  const targets = rec.targets.filter((f) => fs.existsSync(path.join(root, f)));
  const gone = rec.targets.filter((f) => !targets.includes(f));
  const r = runEngine(root, ['detect', '--kept', ...targets]);
  if (!r.ok || r.unavailable) return { ok: false, recorded: true, error: r.error };
  // exit 0 kept, 1 a wiring item is missing, 2 a target could not be compared
  return { ok: r.status === 0 && !gone.length, recorded: true, status: r.status, removed_files: gone, output: (r.stderr || r.stdout).trim().slice(-3000) };
}

// ---------- the gate ----------
function check(root, { base } = {}) {
  const st = C.readState(root);
  const baseRef = base || (st && st.fields.base_branch) || 'HEAD';
  const files = changedUiFiles(root, baseRef);
  const now = new Date().toISOString();
  const res = { generated_at: now, base: baseRef, files, engine: null, new: [], waived: [], advisory: [], preexisting: 0, wiring: null, verdict: 'PASS', notes: [] };

  if (files.length) {
    const head = detectJson(root, files);
    if (!head.ok) {
      res.verdict = 'NOT RUN';
      res.notes.push(`Design scan could not run: ${head.error}`);
    } else {
      const baseRes = baseFindings(root, baseRef, files);
      const baseGroups = baseRes.ok ? baseRes.groups : new Map();
      if (!baseRes.ok) res.notes.push(`Baseline scan failed (${baseRes.error}); every finding is treated as new.`);
      const waivers = readWaivers(root);
      // Per file and rule, only the EXCESS over the base count is new. Findings whose text also
      // appears at base are matched to the base first, so an edited line keeps its old finding.
      const headGroups = new Map();
      for (const f of head.findings) {
        const rel = norm(path.isAbsolute(f.file || '') ? path.relative(root, f.file) : f.file);
        const g = `${rel}|${f.antipattern}`;
        if (!headGroups.has(g)) headGroups.set(g, []);
        headGroups.get(g).push({ f, rel });
      }
      const fresh = [];
      for (const [g, list] of headGroups) {
        const baseSnips = [...(baseGroups.get(g) || [])];
        const unmatched = [];
        for (const x of list) {
          const i = baseSnips.indexOf(snip(x.f));
          if (i > -1) baseSnips.splice(i, 1);
          else unmatched.push(x);
        }
        const baseLeft = baseSnips.length; // base findings whose text changed (line edited)
        const newOnes = unmatched.slice(Math.min(baseLeft, unmatched.length));
        res.preexisting += list.length - newOnes.length;
        fresh.push(...newOnes);
      }
      for (const { f, rel } of fresh) {
        const item = { rule: f.antipattern, name: f.name, severity: f.severity, category: f.category, file: rel, line: f.line, snippet: String(f.snippet || '').slice(0, 140) };
        if (isAdvisory(f)) res.advisory.push(item);
        else {
          const w = waivers.find((x) => x.rule === item.rule && (x.file === rel || x.file === '*'));
          if (w) res.waived.push({ ...item, reason: w.reason });
          else res.new.push(item);
        }
      }
    }
  } else {
    res.notes.push('No UI files changed in this run.');
  }

  res.wiring = kept(root);
  if (res.verdict !== 'NOT RUN') res.verdict = res.new.length || (res.wiring.recorded && !res.wiring.ok) ? 'FAIL' : 'PASS';
  writeReport(root, res);
  return res;
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function writeReport(root, r) {
  let md = `# Design report (Impeccable detector)\n\nVerdict: ${r.verdict}\n\n`;
  md += `- generated: ${r.generated_at}\n- compared with: ${r.base}\n- UI files changed: ${r.files.length}\n`;
  md += `- new findings: ${r.new.length}, waived: ${r.waived.length}, advisory: ${r.advisory.length}, pre-existing (ignored): ${r.preexisting}\n`;
  md += `- wiring check: ${!r.wiring || !r.wiring.recorded ? 'not recorded' : r.wiring.ok ? 'kept' : 'MISSING ITEMS'}\n\n`;
  for (const n of r.notes) md += `> ${n}\n\n`;
  if (r.verdict === 'NOT RUN') md += '> The design scan did not run. This is NOT a pass: verify manually or fix the engine (factory doctor).\n\n';
  md += `## New findings (must be fixed, or waived with a reason in .factory/design/design_waivers.md)\n\n| rule | severity | file:line | snippet |\n| --- | --- | --- | --- |\n`;
  for (const f of r.new) md += `| ${cell(f.rule)} | ${cell(f.severity)} | ${cell(f.file)}:${f.line || '-'} | \`${cell(f.snippet)}\` |\n`;
  if (r.waived.length) {
    md += `\n## Waived\n\n| rule | file:line | reason |\n| --- | --- | --- |\n`;
    for (const f of r.waived) md += `| ${cell(f.rule)} | ${cell(f.file)}:${f.line || '-'} | ${cell(f.reason)} |\n`;
  }
  if (r.advisory.length) {
    md += `\n## Advisory (informational)\n\n| rule | file:line |\n| --- | --- |\n`;
    for (const f of r.advisory) md += `| ${cell(f.rule)} | ${cell(f.file)}:${f.line || '-'} |\n`;
  }
  if (r.wiring && r.wiring.recorded) {
    md += `\n## Wiring check (links, forms, handlers recorded before the change)\n\n${r.wiring.ok ? 'All recorded wiring is still present.' : 'Wiring items are MISSING (behaviour the existing UI had is gone):'}\n`;
    if (r.wiring.removed_files && r.wiring.removed_files.length) md += `\nRemoved files: ${r.wiring.removed_files.join(', ')}\n`;
    if (r.wiring.output) md += `\n\`\`\`\n${r.wiring.output}\n\`\`\`\n`;
  }
  md += `\nFiles scanned: ${r.files.map((f) => `\`${f}\``).join(', ') || 'none'}\n`;
  fs.mkdirSync(path.dirname(reportFile(root)), { recursive: true });
  fs.writeFileSync(reportFile(root), md);
}

function scanUrl(root, url, viewport) {
  const r = detectJson(root, [url], viewport ? ['--viewport', viewport] : []);
  return r.ok ? { ok: true, url, viewport: viewport || 'default', findings: r.findings } : r;
}

function status() {
  const eng = resolveEngine();
  if (!eng) return { ok: false, error: 'Impeccable not found' };
  const r = runEngine(os.tmpdir(), ['engine-probe'], 600000);
  const out = `${r.stdout}${r.stderr}`.trim();
  return { ok: r.status === 0 && /impeccable-engine/.test(out), launcher: eng.file, source: eng.source, probe: out.slice(-300) };
}

module.exports = { resolveEngine, changedUiFiles, check, before, kept, scanUrl, status, readWaivers, keyOf, UI_EXT };
