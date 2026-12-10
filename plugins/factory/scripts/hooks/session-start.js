#!/usr/bin/env node
'use strict';
// SessionStart hook. If an unfinished factory run belongs to this session (resume, compaction)
// re-inject where the pipeline stands so the orchestrator can continue without guessing.
// If a run exists here but belongs to another session, tell Claude how the user can resume it.

const fs = require('fs');
const path = require('path');
const C = require('../lib/core');

function lastLog(root, n) {
  const f = path.join(C.factoryDir(root), 'log.md');
  if (!fs.existsSync(f)) return '';
  return fs.readFileSync(f, 'utf8').split(/\n(?=## )/).slice(-n).join('\n').trim();
}

function main() {
  const input = C.readHookInput();
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id });
  if (!run) return;
  const f = run.state.fields;
  const own = input.session_id && f.session_id === input.session_id;
  const pluginRoot = (process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '..', '..')).replace(/\\/g, '/');
  let ctx;
  if (own) {
    ctx = [
      `FACTORY RUN IN PROGRESS (this session is the orchestrator; event: ${input.source || input.hook_event_name || 'start'}).`,
      `- Repo root: ${run.root.replace(/\\/g, '/')}   branch ${f.branch} (base ${f.base_branch})`,
      `- Status: ${f.status}${f.awaiting ? ` - awaiting human: ${f.awaiting}` : ''}`,
      `- Current phase: ${f.phase}${f.mode ? ` (${f.mode})` : ''}; done phases: ${f.done_phases || '-'}; skipped stages: ${f.skip || '-'}`,
      `- Rounds: plan_review ${f.round_plan_review}/${f.cap_plan_review}, code_review ${f.round_code_review}/${f.cap_code_review}, qa ${f.round_qa}/${f.cap_qa}, verify ${f.round_verify}/${f.cap_verify}, total ${f.total_rounds}/${f.cap_total_rounds}`,
      `- Phase instructions: ${pluginRoot}/skills/run/phases.md (re-read the section for the current phase before acting).`,
      `- Factory CLI: node "${pluginRoot}/scripts/factory.js" <command>`,
      'You are the orchestrator: never write application code; delegate to factory agents; gates decide.',
      '',
      'Recent log:',
      lastLog(run.root, 4),
    ].join('\n');
  } else {
    ctx =
      `Note: an unfinished software-factory run exists in ${run.root.replace(/\\/g, '/')} (status ${f.status}, phase ${f.phase}, branch ${f.branch}). ` +
      'It belongs to another session. If the user wants to continue it, they run /factory:run resume. Do not modify that repo otherwise.';
  }
  C.emit({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: ctx } });
}

try {
  main();
} catch (e) {
  process.stderr.write(`factory session-start: ${e.message}\n`);
}
process.exit(0);
