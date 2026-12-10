#!/usr/bin/env node
'use strict';
// Stop hook. Silent unless this session owns a factory run whose status is `finishing`.
// Then it re-runs final verification: PASS -> run marked done, stop allowed;
// FAIL -> stop blocked with the failures (the run goes back to phase 10), at most
// cap_stop_attempts times, after which control is handed to the human.

const C = require('../lib/core');
const V = require('../lib/verify');

async function main() {
  const input = C.readHookInput();
  const run = C.resolveRun({ cwd: input.cwd, sessionId: input.session_id, agentType: input.agent_type });
  if (!run || !C.runAppliesTo(run, input) || C.isFactoryAgent(input.agent_type)) return;
  const st = run.state;
  if (st.fields.status !== 'finishing') return;
  // Background work still pending: the session is pausing, not finishing. Check again on the next stop.
  if (Array.isArray(input.background_tasks) && input.background_tasks.length) return;

  const attempts = Number(st.fields.stop_attempts || 0);
  const cap = Number(st.fields.cap_stop_attempts || 3);
  if (attempts >= cap) {
    st.fields.status = 'awaiting-human';
    st.fields.awaiting = `final verification still failing after ${attempts} attempts`;
    C.writeState(run.root, st);
    C.appendLog(run.root, 'stop-gate hook', 'verify', 'reports/verify_report.md', `cap reached (${attempts}); handed to human`);
    C.emit({ systemMessage: `Factory: final verification still fails after ${attempts} attempts. See .factory/reports/verify_report.md, then /factory:run resume.` });
    return;
  }

  const res = await V.verify(run.root, { baseline: false });
  const fresh = C.readState(run.root) || st;
  if (res.exit === 0) {
    fresh.fields.status = 'done';
    fresh.fields.stop_attempts = '0';
    C.writeState(run.root, fresh);
    C.appendLog(run.root, 'stop-gate hook', 'verify', 'reports/verify_report.md', 'PASS; run marked done');
    C.emit({ systemMessage: 'Factory: final verification re-run by the Stop hook passed. Run marked done.' });
    return;
  }

  fresh.fields.stop_attempts = String(attempts + 1);
  fresh.fields.status = 'running';
  fresh.fields.phase = '10';
  C.writeState(run.root, fresh);
  C.appendLog(run.root, 'stop-gate hook', 'verify', 'reports/verify_report.md', `FAIL (attempt ${attempts + 1}/${cap}); sent back to phase 10`);

  const failures = res.summary
    ? res.summary.results.filter((r) => r.class === 'regression').map((r) => `- ${r.step}: ${r.note || 'failed'} (\`${r.command}\`)`).join('\n')
    : String(res.error || 'verify could not run');
  const repeat = input.stop_hook_active ? ' This is a repeat block: if you cannot route a fix, set status awaiting-human and ask the user.' : '';
  C.emit(
    ({
      decision: 'block',
      reason:
        `Factory final verification failed (attempt ${attempts + 1}/${cap}); the run is back in phase 10.\n${failures}\n` +
        `Details: .factory/reports/verify_report.md. Route each failure to the owning dev agent in FIX mode (never fix code yourself), ` +
        `commit, re-run \`factory verify\`, then set status=finishing again.${repeat}`,
    })
  );
}

main()
  .catch((e) => process.stderr.write(`factory stop-gate: ${e.message}\n`))
  .finally(() => process.exit(0));
