---
name: discover-stack
description: Factory pipeline Phase 1. Inspect an unfamiliar existing repository and write .factory/project.md (stack, exact install/lint/typecheck/build/test/run/e2e commands, local URLs, services, env var names, conventions, NEEDS-HUMAN-INPUT). Use during a /factory:run run, or when asked to profile how an existing repo is built, tested and run.
user-invocable: false
---

# Discover stack

Goal: an accurate, evidence-backed `.factory/project.md`. Accuracy beats completeness.
A command you cannot back with evidence is written as `NOT CONFIGURED`, never guessed.
Right after this skill the orchestrator runs `factory verify --baseline`, which EXECUTES every configured command on the untouched repo. Wrong commands show up there immediately, so be exact.

## Procedure

1. Read `.factory/request.md` (and `.factory/issue.md` if present) so you know which parts of the repo matter.
2. Read the repo's own instructions for AI agents and contributors first: `CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.cursorrules`, `CONTRIBUTING*`. Rules there override the heuristics below; summarise them under Conventions.
3. Collect evidence in this priority order (higher wins on conflict):
   1. CI/CD pipeline definitions (what the team actually runs on every change)
   2. Task runners and scripts checked into the repo (script sections of manifests, make-style files, `scripts/` folders, task files)
   3. Contributor docs (README, CONTRIBUTING, docs/)
   4. Manifests and lockfiles (language, package manager, frameworks)
   5. Tool config files (lint, format, test, type-check, e2e configs)
   6. Code layout and existing tests
   See [signals.md](signals.md) for where to look and how to read each kind of evidence.
4. For every command record its source (file + line or section). No source = `NOT CONFIGURED`.
5. Detect the package manager from the lockfile that is present, not from habit. `install` is the reproducible install the CI uses (frozen-lockfile style when CI does that).
6. How to run the app locally:
   - One process: `dev_server` + `app_url` (a URL that answers when ready: health route, home page, API root).
   - Several processes (e.g. API + web): `dev_server_backend` + `app_url_backend`, `dev_server_frontend` + `app_url_frontend` (any `dev_server_<name>` / `app_url_<name>` pair works; backend-like names start first).
   - Commands must keep running in the foreground (the factory starts them in the background itself). Never append `&`.
   - CLI tools/libraries: `dev_server: NOT CONFIGURED`, and describe the entry command under "Running locally".
7. Services and environment:
   - Services the app needs (database, cache, queue, browser, emulator): look at compose files, CI service containers, docs. If a compose file provides them, a `services_up` command may be recorded under "Running locally" as a NEEDS-HUMAN-INPUT suggestion; do not run it yourself.
   - Env vars: read only TEMPLATES (`.env.example`, `.env.sample`, docs). Record variable NAMES and whether a local default exists. Never read or create real `.env` files.
8. Database and contracts: identify the database engine(s) and version, the ORM/ODM, the migration tool and folder, and how tests get a database; fill the "Database" section of the template, including the matching engine skill. Also list machine-readable API contract files (OpenAPI/Swagger, GraphQL schema, `.proto`, JSON schemas): the reviewer diffs them to prove existing contracts did not change.
9. Conventions: sample 3-5 representative files per area you expect to change: folder layout, naming, error handling, validation, data access, state management, styling, test style and location, commit message style (from `git log --oneline -20`).
10. Stack skills: list `stack-*` skills whose description matches the detected technologies, from `~/.claude/skills/stack-*/SKILL.md` and the repo's `.claude/skills/stack-*`. If none: "none, agents imitate repo patterns".
11. NEEDS-HUMAN-INPUT: missing env values, credentials, databases, external services, test accounts, licenses, unclear commands. Mark each `BLOCKING` (cannot build/test/run what the request needs without it) or `NON-BLOCKING`.
12. Write `.factory/project.md` using [project-template.md](project-template.md) exactly, including the fenced `factory-commands` block the factory CLI parses.

## Rules

- Never read, print or copy secret files (`.env`, keys, credential files). Templates such as `.env.example` are fine. The guard hook blocks secret reads during a run.
- Never invent env values. Name the variable and mark it NEEDS-HUMAN-INPUT.
- You may run quick, harmless checks (`--version`, `--help`, listing scripts) to settle a doubt. Do not install dependencies or start servers here; the baseline does that.
- Prefer the exact invocation CI uses (flags, working directory). If a command must run in a subfolder, write it as `cd <dir> && <cmd>`.
- Commands run through Git Bash on Windows (sh elsewhere). If the repo's commands need PowerShell or cmd, set `shell: powershell` / `shell: cmd`.
- If CI runs something you cannot run locally (cloud services, secrets), record the local equivalent if one exists, otherwise `NOT CONFIGURED` with the reason.
- Monorepo: one commands block for the packages this request touches; note the others briefly.
- If the repo already documents its own setup differently from these heuristics, follow the repo.

## Done when

`project.md` exists; every command has a source or is `NOT CONFIGURED`; the `factory-commands` block parses as `key: value` lines; NEEDS-HUMAN-INPUT marks each item BLOCKING or NON-BLOCKING.
