# <Short title of the change>

<Closes #<n> - only when the run came from an issue>

## Summary
<2-4 sentences: what changed and why, for the client/reviewer>

Request type: <type> - Branch: `<branch>` - Base: `<base_branch>`

## Changes
- <area>: <what changed>

## Acceptance criteria verification
Every AC from the plan appears here (the Phase 11 gate checks this).

| AC | Description | Verified by (unit test / QA scenario + screenshot / verify step) | Result |
| -- | ----------- | ---------------------------------------------------------------- | ------ |
| AC-1 | | | PASS / FAIL / BLOCKED (reason) |

## Final verification (compared with the baseline taken before any change)
| Check | Result |
| ----- | ------ |
| install | PASS / FAIL / not configured |
| lint | |
| typecheck | |
| build | |
| unit tests | |
| e2e | |

Pre-existing failures (already failing before this change): <list or "None">

## Deviations from plan
- <deviation and reason> (or "None")

## Risks
- <RISK item and how it was handled> (or "None")

## Needs your attention
- <NEEDS-HUMAN-INPUT items, BLOCKED QA scenarios, not-verified checks, non-blocking review notes>

## How to test manually
1. ...
