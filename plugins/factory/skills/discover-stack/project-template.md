# Project profile

<!-- Written by the orchestrator in Phase 1. Every command needs a source or the value NOT CONFIGURED. -->

## Stack
- Languages (+ versions if pinned):
- Frameworks / major libraries:
- Package manager (from lockfile):
- Monorepo / packages touched by this request:

## Database
- Engine(s) + version (from compose files, CI services, connection-string templates, ORM config): e.g. PostgreSQL 16 / MySQL 8 / MongoDB 7 / Firestore / none
- ORM / ODM / query layer:
- Migration tool, folder and naming scheme (or "schema sync" / "none"):
- Local/test database for tests (how it is provided):
- Engine best-practice skill to load: `factory:db-postgres` | `factory:db-mysql` | `factory:db-mongodb-schema` (+ queries/connection/search) | `factory:db-firestore` (+ `db-firestore-rules`) | none
- Firebase (if used): products in use (Firestore edition, Auth, Storage), rules files (`firestore.rules`, `storage.rules`), indexes file, emulator config and rules-test command (or "none")
- Machine-readable API contracts in the repo (OpenAPI, GraphQL schema, .proto, JSON schema): paths or "none"

## Design context (frontend)
- UI framework / component library / styling approach:
- Design system sources (tokens, theme files, Storybook):
- PRODUCT.md / DESIGN.md at repo root: present | missing

## Commands

The factory CLI parses this block: one `key: value` per line; unknown = `NOT CONFIGURED`.
`factory verify` runs install, lint, typecheck, build, unit_test, e2e in that order.

```factory-commands
install: NOT CONFIGURED
lint: NOT CONFIGURED
typecheck: NOT CONFIGURED
build: NOT CONFIGURED
unit_test: NOT CONFIGURED
e2e: NOT CONFIGURED
e2e_needs_server: no
dev_server: NOT CONFIGURED
app_url: NOT CONFIGURED
unit_test_dir: NOT CONFIGURED
e2e_dir: NOT CONFIGURED
verify_timeout_sec: 900
server_wait_sec: 180
```

Optional keys:
- `dev_server_<name>` + `app_url_<name>` for several local processes (e.g. `dev_server_backend`, `dev_server_frontend`); use these instead of `dev_server`/`app_url`.
- `shell: bash | powershell | cmd` (default: Git Bash on Windows, sh elsewhere).
- `test_dir` (extra folder where QA may write tests).
- `e2e_needs_server: yes` when the e2e command expects the app already running (the factory starts it); `no` when the e2e tool starts the server itself.

### Command sources
| Key | Source (file and section) | Notes |
| --- | --- | --- |
| install | | |
| lint | | |
| typecheck | | |
| build | | |
| unit_test | | |
| e2e | | |
| dev_server* | | |

## Running locally
- How to start the app (and each service):
- URL / port / entrypoint to test against:
- Readiness check (URL or output line):
- Services needed (database, cache, ...) and how they are provided locally:
- Env vars required (names only; local default available? yes/no):
- QA modes possible here: browser / API-call / CLI-run (and why)

## Conventions
- Repo instructions for agents/contributors (CLAUDE.md, AGENTS.md, CONTRIBUTING):
- Layout:
- Naming:
- Patterns (errors, validation, data access, state, styling):
- Lint/format rules that apply:
- Unit test style and location:
- E2E test style and location:
- Commit message style:
- Do-not-touch areas (generated, vendored):

## Stack skills
- Matching `stack-*` skills: (names) or "none, agents imitate repo patterns"

## NEEDS-HUMAN-INPUT
| # | Item | Why it is needed | BLOCKING / NON-BLOCKING |
| --- | --- | --- | --- |

## Notes and conflicts
- (e.g. README says X, CI does Y; CI wins. Baseline: steps already failing before any change.)
