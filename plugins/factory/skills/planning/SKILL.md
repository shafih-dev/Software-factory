---
name: planning
description: Factory pipeline planning rules. Use when writing high-level change plans with numbered Given/When/Then acceptance criteria (AC-n), a frontend/backend contract, a review checklist, QA scenarios and a stage manifest for a change to an existing repo.
user-invocable: false
---

# Writing high-level plans with testable acceptance criteria

Plans say WHAT and WHY. Designs (later, by dev agents) say HOW.

## Rules
- No code, pseudo-code, file-by-file edits or new technologies. Name existing modules/areas only to locate the change.
- One behaviour = one AC id, used identically in every file. Number globally: AC-1, AC-2, ...
- Each AC is testable from outside: `Given <state>, When <action>, Then <observable result>`. Avoid "should work", "properly", "fast"; quantify or name the observable.
- Cover: happy path, each validation/error case the user can trigger, permissions/roles if relevant, empty states, and preservation of existing behaviour ("existing X still works").
- Derive `code_review.md` and `qa_test.md` from requirements, not from guesses about implementation.
- Every assumption you make is written down under "Assumptions". Anything you cannot assume safely is an open question.
- Keep plans short: a small request should produce a small plan. Skip stages honestly.
- If the repo already plans or specifies work in a different established format (e.g. existing spec docs), follow the repo's format inside these files.

## Files and templates
See `templates.md` for the exact skeleton of each file:
`backend.md`, `frontend.md`, `contract.md`, `code_review.md`, `qa_test.md`, `manifest.md`.

## Manifest line format (machine-read; keep exact)
```
- backend: REQUIRED - <reason>
- frontend: SKIP - <reason>
- contract: SKIP - <reason>
- qa: REQUIRED - <reason>
```
Stage keys: `backend`, `frontend`, `contract`, `qa`. `code_review` is never skipped.
A skipped stage's plan file still exists with one line: `Skipped: <reason>`.
RISK lines: `- RISK: <what is destructive/irreversible> - <affected data/system> - <mitigation>`.

The `## AC index` table is machine-read too: one row per AC, `| AC-n | <summary> | <owner stage> |` where owner stage is `backend`, `frontend` or `backend, frontend`. The factory gates check that every AC owned by a stage appears in that stage's design and report, every AC in `qa_test.md` gets a QA result, and every AC appears in the PR summary. `## Open questions (BLOCKING)` contains `None` when there are none.

## Choosing QA type per scenario
- browser: user-visible UI flows, when the app can run locally with a URL
- API-call: server behaviour reachable over a local interface without UI
- CLI-run: command-line tools, scripts, jobs, libraries exercised via their entry command or test harness
Prefer the cheapest type that observes the AC. If nothing can run locally, say so; the AC is then verified by unit tests and noted as a gap.
