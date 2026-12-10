#!/usr/bin/env node
'use strict';
// SubagentStart hook (matcher: factory agents). Records when each factory agent started
// (the SubagentStop gate uses it to require FRESH artifacts) and injects the run context:
// repo root, branch, phase/mode and the absolute path of the factory CLI.

const path = require('path');
const C = require('../lib/core');

function main() {
  const input = C.readHookInput();
  const role = C.roleOf(input.agent_type);
  if (!role) return;
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id, agentType: input.agent_type });
  if (!run) return;
  const f = run.state.fields;
  const file = path.join(C.runDir(run.root), 'agents.json');
  const rec = C.readJson(file, {});
  const id = input.agent_id || `${role}-${Date.now()}`;
  rec[id] = { role, phase: f.phase, mode: f.mode, started_at: Date.now(), blocks: 0 };
  C.writeJson(file, rec);
  C.appendLog(run.root, `${role} (start)`, `phase ${f.phase} ${f.mode || ''}`.trim(), '-', 'started');

  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || path.resolve(__dirname, '..', '..');
  const cli = `node "${path.join(pluginRoot, 'scripts', 'factory.js').replace(/\\/g, '/')}"`;
  const ctx = [
    'FACTORY RUN CONTEXT (injected by the factory plugin)',
    `- Repo root: ${run.root.replace(/\\/g, '/')}  (run every shell command from here. Use whichever shell tool you have: Bash -> cd "<root>" && <cmd>; PowerShell -> Set-Location "<root>"; <cmd>  (Windows PowerShell has no &&))`,
    `- Branch: ${f.branch} (base ${f.base_branch})  Phase: ${f.phase}  Mode: ${f.mode || '(see task)'}  Request type: ${f.request_type || '-'}`,
    `- Artifacts: ${run.root.replace(/\\/g, '/')}/.factory/  (paths in your task are relative to the repo root)`,
    `- Factory CLI: ${cli} <command>   e.g. \`app start\`, \`app status\`, \`app stop\`, \`browser batch "open <url>" "snapshot -i" ...\`, \`commands\`, \`gate <N>\``,
    '- Your output files are checked automatically when you finish: if a required file is missing, stale or lacks AC ids, you will be asked to continue.',
  ].join('\n');
  C.emit({ hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: ctx } });
}

try {
  main();
} catch (e) {
  process.stderr.write(`factory subagent-start: ${e.message}\n`);
}
process.exit(0);
