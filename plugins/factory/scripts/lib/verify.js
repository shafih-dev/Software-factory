'use strict';
// Profile-driven verification from the ```factory-commands block of .factory/project.md.
//
//   baseline mode (Phase 1, before any change): runs every configured step on the untouched
//     base branch, records results in .factory/run/baseline.json and reports/baseline_report.md.
//     This proves the discovered commands work and records failures that already exist.
//   final mode (Phase 10 and the Stop hook): runs the same steps, compares with the baseline.
//     A step that passed at baseline and fails now is a REGRESSION (verdict FAIL).
//     A step that failed at baseline too is PRE-EXISTING; it only counts as a regression when
//     new failure lines appear that were not in the baseline log.
//   NOT CONFIGURED steps are reported as such, never as passes.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('./core');
const App = require('./app');

const STEPS = ['install', 'lint', 'typecheck', 'build', 'unit_test', 'e2e'];

function runStep(root, sh, command, timeoutSec) {
  const started = Date.now();
  const res = spawnSync(sh.file, sh.args(command), {
    cwd: root,
    encoding: 'utf8',
    timeout: timeoutSec * 1000,
    maxBuffer: 128 * 1024 * 1024,
    windowsHide: true,
    windowsVerbatimArguments: Boolean(sh.verbatim),
    env: { ...process.env, CI: process.env.CI || 'true', FORCE_COLOR: '0', NO_COLOR: '1' },
  });
  const output = `${res.stdout || ''}${res.stderr || ''}`;
  let note = '';
  if (res.error && res.error.code === 'ETIMEDOUT') note = `timed out after ${timeoutSec}s`;
  else if (res.error) note = res.error.message;
  else if (res.signal) note = `killed by ${res.signal}`;
  else if (res.status !== 0) note = `exit code ${res.status}`;
  return { status: note ? 'FAIL' : 'PASS', note, output, seconds: Math.round((Date.now() - started) / 1000) };
}

// Failure "signatures": lines that look like failures, with numbers/times normalised.
function failureSignatures(text) {
  const sigs = new Set();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length < 6 || line.length > 400) continue;
    if (!/\b(fail(ed|ure|ing)?|error|errors|exception|panic|✗|✕|×)\b/i.test(line)) continue;
    if (/\b0 (failed|failures|errors)\b/i.test(line)) continue;
    sigs.add(line.replace(/\d+(\.\d+)?\s*(ms|s|sec|seconds|m)\b/gi, '#t').replace(/\d+/g, '#').replace(/\s+/g, ' '));
  }
  return sigs;
}

const tail = (text, n) => String(text || '').split(/\r?\n/).slice(-n).join('\n');
const cell = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

async function verify(root, { baseline = false } = {}) {
  const cmds = C.parseCommands(root);
  if (cmds === null) return { exit: 2, error: '.factory/project.md not found' };
  const fdir = C.factoryDir(root);
  const logDir = path.join(fdir, 'reports', 'verify_logs', baseline ? 'baseline' : 'final');
  fs.mkdirSync(logDir, { recursive: true });
  const baseFile = path.join(C.runDir(root), 'baseline.json');
  const base = baseline ? null : C.readJson(baseFile, null);
  const sh = C.shellFor(cmds.shell);
  const timeoutSec = Number(cmds.verify_timeout_sec) || 900;
  const results = [];
  let startedApp = false;
  let installFailed = false;

  for (const step of STEPS) {
    const command = cmds[step];
    if (!C.isConfigured(command)) {
      results.push({ step, status: 'NOT CONFIGURED', command: command || '(missing)', note: 'no command in project.md' });
      continue;
    }
    if (installFailed) {
      results.push({ step, status: 'NOT RUN', command, note: 'install failed' });
      continue;
    }
    if (step === 'e2e' && /^(y|yes|true)$/i.test(cmds.e2e_needs_server || '')) {
      const before = await App.status(root);
      const res = await App.start(root);
      startedApp = !before.some((s) => s.alive);
      if (!res.ok) {
        results.push({ step, status: 'FAIL', command, note: `app did not become ready: ${res.error || 'see reports/app_logs/'}` });
        if (startedApp) App.stop(root);
        continue;
      }
    }
    const r = runStep(root, sh, command, timeoutSec);
    fs.writeFileSync(path.join(logDir, `${step}.log`), r.output);
    if (step === 'install' && r.status === 'FAIL') installFailed = true;
    results.push({ step, command, ...r, output: undefined, _output: r.output });
    if (step === 'e2e' && startedApp) App.stop(root);
  }

  // design gate (Impeccable): only in final mode and when the frontend stage is not skipped
  if (!baseline) {
    const skipped = require('./gates').skippedStages(root);
    if (skipped.has('frontend')) {
      results.push({ step: 'design', status: 'NOT CONFIGURED', command: 'factory design check', note: 'frontend stage skipped' });
    } else {
      const started = Date.now();
      const d = require('./design').check(root);
      const status = d.verdict === 'PASS' ? 'PASS' : d.verdict === 'FAIL' ? 'FAIL' : 'NOT RUN';
      results.push({ step: 'design', command: 'factory design check', status, seconds: Math.round((Date.now() - started) / 1000), note: d.verdict === 'NOT RUN' ? d.notes.join(' ') : `${d.new.length} new finding(s)${d.wiring && d.wiring.recorded && !d.wiring.ok ? ', wiring items missing' : ''}; see reports/design_report.md`, _output: '' });
    }
  }

  // classify against the baseline
  for (const r of results) {
    r.class = r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'unverified';
    if (baseline || r.status !== 'FAIL') continue;
    const b = base && base.results && base.results[r.step];
    if (r.step === 'design') {
      r.class = 'regression';
      continue;
    }
    if (b && b.status === 'FAIL') {
      const before = new Set(b.signatures || []);
      const fresh = [...failureSignatures(r._output)].filter((s) => !before.has(s));
      r.class = fresh.length ? 'regression' : 'pre-existing';
      r.new_failure_lines = fresh.slice(0, 30);
      r.note = `${r.note}; failed at baseline too${fresh.length ? `, but ${fresh.length} NEW failure line(s)` : ', no new failure lines'}`;
    } else {
      r.class = 'regression';
      if (!base) r.note = `${r.note}; no baseline recorded`;
    }
  }

  const now = new Date().toISOString();
  const branch = C.git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const sha = C.git(root, ['rev-parse', '--short', 'HEAD']);
  const count = (k) => results.filter((r) => r.class === k).length;

  if (baseline) {
    const record = { recorded_at: now, branch, sha, results: {} };
    for (const r of results) record.results[r.step] = { status: r.status, signatures: [...failureSignatures(r._output)].slice(0, 500) };
    C.writeJson(baseFile, record);
  }

  const regressions = results.filter((r) => r.class === 'regression');
  const verdict = baseline ? 'RECORDED' : regressions.length ? 'FAIL' : 'PASS';
  const title = baseline ? 'Baseline report (before any change)' : 'Verify report';
  let md = `# ${title}\n\n${baseline ? '' : `Verdict: ${verdict}\n\n`}`;
  md += `- generated: ${now}\n- branch: ${branch} @ ${sha}\n- shell: ${sh.name}\n`;
  md += `- passed: ${count('pass')}, failed: ${results.filter((r) => r.status === 'FAIL').length}`;
  if (!baseline) md += ` (regressions: ${count('regression')}, pre-existing: ${count('pre-existing')})`;
  md += `, not configured / not run: ${count('unverified')}\n\n`;
  const unverified = results.filter((r) => r.class === 'unverified').map((r) => r.step);
  if (unverified.length) md += `> ${unverified.join(', ')}: NOT VERIFIED (not configured or not run). These are not passes.\n\n`;
  if (baseline && results.some((r) => r.status === 'FAIL')) {
    md += `> Some steps already FAIL on the untouched base branch. They are recorded as pre-existing; the final verify only fails on new failures.\n\n`;
  }
  md += `| Step | Result | Class | Command | Time | Note |\n| --- | --- | --- | --- | --- | --- |\n`;
  for (const r of results) {
    md += `| ${r.step} | ${r.status} | ${r.class} | \`${cell(r.command)}\` | ${r.seconds ?? '-'}s | ${cell(r.note)} |\n`;
  }
  for (const r of results.filter((x) => x.status === 'FAIL')) {
    md += `\n## ${r.step}: ${r.class}\nFull log: .factory/reports/verify_logs/${baseline ? 'baseline' : 'final'}/${r.step}.log\n`;
    if (r.new_failure_lines && r.new_failure_lines.length) md += `\nNew failure lines (not in baseline):\n\`\`\`\n${r.new_failure_lines.join('\n')}\n\`\`\`\n`;
    md += `\nLast 60 lines:\n\`\`\`\n${tail(r._output, 60)}\n\`\`\`\n`;
  }
  fs.writeFileSync(path.join(fdir, 'reports', baseline ? 'baseline_report.md' : 'verify_report.md'), md);

  const summary = {
    mode: baseline ? 'baseline' : 'final',
    verdict,
    results: results.map(({ _output, output, ...rest }) => rest),
  };
  return { exit: baseline ? 0 : regressions.length ? 1 : 0, summary };
}

module.exports = { verify, STEPS, failureSignatures };
