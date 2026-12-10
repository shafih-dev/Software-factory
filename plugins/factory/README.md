# Software Factory (Claude Code plugin)

A stack-independent, multi-agent delivery pipeline for changing a client's **existing** repository: implement a requirement, change a feature or fix a bug. You give it the requirements (and optionally the repo or issue URL); it delivers a branch with commits, a baseline-compared verification report, a PR summary with every acceptance criterion and its evidence, and a draft PR when possible.

New projects, scaffolding and stack selection are out of scope by design.

## Usage

Open Claude Code in the client repo, or in a workspace folder such as `C:\clients`, and type:

```
/factory:run Add a "forgot password" link on the login page that emails a reset link ...
/factory:run Fix the issue https://github.com/acme/shop/issues/42
/factory:run <requirements> https://github.com/acme/shop
```

| Input | What the factory does |
| --- | --- |
| requirements only | uses the repo in the current folder (or the only repo inside it) |
| requirements + repo URL | uses that repo if it is already here (current folder or a clone in this folder), otherwise clones it into this folder |
| issue URL | as above for the issue's repo; fetches the issue text and comments into `.factory/issue.md`; the PR says `Closes #n` |

| Command | Effect |
| --- | --- |
| `/factory:run <text>` | start a new run (branch `factory/<slug>`) |
| `/factory:run resume` | continue an unfinished run (new session OK) |
| `/factory:run status` | phase, counters, last log entries, pause reason |
| `/factory:run abort` | mark the run aborted, stop services; the branch is left as is |

On Windows the factory works with either shell tool (Bash/Git Bash or PowerShell); agents get both, and all pre-approved commands exist in both forms.

The run pauses and asks you only when it must (see "Stop-and-ask"). Answer in the chat; the run continues.

## Phase flow

| # | Phase | Who | Output (in `.factory/` of the repo) |
|---|-------|-----|------------------------|
| 0 | Intake | orchestrator + `factory init` | `request.md`, `issue.md`, `state.md`, branch |
| 1 | Discovery + baseline | orchestrator + `discover-stack` skill + `factory verify --baseline` | `project.md`, `reports/baseline_report.md` |
| 2 | Planning | `factory:planner` (opus) | `plan/{backend,frontend,contract,code_review,qa_test,manifest}.md` |
| 3 | Backend design | `factory:backend-dev` | `design/backend_implementation.md` (with exact interface spec) |
| 4 | Frontend design | `factory:frontend-dev` | `design/frontend_implementation.md` |
| 5 | Plan review (max 2 rounds) | `factory:reviewer` (opus) | `design/plan_review.md` |
| 6 | Backend build | `factory:backend-dev` | code + unit tests, `reports/backend_report.md` |
| 7 | Frontend build | `factory:frontend-dev` (runs against the real backend) | code + unit tests, `reports/frontend_report.md` |
| 8 | Code review (max 3 rounds) | `factory:reviewer` | `reports/review_report.md` |
| 9 | QA (max 3 rounds) | `factory:qa-tester` (browser/API/CLI) | e2e tests in the repo, `reports/qa_report.md`, `reports/screenshots/` |
| 10 | Final verify (max 2 rounds) | `factory verify` | `reports/verify_report.md`, `reports/verify_logs/` |
| 11 | Ship | orchestrator | `pr_summary.md`, commit, push, draft PR (or compare link / local commit) |

Stages marked `SKIP` in `plan/manifest.md` are skipped (e.g. a backend-only bug fix skips 4 and 7). The total number of fix rounds per run is capped at 8.

**Baseline.** Right after discovery the factory runs install, lint, typecheck, build, unit tests and e2e on the untouched code. This proves the discovered commands work before any planning happens, and records what was already broken. The final verify fails only on regressions: steps that passed at baseline and fail now, or steps that were failing and show new failure lines. Pre-existing failures are reported as such. Missing commands are always "not verified", never a pass.

**Done** is decided by scripts, not by agents: phase gates check the artifacts (including that every acceptance criterion is traced through design, reports, QA and the PR summary), and the Stop hook re-runs the final verification before the run can be marked done.

## How it is built

```
plugins/factory/
├── .claude-plugin/plugin.json   manifest
├── agents/                      planner, backend-dev, frontend-dev, reviewer, qa-tester  (factory:<name>)
├── skills/                      run (orchestrator), discover-stack, planning, api-contracts, database-migrations, frontend-design,
│                                backend-security, ui-ux, unit-testing, e2e-testing, code-review, bugfix-regression,
│                                db-postgres, db-mysql, db-mongodb-{schema,queries,connection,search}, stack-skill-template
├── hooks/hooks.json             all hook wiring (declarative)
├── bin/factory                  factory CLI on the Bash PATH
├── scripts/factory.js           the CLI: init, resume, state, gate, trace, verify, app, browser, doctor, status
├── scripts/lib/                 core (state, run resolution), gates, verify, app runner, browser, intake, secrets
├── scripts/hooks/               the hook handlers
└── settings/unattended.json     optional permission profile for long/headless runs
```

### Hooks (`hooks/hooks.json`)

All handlers are silent unless an active factory run belongs to the session (or the call comes from a `factory:*` agent). Runs are found by session (a small registry in `~/.claude/factory-data/sessions/`), then by folder, so a repo cloned below the workspace folder is still guarded.

| Event | Handler | Purpose |
| --- | --- | --- |
| PreToolUse (Bash, PowerShell, Read, Edit, Write, Grep, Glob, ...) | `guard.js` | Role separation (orchestrator/planner/reviewer write only `.factory/`, QA only test files, devs never commit), the same rules for shell commands that write files, secret files blocked, env dumps blocked, git safety (no force-push, no push/commit on the default branch, no amend/reset --hard/history rewrite), commit-time scan of the staged diff for secrets and build junk |
| SubagentStart (`^factory:`) | `subagent-start.js` | Records the start time and injects repo root, branch, phase/mode and the CLI path into the agent |
| SubagentStop (`^factory:`) | `subagent-gate.js` | The agent cannot finish until its required file exists, was written during this task and passes the phase gate (max 2 send-backs per task) |
| Stop | `stop-gate.js` | When the run is `finishing`: re-runs final verification; pass = done, fail = back to phase 10 (max 3 times, then asks you) |
| SessionStart | `session-start.js` | After a resume or context compaction: re-injects phase, counters and recent log so the orchestrator continues correctly. In another session: tells Claude a run exists and how to resume it |
| SessionEnd | `session-end.js` | Stops dev servers the factory started; logs the interruption |

## Installation

Requirements: Claude Code 2.1.300+, Node.js (any current LTS), Git (on Windows, Git for Windows provides Git Bash). Recommended: GitHub CLI `gh`, logged in (`gh auth login`), for private repos, issue fetching and PR creation.

From the harness folder (it contains the local marketplace):

```
claude plugin marketplace add Arqamansari23/Software-factory-
claude plugin install factory@harness
```

Installing `factory` also installs and enables its dependency **`impeccable`** (Paul Bakaus, Apache-2.0, listed in the same marketplace and pinned to a commit of v4.13.7); the success message lists it. Impeccable's launcher downloads its detector engine once, checksum-verified, on first use. Then run the one-time check `node <plugin>/scripts/factory.js doctor` (or `factory doctor` in a Claude Code Bash shell): it reports missing tools (git, gh login, docker) and installs/launch-tests the browser CLI. Start a new session and check `/plugin` (Installed), `/agents`, `/hooks`. After editing the plugin source run `claude plugin marketplace update harness` and `claude plugin update factory@harness` (or `/reload-plugins` in a session). For a quick test without installing, from a clone of this repository: `claude --plugin-dir ./plugins/factory`.

Uninstall: `claude plugin uninstall factory@harness`.

## Permissions for long runs

The factory never changes your permission settings. Options, safest first:
- Interactive, approve as you go (default).
- `claude --permission-mode acceptEdits --settings <plugin>/settings/unattended.json`: file edits, the factory CLI, git/gh steps, common toolchains and the browser are pre-approved; secret files are hard-denied.
- `--permission-mode auto` where your plan offers it.

The guard hook enforces the factory's rules in every mode, including `bypassPermissions`.

Headless (`claude -p`) works too. Start the prompt with the skill: `claude -p "/factory:run <requirements> <repo URL>" --permission-mode acceptEdits --settings ...\unattended.json --max-budget-usd 25 --output-format json`. A paused run ends the headless call; continue it interactively with `/factory:run resume`.

## Stop-and-ask

The run pauses only for: ambiguous requirements; BLOCKING items in NEEDS-HUMAN-INPUT (typically: create `.env` from the example, start a database, provide a test account); a round cap reached; an unapproved RISK (destructive) step; a gate failing after one retry; a repo that cannot be located/cloned; out-of-scope requests. The factory never reads or writes your `.env` files. You create them yourself and the app uses them.

## Browser

QA and the frontend dev drive a headless Chrome with **agent-browser** (vercel-labs/agent-browser, Apache-2.0): a native CLI whose background daemon keeps the browser open, so each step is one short shell call and a whole scenario can run as one `batch` call. Agents call it through `factory browser <command>`, which:
- installs the pinned version (`0.45.0`, see `scripts/lib/browser.js`) privately under `~/.claude/factory-data/tools/` on first use: no global npm install, nothing started in your other sessions;
- gives every run its own isolated browser session (`factory-<run_id>`);
- resolves screenshot/pdf paths against the repo root and creates the folders;
- is closed by `factory app stop`, `/factory:run abort` and the SessionEnd hook.

It uses your installed Google Chrome; if there is none, run the CLI's own `install` command once (downloads Chrome for Testing). `factory doctor` checks all of this. Overrides: `FACTORY_AGENT_BROWSER=<path to binary>`, `FACTORY_AGENT_BROWSER_VERSION=<version>`.

Measured on this machine (same QA flow on the demo app: open, snapshot, fill, click, wait, screenshot, error case, console): agent-browser 1.7 s and ~320 characters of tool output; Playwright MCP 2.6 s plus 1.6 s server start and ~2,200 characters. Output size is what the agent reads, so that is the main saving: about 7 times fewer tokens per browser step, and `batch` cuts the number of agent turns.

## Frontend design quality (Impeccable)

The frontend dev, reviewer and QA use **Impeccable** so the UI does not come out as generic AI output: the `impeccable:impeccable` skill (principles, the craft floor read before every UI edit, playbooks such as `harden`, `adapt`, `clarify`, `polish`, `critique`, `audit`) and its deterministic 62-rule detector. `factory:frontend-design` adapts it to factory runs:

- **Refinement by default**: the client's existing brand and design system win; steer playbooks (`bolder`, `colorize`, `delight`, ...) only when the request asks.
- **No interviews**: product context is inferred from the request and repo and labelled as inferred (Impeccable's own unattended fallback).
- **No repo pollution**: `PRODUCT.md`/`DESIGN.md` generated for the run and `.impeccable/` are git-excluded; waivers live in `.factory/design/design_waivers.md`.
- **Design gate**: `factory design check` scans the UI files the run changed at the base branch and now; only NEW findings count (pre-existing design debt is ignored), error/warning findings fail unless waived with evidence, advisory findings are informational. A wiring snapshot (`factory design before <files>`) proves existing links, forms and handlers survive the change. Phase 7 requires `Verdict: PASS` in `reports/design_report.md`; the reviewer audits waivers and runs `critique`/`audit` on touched screens; QA scans the rendered pages (`factory design scan-url <url> [--viewport 390x844]`); final verify has a `design` step, so the Stop gate enforces it too.
- If the engine is unavailable the gate reports `NOT RUN`, which is never a pass.

## Backend and database best practices

The backend dev and the reviewer apply these automatically:

| Skill | Used when | Source (license) |
| --- | --- | --- |
| `factory:db-postgres` | PostgreSQL schema, migrations, indexes, queries, RLS | Supabase `supabase-postgres-best-practices` (MIT) |
| `factory:db-mysql` | MySQL/MariaDB schema, indexes, online DDL, locking | PlanetScale `mysql` (MIT) |
| `factory:db-mongodb-schema`, `-queries`, `-connection`, `-search` | MongoDB data modelling, indexing/query tuning, client setup, Atlas Search | MongoDB `agent-skills` (Apache-2.0) |
| `factory:db-firestore`, `db-firestore-rules`, `db-firebase-rules-audit`, `firebase-auth` | Firestore data model/indexes/SDK, writing and auditing security rules, Firebase Authentication. Real projects are never touched: the guard allows only the local emulator from the Firebase CLI | Google `firebase/agent-skills` (Apache-2.0) |
| `factory:api-contracts` (+ `references/api-design.md`) | every interface change; **existing contracts are frozen** (additive changes only, verified by diffing contract files against the base branch) | factory rules + claudekit `backend-api-design` (MIT) |
| `factory:backend-security` (+ `references/authentication.md`, `security.md`) | auth, sessions, permissions, input handling, secrets | factory rules + claudekit `backend-authentication` / `backend-security` (MIT) |

Discovery records the database engine in `project.md` > Database; `factory:database-migrations` routes to the matching engine skill. The repo's own schema, ORM, migration tool and conventions always win; examples in these skills (SQL, TypeScript, Python, ...) illustrate rules and are implemented in the repo's stack. Third-party skills are vendored with their LICENSE and a SOURCE.md (origin, commit, changes made). Changes: a factory note at the top (repo wins, no real databases, no MCP/cloud steps, RISK rule); MySQL: hosting advert removed and links made local; MongoDB search: the live-Atlas sample tour and script removed; Firebase: "deploy the rules" / `deploy --dry-run` steps replaced by emulator or static-audit validation.

## Stack skills (your knowledge, per technology)

Generic factory skills stay technology-neutral. Put what you learn about a stack in `~/.claude/skills/stack-<tech>/SKILL.md` (see `/factory:stack-skill-template`). Discovery lists matching stack skills in `project.md`; the agents load them. Without one, agents imitate the repo's patterns and say so in their reports.

## Tuning

| Knob | Where | Default |
| --- | --- | --- |
| Round caps | `cap_plan_review`, `cap_code_review`, `cap_qa`, `cap_verify`, `cap_total_rounds` in `state.md` (`factory state set cap_qa=4`); defaults in `scripts/lib/intake.js` | 2, 3, 3, 2, 8 |
| Stop-hook verify attempts | `cap_stop_attempts` | 3 |
| Turn limit per agent | `maxTurns` in each agent file | planner 40, reviewer 50, devs 120, QA 80 |
| Model per agent | `model` in each agent file | opus: planner, reviewer; sonnet: devs, QA |
| Verify step timeout / server wait | `verify_timeout_sec`, `server_wait_sec` in `project.md` | 900 s / 180 s |

## Known limitations

- Shell-command role checks are heuristic: they catch common file-writing commands, redirects and in-place edits. The checks on the Edit and Write tools are exact.
- Secret detection is by file name plus high-signal content patterns in staged diffs; unusual secrets can still slip through (the reviewer checklist covers this).
- "New failure lines" in a step that already failed at baseline are compared heuristically (numbers and timings are normalised).
- One active run per repo. While a run is active, its session cannot edit app code directly (`/factory:run abort` first to take over by hand).
- PR creation needs `gh` logged in for GitHub (`glab` for GitLab). Without it the branch is pushed and you get a compare link; without push rights the run ends with a local commit.
