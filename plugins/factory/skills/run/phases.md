# Phase instructions

`F` = `node "<plugin root>/scripts/factory.js"` (see SKILL.md). Paths below are relative to the repo root.

## Delegation prompt template (every specialist)

```
FACTORY TASK - Phase <N> <name> - MODE: <PLAN|PLAN-REVISION|DESIGN|BUILD|FIX|PLAN-REVIEW|CODE-REVIEW|QA> - round <r>
Repo root: <absolute path>    Branch: <branch>    Base branch: <base_branch>
Request type: <request_type>
Read:
- .factory/<path>
- ...
Write:
- .factory/<path>   (plus repo code/tests if MODE is BUILD/FIX, or test files if QA)
Findings to address (FIX / revision only): <ids> in .factory/<report path>
Constraints: follow .factory/project.md (commands, conventions, stack skills); minimal footprint; no commits; no secrets.
Finish with a summary of 15 lines or fewer: files written, verdict/tests, ACs covered, open items.
```

Before each delegation: `F state set phase=<N> mode=<MODE>`.

---

## Phase 0 - Intake (you)
1. Scope check: a request to create a new project/app from scratch or to choose a stack is out of scope: say so and end.
2. Extract from the message: the requirements text, an optional repository URL, an optional issue URL.
3. Pick a short slug (2-5 words, kebab-case) from the requirements (or the issue title).
4. `F init --session ${CLAUDE_SESSION_ID} --slug <slug> [--repo <url>] [--issue <url>]`. It finds the repo (current folder, existing clone, or clones it), checks it has commits and a clean tree, fast-forwards an existing clean clone to its upstream, creates branch `factory/<slug>`, creates `.factory/` (git-excluded), seeds `state.md` and registers this session. If `ok: false`, relay `stop` in the stop-and-ask format and end.
5. Change into `root` from the init output (`cd "<root>"` in Bash, `Set-Location "<root>"` in PowerShell). From now on every command runs there.
6. If `issue.ok` is false for a given issue URL, ask the user to paste the issue text (stop-and-ask) unless the message already contains the full requirement.
7. Classify: `feature-change`, `bug-fix` or `refactor/other`. `F state set request_type=<type>`.
8. Write `.factory/request.md` from `templates/request.md`: verbatim text, issue reference, cleaned requirements as numbered testable statements, assumptions, open questions.
9. If the core behaviour is too ambiguous to write testable outcomes, stop-and-ask.
10. Note tool facts from the init output for later: `tools.gh_authenticated`, `pr_cli`, `has_remote`.
11. `F gate 0`, `F state done 0`, log.

## Phase 1 - Discovery + baseline (you)
1. Invoke the `factory:discover-stack` skill with the Skill tool and follow it. It writes `.factory/project.md`, including the `factory-commands` block.
2. Baseline: `F verify --baseline`. It runs install, lint, typecheck, build, unit tests and e2e on the UNTOUCHED base and writes `reports/baseline_report.md`.
   - A step that fails because the COMMAND is wrong (not found, wrong folder, wrong script name): fix that command in `project.md` from the evidence and re-run the baseline once.
   - A step that fails because the repo is already broken: keep it; it is recorded as pre-existing. Mention it in `project.md` under "Notes and conflicts".
   - A step that fails because of missing env values, services or credentials: add a NEEDS-HUMAN-INPUT row.
3. If `dev_server` is configured: `F app start`, check every service is `ready`, then `F app stop`. Not ready = add the reason (log tail) to NEEDS-HUMAN-INPUT.
4. Any BLOCKING item in NEEDS-HUMAN-INPUT: stop-and-ask (typical: create `.env` from the example, start a database, provide a test account). NON-BLOCKING items go into the PR summary later.
5. `F gate 1`, done 1, log.

## Phase 2 - Planning (factory:planner, MODE PLAN)
- Read: `.factory/request.md`, `.factory/issue.md` (if present), `.factory/project.md`, `.factory/reports/baseline_report.md`. Write: `.factory/plan/{backend,frontend,contract,code_review,qa_test,manifest}.md`.
- After it returns: `F gate 2`. Then read `plan/manifest.md`:
  - `## Open questions (BLOCKING)` not "None": stop-and-ask.
  - Any `RISK:` line and `risk_approved` is not `yes`: stop-and-ask for approval of each RISK item. On approval `F state set risk_approved=yes`; if declined, ask whether to re-plan without it or abort.
  - Record skips: `F state set skip=<comma list of SKIP stages>` (backend, frontend, contract, qa).
- Done 2, log.

## Phase 3 - Backend design (factory:backend-dev, MODE DESIGN)
- Skip (done 3 + log "skipped") if backend is SKIP.
- Read: `plan/backend.md`, `plan/contract.md`, `project.md`. Write: `design/backend_implementation.md` (must contain `## Interface spec` unless contract is SKIP).
- Gate 3, done 3, log.

## Phase 4 - Frontend design (factory:frontend-dev, MODE DESIGN)
- Skip if frontend is SKIP.
- Read: `plan/frontend.md`, `plan/contract.md`, `design/backend_implementation.md` (Interface spec section), `project.md`. Write: `design/frontend_implementation.md`.
- The frontend dev records the design direction and a wiring snapshot of the UI files it will change (`factory:frontend-design`).
- Gate 4, done 4, log.

## Phase 5 - Plan review (factory:reviewer, MODE PLAN-REVIEW) - loop, cap `plan_review`
- Read: `plan/*`, `design/*`, `project.md`. Write: `design/plan_review.md`.
- Gate 5. PASS: done 5, log, continue.
- FAIL: `F state bump plan_review` (non-zero: stop-and-ask). Route blocking findings by owner:
  planner -> MODE PLAN-REVISION (rewrites the affected plan files); backend-dev / frontend-dev -> MODE DESIGN (revision).
  If the backend interface spec changed, also send frontend-dev a DESIGN revision to re-align. Contract gaps listed by frontend-dev are findings for backend-dev. Re-run Phase 5.

## Phase 6 - Backend build (factory:backend-dev, MODE BUILD)
- Skip if backend is SKIP.
- Read: `design/backend_implementation.md`, `project.md`. Write: code + unit tests, `reports/backend_report.md`.
- Gate 6, checkpoint commit, done 6, log.

## Phase 7 - Frontend build (factory:frontend-dev, MODE BUILD)
- Skip if frontend is SKIP.
- Before delegating, if backend was built and `dev_server` is configured: `F app start` so the frontend dev can work against the running backend (it can also run `app start/status` itself).
- Read: `design/frontend_implementation.md`, `project.md`, `reports/backend_report.md`. Write: code + unit tests, `reports/frontend_report.md`, `reports/design_report.md` (from `factory design check`, Impeccable detector: new findings only, wiring kept).
- Gate 7 (needs `Verdict: PASS` in the design report), checkpoint commit, done 7, log.

## Phase 8 - Code review (factory:reviewer, MODE CODE-REVIEW) - loop, cap `code_review`
- Read: `git diff <base_branch>...HEAD`, `plan/code_review.md`, `plan/*`, `reports/*_report.md`, `reports/baseline_report.md`, `project.md`. Write: `reports/review_report.md`.
- Gate 8. PASS: done 8, log.
- FAIL: `F state bump code_review` (non-zero: stop-and-ask). Send `B-*` findings to owners in MODE FIX (backend first). Checkpoint commit after fixes. Re-run Phase 8 (the reviewer gets the previous report and marks each id RESOLVED / NOT RESOLVED).

## Phase 9 - QA testing (factory:qa-tester, MODE QA) - loop, cap `qa`
- Skip if qa is SKIP (verify still runs).
- Read: `plan/qa_test.md`, `project.md`, `reports/*_report.md`. Write: e2e tests in the repo, `reports/qa_report.md`, `reports/screenshots/`.
- Gate 9, then checkpoint commit (commits the new e2e tests). PASS: done 9, log.
- FAIL: `F state bump qa` (non-zero: stop-and-ask). Send `Q-*` defects to owners in MODE FIX, checkpoint commit, re-run Phase 9.
- BLOCKED scenarios caused by missing human input do not loop; list them for the PR summary.
- When QA is done: `F app stop`.

## Phase 10 - Final verify (you) - loop, cap `verify`
1. `F verify`. It writes `reports/verify_report.md`, comparing with the baseline.
2. Exit 0: done 10, log. NOT CONFIGURED / NOT RUN steps stay "not verified" everywhere, never "passed". Pre-existing failures are reported as pre-existing.
3. Exit 1 (regressions): `F state bump verify` (non-zero: stop-and-ask). Decide the owner of each regression from its log (`reports/verify_logs/final/<step>.log`) and the files involved; send to the dev agent(s) in MODE FIX with the log path. Checkpoint commit, re-run Phase 10.
4. Exit 2 (cannot run): stop-and-ask.

## Phase 11 - Ship (you)
1. `F trace` for the AC matrix. Write `.factory/pr_summary.md` from `templates/pr_summary.md`: what changed, EVERY AC with its evidence (unit test name, QA scenario + screenshot, verify step), deviations, risks, pre-existing failures, not-verified checks, NEEDS-HUMAN-INPUT. If the run came from an issue, include `Closes #<n>`.
2. `F gate 11` (every AC must appear in the summary).
3. Final commit of remaining changes (add, then commit).
4. Publish, best available option:
   - `has_remote: yes`: `git push -u origin <branch>` (never the default branch, never force).
     - Push OK and `pr_cli: gh`: `gh pr create --draft --base <base_branch> --head <branch> --title "<title>" --body-file .factory/pr_summary.md`. `F state set pr_url=<url>`.
     - Push OK, no authenticated PR CLI, GitHub remote: give the user the compare link `https://github.com/<owner>/<repo>/compare/<base_branch>...<branch>?expand=1` and say the PR body is in `.factory/pr_summary.md`.
     - Push failed (no rights/credentials): local commit only; say so.
   - No remote: local commit only.
5. `F state done 11`, log, then `F state set status=finishing`.
6. Final chat message (short): repo + branch, commit(s), PR link / compare link / "local only", AC table (AC - evidence - result), verify results (pass / fail / pre-existing / not verified), deviations, unresolved items, NEEDS-HUMAN-INPUT. Mention that the Stop hook now re-runs final verification.
7. End your turn. If the Stop hook blocks with failures, the run is back in Phase 10: route the failures (never fix yourself), re-verify, then set `status=finishing` again.
