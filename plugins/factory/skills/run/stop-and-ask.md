# Stop-and-ask

Pause the pipeline and hand control to the user ONLY for:
1. Requirements too ambiguous to plan (Phase 0, or planner BLOCKING questions)
2. A BLOCKING item in NEEDS-HUMAN-INPUT (Phase 1, or discovered later)
3. A loop exceeding its round cap or the total-round cap (`F state bump` exits non-zero)
4. A RISK-flagged destructive/irreversible step that is not yet approved
5. A gate that still fails after one re-delegation, or a script that cannot run (exit 2)
6. Scope violation: empty repo, no commits, not an existing project, or a from-scratch request
7. The repo cannot be located or cloned, or the issue text cannot be fetched and the message does not contain the requirement
Everything else: decide and continue autonomously.

## How to stop
1. `F state set status=awaiting-human "awaiting=<one-line reason>"` (also `F app stop` if services are running)
2. `F log "orchestrator" "<inputs>" "-" "STOP: <reason>"`
3. Send the message below and end your turn.

## Message format
```
FACTORY PAUSED - Phase <N> <name>
Reason: <one line>

What I need from you:
1. <specific question or action, with options if possible>
2. ...

Context: <paths to the relevant .factory files>
Continue by replying here, or later with: /factory:run resume
```

## When the user answers
- In the same session: record the answer (append to `.factory/request.md` under `## Clarifications`, or to the relevant file), `F state set status=running awaiting=`, and continue from the paused phase.
- If the user raises a round cap ("allow one more round"), `F state set cap_<counter>=<new value>` (and `cap_total_rounds` if needed), then continue.
- In a new session: the user runs `/factory:run resume`.
