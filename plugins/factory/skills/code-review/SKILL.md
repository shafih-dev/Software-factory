---
name: code-review
description: Stack-neutral code-review checklist for factory runs, including security basics, scope creep and unrelated-change detection. Use when reviewing a diff or a design in an existing repo against acceptance criteria and producing severity-ranked findings.
user-invocable: false
---

# Code review

## Follow the repo first
Judge code against the repo's own conventions, lint rules and patterns, not personal taste. If the repo already does something differently from this checklist, follow the repo (unless it is a security issue; then report it as non-blocking "pre-existing").

## Severity
- **Blocking**: an AC not met or untested; failing tests/lint/typecheck; incorrect behaviour; security issue; data-loss risk; secrets in diff; contract mismatch; unrelated changes that alter behaviour; destructive step not flagged RISK.
- **Non-blocking**: readability, naming, minor duplication, optional hardening, missing nice-to-have test. Never block on style the linter accepts.

Every finding cites `file:line`, maps to an AC id or a checklist item (CR-n or a section below), and states the expected minimal change.

## Checklist
### Requirements
- [ ] Each AC implemented and covered by at least one meaningful test
- [ ] Bug fix: regression test exists and the report shows fail-before / pass-after
- [ ] Behaviour matches plan/contract.md and the interface spec

### Correctness
- [ ] Edge cases: empty, null/missing, boundaries, duplicates, concurrency where relevant
- [ ] Errors handled in the repo's style; no swallowed errors
- [ ] No leftover debug output, commented-out code, TODOs introduced without reason

### Scope
- [ ] Only files the design needs are changed; no drive-by refactors, renames, mass formatting
- [ ] No unrelated dependency, config or lockfile churn
- [ ] Generated/vendored files not hand-edited

### Contracts and data
- [ ] Existing API contracts unchanged (paths, fields, types, status codes, error shapes), or the change is an approved RISK item; contract files diffed against base
- [ ] Schema/migration/query changes follow the engine skill named in project.md (indexes for new queries and foreign keys, safe migration steps, no N+1)
- [ ] Auth/permission/input-handling changes pass the `factory:backend-security` review checklist
- [ ] Firebase: rules changes and new collections/fields audited with `factory:db-firebase-rules-audit`; no `firebase deploy` or provisioning in scripts the change adds

### Conventions
- [ ] Follows existing layout, naming, patterns; lint/format/typecheck clean
- [ ] Tests follow the existing test style and location

### Security basics
See `security.md`. Any hit there is blocking unless clearly pre-existing.

## Reading the diff
- Review `git diff <base>...HEAD` plus uncommitted changes. Compare test/lint results with the baseline (`.factory/reports/baseline_report.md`): only new failures are caused by this change. Note every changed file; any file not explained by a report or design is a scope finding.
- Read tests before implementation: do they prove the ACs?
