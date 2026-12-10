---
name: bugfix-regression
description: Bug-fix and regression-test methodology for factory runs. Use when the request is a bug or issue in an existing repo - to plan reproduction steps and suspected areas, and to implement a failing regression test first, then the minimal fix.
user-invocable: false
---

# Bug-fix and regression-test method

## Planning (planner)
- Reproduction steps: exact preconditions, inputs and actions, expected vs actual.
- Suspected area(s): name files/modules you found by reading code, with the reasoning ("error message originates in X", "only path that writes Y").
- Mandatory AC: `AC-n: Given the reproduction preconditions, When the regression test runs before the fix, Then it fails; and after the fix it passes.`
- Add ACs that the surrounding behaviour still works (no collateral changes).
- If you cannot form a plausible reproduction from the report, that is a BLOCKING open question.

## Implementing (dev agents)
1. Reproduce first: write the smallest automated test at the lowest level that shows the bug, in the repo's existing test style and location.
2. Run it and capture the failing output (command + key lines) for the report. A test that passes before the fix does not reproduce the bug; rethink.
3. Find the root cause, not the symptom. Write one sentence: "The bug happens because ...".
4. Apply the minimal fix at the root cause. No refactors riding along.
5. Re-run the regression test (passes) and the surrounding suite (still passes).
6. Search for the same pattern elsewhere; report other occurrences as notes, do not fix them unless the plan says so.

## Report section (add to backend/frontend report)
```
## Regression evidence
- Test: <path>::<name>
- Before fix: FAIL - <key output line>
- After fix: PASS
- Root cause: <one sentence>
```

## Rules
- Never "fix" by deleting, skipping or loosening an existing test.
- If the bug cannot be reproduced in tests (environment-only), say so and describe what was verified instead.
- If the repo already has a regression-test convention (folder, naming, issue-id tags), follow the repo.
