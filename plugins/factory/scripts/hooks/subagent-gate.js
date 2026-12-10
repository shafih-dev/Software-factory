#!/usr/bin/env node
'use strict';
// SubagentStop hook (matcher: factory agents). A factory agent may only finish once the
// file(s) its role and mode must produce exist, were written during THIS invocation and pass
// the phase gate. Otherwise the stop is blocked and the agent continues with the problem list.
// Each agent invocation is blocked at most MAX_BLOCKS times; after that the orchestrator's
// own gate check decides (re-delegate once, then stop-and-ask).

const fs = require('fs');
const path = require('path');
const C = require('../lib/core');
const G = require('../lib/gates');

const MAX_BLOCKS = 2;

// What each role must produce, by mode. Modes are set by the orchestrator (`state set mode=...`);
// when missing they are inferred from the phase.
const EXPECT = {
  planner: { PLAN: { files: ['plan/manifest.md'], gate: 2 }, 'PLAN-REVISION': { anyOf: ['plan/'], gate: 2 } },
  'backend-dev': {
    DESIGN: { files: ['design/backend_implementation.md'], gate: 3 },
    BUILD: { files: ['reports/backend_report.md'], gate: 6 },
    FIX: { files: ['reports/backend_report.md'] },
  },
  'frontend-dev': {
    DESIGN: { files: ['design/frontend_implementation.md'], gate: 4 },
    BUILD: { files: ['reports/frontend_report.md', 'reports/design_report.md'], gate: 7 },
    FIX: { files: ['reports/frontend_report.md'] },
  },
  reviewer: { 'PLAN-REVIEW': { files: ['design/plan_review.md'], gate: 5 }, 'CODE-REVIEW': { files: ['reports/review_report.md'], gate: 8 } },
  'qa-tester': { QA: { files: ['reports/qa_report.md'], gate: 9 } },
};

function inferMode(role, phase) {
  const p = Number(phase);
  if (role === 'planner') return p === 2 ? 'PLAN' : 'PLAN-REVISION';
  if (role === 'backend-dev' || role === 'frontend-dev') return p === 3 || p === 4 || p === 5 ? 'DESIGN' : p === 6 || p === 7 ? 'BUILD' : 'FIX';
  if (role === 'reviewer') return p === 5 ? 'PLAN-REVIEW' : 'CODE-REVIEW';
  if (role === 'qa-tester') return 'QA';
  return '';
}

function mtime(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function newestUnder(dir) {
  let best = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const name of fs.readdirSync(dir)) best = Math.max(best, mtime(path.join(dir, name)));
  return best;
}

function main() {
  const input = C.readHookInput();
  const role = C.roleOf(input.agent_type);
  if (!role) return;
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id, agentType: input.agent_type });
  if (!run) return;
  const f = run.state.fields;
  const agentsFile = path.join(C.runDir(run.root), 'agents.json');
  const agents = C.readJson(agentsFile, {});
  const id = input.agent_id || '';
  const rec = agents[id] || { role, phase: f.phase, mode: f.mode, started_at: 0, blocks: 0 };
  const mode = String(rec.mode || f.mode || inferMode(role, rec.phase || f.phase)).toUpperCase();
  const spec = (EXPECT[role] || {})[mode];
  if (!spec) {
    C.appendLog(run.root, `${role} (stop)`, `phase ${rec.phase} ${mode}`, '-', 'finished (no artifact rule for this mode)');
    return;
  }

  const fdir = C.factoryDir(run.root);
  const since = Number(rec.started_at || 0) - 2000;
  const problems = [];
  for (const rel of spec.files || []) {
    const abs = path.join(fdir, rel);
    if (!fs.existsSync(abs)) problems.push(`missing .factory/${rel}`);
    else if (since > 0 && mtime(abs) < since) problems.push(`.factory/${rel} was not written during this task (stale file from an earlier step)`);
  }
  if (spec.anyOf && since > 0) {
    const fresh = spec.anyOf.some((d) => newestUnder(path.join(fdir, d)) >= since);
    if (!fresh) problems.push(`none of the files under .factory/${spec.anyOf.join(', ')} were updated during this task`);
  }
  if (mode === 'FIX') {
    const text = fs.existsSync(path.join(fdir, spec.files[0])) ? fs.readFileSync(path.join(fdir, spec.files[0]), 'utf8') : '';
    if (!/^#+\s*Fix round/im.test(text)) problems.push(`.factory/${spec.files[0]} has no "## Fix round N" section mapping finding ids to changes`);
  }
  if (spec.gate !== undefined) {
    const g = G.checkGate(run.root, spec.gate);
    problems.push(...g.problems);
  }

  if (!problems.length) {
    C.appendLog(run.root, `${role} (stop)`, `phase ${rec.phase} ${mode}`, (spec.files || spec.anyOf).join(', '), 'finished; artifact check passed');
    delete agents[id];
    C.writeJson(agentsFile, agents);
    return;
  }

  rec.blocks = Number(rec.blocks || 0) + 1;
  agents[id] = rec;
  C.writeJson(agentsFile, agents);
  if (rec.blocks > MAX_BLOCKS) {
    C.appendLog(run.root, `${role} (stop)`, `phase ${rec.phase} ${mode}`, '-', `finished with artifact problems after ${MAX_BLOCKS} retries: ${problems.join('; ')}`);
    return;
  }
  C.appendLog(run.root, `${role} (stop blocked)`, `phase ${rec.phase} ${mode}`, '-', problems.join('; '));
  C.emit({
    decision: 'block',
    reason:
      `[factory] You cannot finish yet (${mode}). Fix these problems with your output files, then finish again:\n` +
      problems.map((p) => `- ${p}`).join('\n') +
      '\nWrite only the files your role owns. If something is truly impossible, write that explanation INTO the required file (with the AC ids it affects) instead of skipping it.',
  });
}

try {
  main();
} catch (e) {
  process.stderr.write(`factory subagent-gate: ${e.message}\n`);
}
process.exit(0);
