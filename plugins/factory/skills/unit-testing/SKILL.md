---
name: unit-testing
description: Stack-neutral unit-testing strategy for factory runs. Use when adding or reviewing unit/component tests for a change in an existing repo - what to test per acceptance criterion, where tests go, how to keep them meaningful, and how to read test results.
user-invocable: false
---

# Unit-testing strategy

## Follow the repo first
Use the existing test framework, file location, naming, fixtures/factories, mocking approach and assertion style. Copy the structure of the nearest existing test. Run tests only with the `unit_test` command from `project.md`. If the repo already does it differently from anything below, follow the repo.

## What to test
- At least one test per AC that the unit level can observe; name or tag tests with the AC id if the repo style allows (e.g. in the test name).
- Happy path, each validation/error branch, boundary values, and the empty case.
- For bug fixes: the regression test (fails before, passes after).
- Existing behaviour the change could break: keep existing tests green; add one if the area had none.

## Make tests meaningful
- Assert observable outcomes (return values, state changes, emitted calls at boundaries), not private internals.
- Mock only at system boundaries (network, clock, filesystem, external services, randomness). Do not mock the unit under test.
- Deterministic: no real time, network, or order dependence. Use the repo's existing fake/clock helpers.
- One reason to fail per test; descriptive names that read as behaviour.
- A test that would still pass with the change reverted is not a test of the change.

## Running and reading results
- Prefer running the narrowest scope first (the touched files/package), then the full configured suite before reporting done.
- Record command, pass/fail/skip counts, and failing test names with the key error line.
- Pre-existing failures: compare with the baseline taken before any change (`.factory/reports/baseline_report.md`, full logs in `.factory/reports/verify_logs/baseline/`). A failure that is in the baseline log is pre-existing: report it by name, never hide or skip it. A failure not in the baseline is yours.
- `NOT CONFIGURED` unit_test means: say so in the report; do not invent a command.

## Do not
- Delete, skip or weaken existing tests to get green
- Add a new test framework when one exists
- Snapshot large outputs as a substitute for assertions (unless that is the repo's established practice)
