'use strict';
// Phase gates: deterministic checks on the files each phase must produce.
// A gate checks existence, AC traceability (every AC owned by a stage shows up in that
// stage's artifacts) and verdict consistency (a PASS verdict with open blocking rows fails).

const fs = require('fs');
const path = require('path');
const C = require('./core');

const STAGES = ['backend', 'frontend', 'contract', 'qa'];

function read(root, rel) {
  const f = path.join(C.factoryDir(root), rel);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
}

const acIds = (text) => [...new Set((String(text || '').match(/\bAC-\d+\b/g) || []))];

// manifest.md: `- backend: SKIP - reason` / `- backend: REQUIRED - reason`
function skippedStages(root) {
  const skipped = new Set();
  const text = read(root, 'plan/manifest.md');
  if (!text) return skipped;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*[-*]\s*`?([a-z_-]+)`?\s*:\s*\**\s*SKIP/i.exec(line);
    if (m) skipped.add(m[1].toLowerCase());
  }
  return skipped;
}

function declaredStages(root) {
  const text = read(root, 'plan/manifest.md') || '';
  const found = new Set();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*[-*]\s*`?([a-z_-]+)`?\s*:\s*\**\s*(SKIP|REQUIRED)/i.exec(line);
    if (m) found.add(m[1].toLowerCase());
  }
  return found;
}

// AC index table in manifest.md: | AC-1 | summary | backend, frontend |
function acIndex(root) {
  const text = read(root, 'plan/manifest.md') || '';
  const index = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*\|\s*(AC-\d+)\s*\|(.*)\|\s*$/.exec(line);
    if (!m) continue;
    const cells = m[2].split('|').map((c) => c.trim().toLowerCase());
    const owners = new Set();
    for (const s of ['backend', 'frontend', 'qa']) if (cells.some((c) => c.includes(s))) owners.add(s);
    index.set(m[1], owners);
  }
  return index;
}

function acsOwnedBy(root, stage) {
  return [...acIndex(root)].filter(([, owners]) => owners.has(stage)).map(([id]) => id);
}

function verdictOf(text) {
  const v = /^\s*[#>*_\s]*verdict\s*[*_]*\s*:\s*[*_]*\s*(PASS|FAIL)/im.exec(text || '');
  return v ? v[1].toUpperCase() : null;
}

const tableRows = (text) => String(text || '').split(/\r?\n/).filter((l) => /^\s*\|/.test(l));

function openBlockingRows(file, text) {
  const rows = tableRows(text).filter((r) => !/\bRESOLVED\b/i.test(r) || /NOT RESOLVED/i.test(r));
  if (file === 'design/plan_review.md') {
    return rows.filter((r) => /\|\s*blocking\s*\|/i.test(r) && /\|\s*P-\d+/.test(r));
  }
  if (file === 'reports/review_report.md') return rows.filter((r) => /^\s*\|\s*B-\d+\s*\|/.test(r));
  if (file === 'reports/qa_report.md') return rows.filter((r) => /\|\s*FAIL\s*\|/i.test(r) && /\bQA-\d+|\bAC-\d+/.test(r));
  return [];
}

// Phase requirements. `stage` = only required when that stage is not SKIP.
// `owned` = every AC owned by that stage must be referenced in the file.
const GATES = {
  0: [{ file: 'request.md', check: 'request' }, { file: 'state.md' }],
  1: [{ file: 'project.md', check: 'commands' }, { file: 'reports/baseline_report.md' }],
  2: [
    { file: 'plan/manifest.md', check: 'manifest' },
    { file: 'plan/backend.md', ac: true, stage: 'backend' },
    { file: 'plan/frontend.md', ac: true, stage: 'frontend' },
    { file: 'plan/contract.md', ac: true, stage: 'contract' },
    { file: 'plan/code_review.md', ac: true },
    { file: 'plan/qa_test.md', ac: true, stage: 'qa' },
  ],
  3: [{ file: 'design/backend_implementation.md', ac: true, stage: 'backend', owned: 'backend', check: 'interface' }],
  4: [{ file: 'design/frontend_implementation.md', ac: true, stage: 'frontend', owned: 'frontend' }],
  5: [{ file: 'design/plan_review.md', verdict: true }],
  6: [{ file: 'reports/backend_report.md', ac: true, stage: 'backend', owned: 'backend' }],
  7: [
    { file: 'reports/frontend_report.md', ac: true, stage: 'frontend', owned: 'frontend' },
    { file: 'reports/design_report.md', verdict: true, stage: 'frontend' },
  ],
  8: [{ file: 'reports/review_report.md', verdict: true }],
  9: [{ file: 'reports/qa_report.md', verdict: true, stage: 'qa', check: 'qa-coverage' }],
  10: [{ file: 'reports/verify_report.md', verdict: true }],
  11: [{ file: 'pr_summary.md', check: 'all-acs' }],
};

function checkGate(root, phase) {
  const reqs = GATES[phase];
  if (!reqs) return { ok: false, phase, problems: [`unknown phase ${phase}`] };
  const skipped = skippedStages(root);
  const problems = [];
  const verdicts = {};
  for (const r of reqs) {
    if (r.stage && skipped.has(r.stage)) continue;
    const text = read(root, r.file);
    if (text === null) {
      problems.push(`missing .factory/${r.file}`);
      continue;
    }
    if (text.trim().length < 20) {
      problems.push(`.factory/${r.file} is empty`);
      continue;
    }
    if (r.ac && acIds(text).length === 0) problems.push(`.factory/${r.file} has no AC-n references`);
    if (r.owned) {
      const missing = acsOwnedBy(root, r.owned).filter((id) => !new RegExp(`\\b${id}\\b`).test(text));
      if (missing.length) problems.push(`.factory/${r.file} does not cover ${r.owned} ACs: ${missing.join(', ')}`);
    }
    if (r.verdict) {
      const v = verdictOf(text);
      if (!v) problems.push(`.factory/${r.file} has no "Verdict: PASS|FAIL" line`);
      else {
        verdicts[r.file] = v;
        const open = v === 'PASS' ? openBlockingRows(r.file, text) : [];
        if (open.length) problems.push(`.factory/${r.file} says PASS but has ${open.length} open blocking/failing row(s)`);
      }
    }
    if (r.check === 'request' && !/##\s*Cleaned requirements[\s\S]*?^\s*\d+\.\s+\S/im.test(text)) {
      problems.push('.factory/request.md has no numbered items under "## Cleaned requirements"');
    }
    if (r.check === 'commands' && !/```factory-commands\r?\n/.test(text)) {
      problems.push('.factory/project.md has no ```factory-commands block');
    }
    if (r.check === 'manifest') {
      const declared = declaredStages(root);
      const missing = STAGES.filter((s) => !declared.has(s));
      if (missing.length) problems.push(`plan/manifest.md does not declare stages: ${missing.join(', ')} (REQUIRED or SKIP)`);
      if (acIndex(root).size === 0) problems.push('plan/manifest.md has no "## AC index" table rows (| AC-n | summary | owner stage |)');
      if (/##\s*Open questions \(BLOCKING\)\s*\r?\n(?!\s*(\(?none\)?|-\s*none)\s*$)\s*\S/im.test(text)) {
        verdicts['plan/manifest.md'] = 'HAS-BLOCKING-QUESTIONS';
      }
      if (/^\s*[-*]\s*RISK\s*:/im.test(text)) verdicts.risk = 'RISK-ITEMS-PRESENT';
    }
    if (r.check === 'interface' && !skipped.has('contract') && !/^#+\s*Interface spec/im.test(text)) {
      problems.push('.factory/design/backend_implementation.md has no "## Interface spec" section (contract stage is REQUIRED)');
    }
    if (r.check === 'qa-coverage') {
      const planned = acIds(read(root, 'plan/qa_test.md'));
      const missing = planned.filter((id) => !new RegExp(`\\b${id}\\b`).test(text));
      if (missing.length) problems.push(`.factory/reports/qa_report.md has no result for ${missing.join(', ')}`);
    }
    if (r.check === 'all-acs') {
      const missing = [...acIndex(root).keys()].filter((id) => !new RegExp(`\\b${id}\\b`).test(text));
      if (missing.length) problems.push(`.factory/pr_summary.md does not report ${missing.join(', ')}`);
    }
  }
  return { ok: problems.length === 0, phase, problems, verdicts, skipped: [...skipped] };
}

module.exports = { GATES, checkGate, skippedStages, acIndex, acsOwnedBy, acIds, verdictOf };
