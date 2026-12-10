# Software Factory for Claude Code

A stack-independent, multi-agent delivery pipeline for **changing existing repositories**: give it a requirement or a bug report (plus the repo or issue URL) and it plans, designs, builds, reviews, tests and verifies the change, then opens a draft pull request with every acceptance criterion and its evidence.

It is a [Claude Code](https://code.claude.com) plugin made of skills, subagents and hooks. No external service and no API key beyond Claude Code itself.

```
/factory:run Add a "Forgot password" link on the login page that emails a reset link. https://github.com/acme/shop
```

**Pipeline:** intake → discovery + baseline → planning (acceptance criteria) → backend design → frontend design → plan review → backend build → frontend build → code review → QA (real browser) → final verification → PR. Gates are checked by scripts, not by agent claims; hooks enforce roles (the orchestrator never writes code, reviewers are read-only), block secrets and unsafe git, and re-run verification before a run can finish.

Full documentation: [plugins/factory/README.md](plugins/factory/README.md).

## Install

Requirements: Claude Code (any paid plan, v2.1.300 or later), Node.js, Git, Google Chrome. Recommended: the GitHub CLI (`gh`), logged in, for private repos, issues and PR creation.

```
claude plugin marketplace add Arqamansari23/Software-factory-
claude plugin install factory@harness
```

Installing `factory` also installs its dependency **Impeccable** (frontend design quality) automatically. Then run the one-time check, which reports missing tools and downloads the browser tool and Impeccable's detector engine:

```
node ~/.claude/plugins/cache/harness/factory/<version>/scripts/factory.js doctor
```

(or `factory doctor` from a Bash shell inside Claude Code, where the plugin's `bin/` is on the PATH).

Update: `claude plugin marketplace update harness`, then `claude plugin update factory@harness`.

## Use

Open Claude Code inside the client repo, or in a workspace folder (the factory clones the repo there when you give its URL):

| Command | Effect |
| --- | --- |
| `/factory:run <requirements> [repo or issue URL]` | start a run on branch `factory/<slug>` |
| `/factory:run status` | phase, counters, recent log |
| `/factory:run resume` | continue an unfinished run (also in a new session) |
| `/factory:run abort` | stop the run; the branch is kept |

The run pauses and asks you only when it must (missing `.env`, a destructive step to approve, a round limit reached). Every project keeps its own run state in a git-excluded `.factory/` folder, so several projects can run in separate sessions.

## What is inside

- **Agents:** planner, backend-dev, frontend-dev, reviewer, qa-tester.
- **Skills:** orchestrator, stack discovery, planning, API contracts (existing contracts stay frozen), backend security, safe migrations, database best practices (PostgreSQL, MySQL, MongoDB, Firestore), frontend design (Impeccable), UI/UX, unit and end-to-end testing, code review, bug-fix regression.
- **Tools:** a factory CLI (state, gates, baseline-aware verification, local app runner, headless browser via agent-browser, design gate via Impeccable's detector).

## License

MIT, see [LICENSE](LICENSE). Third-party material keeps its own license; each vendored skill folder contains its `LICENSE` and a `SOURCE.md` listing origin, commit and changes:

- PostgreSQL rules: [supabase/agent-skills](https://github.com/supabase/agent-skills) (MIT)
- MySQL rules: [planetscale/database-skills](https://github.com/planetscale/database-skills) (MIT)
- MongoDB skills: [mongodb/agent-skills](https://github.com/mongodb/agent-skills) (Apache-2.0)
- Firebase skills: [firebase/agent-skills](https://github.com/firebase/agent-skills) (Apache-2.0)
- API design, authentication and security references: [mrgoonie/claudekit-skills](https://github.com/mrgoonie/claudekit-skills) (MIT)
- Impeccable: [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0), installed from upstream as a dependency, not copied
- Browser automation: [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser) (Apache-2.0), downloaded on first use

## Develop

```
node --test tests/                          # script tests (temporary git repos, simulated hook input)
claude plugin validate ./plugins/factory    # manifest, skills, agents, hooks
claude --plugin-dir ./plugins/factory       # try the working copy without installing
```
