#!/usr/bin/env node
'use strict';
// SessionEnd hook. Stops any local services the factory started for runs owned by this
// session, so no dev servers are left running, and notes the interruption in the run log.

const C = require('../lib/core');
const App = require('../lib/app');

function main() {
  const input = C.readHookInput();
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id });
  if (!run || run.state.fields.session_id !== input.session_id) return;
  const res = App.stop(run.root);
  if (run.state.fields.status === 'running') {
    C.appendLog(run.root, 'session-end hook', '-', '-', `session ended during phase ${run.state.fields.phase}; continue with /factory:run resume${res.stopped.length ? `; stopped ${res.stopped.join(', ')}` : ''}`);
  }
}

try {
  main();
} catch (e) {
  process.stderr.write(`factory session-end: ${e.message}\n`);
}
process.exit(0);
