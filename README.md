# Software Factory for Claude Code

A Claude Code plugin that delivers **changes and bug fixes on existing repositories** with a team of AI agents. You give it a requirement (and optionally the repo or GitHub issue URL). It plans, designs, builds, reviews, tests and verifies the change on a separate branch, then gives you a summary with every acceptance criterion and the evidence that it works.

```
/factory:run Add a "Forgot password" link on the login page that emails a reset link.
```

- Works with any tech stack (it discovers how the repo is built, tested and run).
- The AI never marks its own work as done: scripts check every phase, hooks enforce the rules (for example, the orchestrator never writes code, reviewers cannot edit, secrets and unsafe git commands are blocked).
- Everything happens locally on a new branch; your `main` branch is never touched.

---

## Contents

1. [Requirements](#1-requirements)
2. [Installation (one time per computer)](#2-installation-one-time-per-computer)
3. [Check the installation](#3-check-the-installation)
4. [Run the factory](#4-run-the-factory)
5. [Command reference](#5-command-reference)
6. [What happens during a run](#6-what-happens-during-a-run)
7. [When the factory pauses](#7-when-the-factory-pauses)
8. [Git: what changes and what does not](#8-git-what-changes-and-what-does-not)
9. [Several projects at the same time](#9-several-projects-at-the-same-time)
10. [Update and uninstall](#10-update-and-uninstall)
11. [Troubleshooting](#11-troubleshooting)
12. [What is inside, credits and license](#12-what-is-inside-credits-and-license)

---

## 1. Requirements

| Needed | Why | Check |
| --- | --- | --- |
| **Claude Code** VS Code extension (or the Claude Code CLI), any paid Claude plan | runs the factory | the Claude panel opens in VS Code |
| **Node.js** (current LTS) | runs the factory scripts | `node --version` |
| **Git** (on Windows: Git for Windows) | branches and commits | `git --version` |
| **Google Chrome** | browser testing of web apps | installed normally |
| **GitHub CLI `gh`** (recommended) | private repos, GitHub issues, automatic draft PRs | `gh --version` |
| Docker (optional) | only if a project starts its database with Docker | `docker --version` |

Install `gh` on Windows with `winget install --id GitHub.cli`, then run `gh auth login` once (GitHub.com, HTTPS, log in with the browser).

---

## 2. Installation (one time per computer)

The plugin is installed for your user account, so do this **once**; it then works in every project.

Installing needs the `claude` command in a terminal. The VS Code extension contains Claude Code, but on Windows typing `claude` in CMD or PowerShell usually fails with:

```
'claude' is not recognized as an internal or external command
```

Choose **Option A** (install the Claude Code CLI, so `claude` works everywhere) or **Option B** (no install: call the `claude.exe` that ships inside the VS Code extension by its full path). Both give the same result.

### Option A: install the Claude Code CLI (recommended)

1. Install the CLI:
   - Windows (PowerShell): `irm https://claude.ai/install.ps1 | iex`
   - macOS / Linux: `curl -fsSL https://claude.ai/install.sh | bash`
2. Close and reopen the terminal; `claude --version` must print a version.
3. Add the marketplace and install the plugin (any folder):

   ```
   claude plugin marketplace add shafih-dev/Software-factory
   claude plugin install factory@harness
   ```

   Expected output:

   ```
   ✔ Added marketplace: harness (declared in user settings)
   ✔ Installed plugin: factory@harness (scope: user) (+ 1 dependency: impeccable)
   ```

4. Continue with [section 3, check the installation](#3-check-the-installation).

### Option B: use the `claude.exe` inside the VS Code extension (Windows, no install)

1. Find the extension version. Open `%USERPROFILE%\.vscode\extensions\` in File Explorer and look for the newest folder named `anthropic.claude-code-<version>-win32-x64` (for example `anthropic.claude-code-2.1.341-win32-x64`). In the commands below, replace `2.1.341` with your version.

2. Open **CMD** (any folder) and add the marketplace:

   ```
   "%USERPROFILE%\.vscode\extensions\anthropic.claude-code-2.1.341-win32-x64\resources\native-binary\claude.exe" plugin marketplace add shafih-dev/Software-factory
   ```

   Expected output:

   ```
   SSH not configured, cloning via HTTPS: https://github.com/shafih-dev/Software-factory.git
   Refreshing marketplace cache (timeout: 120s)…
   Cloning repository (timeout: 120s): https://github.com/shafih-dev/Software-factory.git
   Clone complete, validating marketplace…
   ✔ Added marketplace: harness (declared in user settings)
   ```

3. Install the plugin:

   ```
   "%USERPROFILE%\.vscode\extensions\anthropic.claude-code-2.1.341-win32-x64\resources\native-binary\claude.exe" plugin install factory@harness
   ```

   Expected output:

   ```
   ✔ Installed plugin: factory@harness (scope: user) (+ 1 dependency: impeccable)
   ```

   `impeccable` (frontend design quality) is installed automatically together with the factory.

4. Continue with [section 3, check the installation](#3-check-the-installation).

**Shortcut for Option B:** to type plain `claude ...` instead of the long path, run this once in the CMD window (it lasts until the window is closed), then use the Option A commands:

```
doskey claude="%USERPROFILE%\.vscode\extensions\anthropic.claude-code-2.1.341-win32-x64\resources\native-binary\claude.exe" $*
```

On macOS/Linux the bundled file is `~/.vscode/extensions/anthropic.claude-code-<version>-<platform>/resources/native-binary/claude`.

---

## 3. Check the installation

### Step 1: run the one-time check (`doctor`)

It checks the tools, then downloads the browser tool and the design engine. This takes about 30 seconds the first time.

Windows (CMD). `2.1.0` is the plugin version; if yours differs, look in `%USERPROFILE%\.claude\plugins\cache\harness\factory\` for the folder name:

```
node "%USERPROFILE%\.claude\plugins\cache\harness\factory\2.1.0\scripts\factory.js" doctor
```

Windows (PowerShell), finds the version automatically:

```
node (Get-ChildItem "$env:USERPROFILE\.claude\plugins\cache\harness\factory\*\scripts\factory.js" | Select-Object -Last 1).FullName doctor
```

macOS / Linux:

```
node ~/.claude/plugins/cache/harness/factory/*/scripts/factory.js doctor
```

A healthy result looks like this:

```
{
  "tools": {
    "git": true,
    "gh": false,
    "gh_authenticated": false,
    "glab": false,
    "docker": true,
    "node": "v20.11.1"
  },
  "browser": "ready (agent-browser via private install 0.45.0, browser launch 4s)",
  "design": "ready (impeccable plugin: impeccable-engine 0.1.41)",
  "data_dir": "C:\\Users\\<you>\\.claude\\factory-data",
  "advice": [
    "Install the GitHub CLI (gh) for private repos, issue fetching and PR creation."
  ]
}
```

What to check:

- `browser` must say **ready**. If it says `NOT ready`, install Google Chrome and run `doctor` again.
- `design` must say **ready**. If it says `NOT ready`, run the plugin install command again (it installs `impeccable`), then `doctor`.
- `advice` may list optional items only. The GitHub CLI (`gh`) is optional but recommended (see [Requirements](#1-requirements)).

### Step 2: restart VS Code

Close and reopen VS Code so the Claude panel loads the plugin. In the Claude panel, type `/`: `factory:run` must appear in the list.

---

## 4. Run the factory

1. **Open the project in VS Code.** Either open the already-cloned repository folder, or open an empty workspace folder (e.g. `C:\clients`) and give the repo URL in the request; the factory then clones it there.
2. Make sure the repository has **no uncommitted changes** (commit or stash them first).
3. In the Claude panel, **type** `/factory:run`, a space, and your requirement:

```
/factory:run Add a dark mode toggle in the header that remembers the choice after reload.
```

With a repository URL (used if already present in the folder, cloned otherwise):

```
/factory:run Add CSV export to the orders table. https://github.com/acme/shop
```

From a GitHub issue (the issue text and comments become the requirement):

```
/factory:run https://github.com/acme/shop/issues/42
```

> **Important: type the command yourself.** The factory starts only when **you** type `/factory:run`. If you paste a long, multi-line requirement, VS Code turns it into a "pasted text" attachment and Claude will refuse to start the pipeline. Type `/factory:run` by hand, then paste the requirement **as one single line** after it.

### Writing a good requirement

- Say **what** should happen for the user, not how to code it ("When the email is unknown, show the same message as for a known email").
- Mention limits and rules ("valid for 30 minutes", "only admins", "keep the existing login unchanged").
- One feature or one bug per run works best; you can run the next one afterwards.
- For bugs: what happens, what should happen, and how to reproduce it.

A full run usually takes **15 to 40 minutes** and uses your Claude plan's usage allowance.

---

## 5. Command reference

### In the Claude panel (VS Code)

| Command | What it does |
| --- | --- |
| `/factory:run <requirement>` | Start a new run in the current repository (branch `factory/<short-name>`) |
| `/factory:run <requirement> <repo URL>` | Same, using the repo in this folder or cloning it first |
| `/factory:run <GitHub issue URL>` | Start a run from a GitHub issue |
| `/factory:run status` | Show the current phase, rounds, pause reason and the last log entries |
| `/factory:run resume` | Continue an unfinished or paused run (also in a new session, after a crash or after closing VS Code) |
| `/factory:run abort` | Stop the run and its local servers; the branch and commits are kept |

When the factory pauses, **reply in the same chat** (e.g. `yes, approve`, `done`); no command is needed.

### In a terminal (optional, advanced)

Run inside the project folder. `F` below means `node "<plugin folder>/scripts/factory.js"` (the same path as in [section 3](#3-check-the-installation)).

| Command | What it does |
| --- | --- |
| `F doctor` | Check tools, browser and design engine |
| `F status` | Same as `/factory:run status` |
| `F verify` | Re-run all checks (install, lint, typecheck, build, unit tests, e2e, design) and compare with the baseline |
| `F app start` / `F app status` / `F app stop` | Start, inspect or stop the project's local servers |
| `F design check` | Run the frontend design gate (new design problems in changed UI files) |
| `F gate <phase>` | Check that a phase produced its required files |
| `F trace` | Show which files mention each acceptance criterion |

---

## 6. What happens during a run

| Phase | Who | Result (in the project's `.factory/` folder) |
| --- | --- | --- |
| 0 Intake | orchestrator | `request.md` (cleaned requirements), `state.md`, branch created |
| 1 Discovery + baseline | orchestrator | `project.md` (stack, commands, database, what is missing) and `reports/baseline_report.md` (what already passes or fails **before** any change) |
| 2 Planning | planner agent | `plan/*.md` with numbered acceptance criteria (AC-1, AC-2 ...), review checklist, QA scenarios |
| 3 Backend design | backend agent | `design/backend_implementation.md` with the exact API spec |
| 4 Frontend design | frontend agent | `design/frontend_implementation.md`, wired to that API spec |
| 5 Plan review | reviewer agent | `design/plan_review.md` (up to 2 revision rounds) |
| 6 Backend build | backend agent | code + tests, `reports/backend_report.md` |
| 7 Frontend build | frontend agent | code + tests, `reports/frontend_report.md`, `reports/design_report.md` |
| 8 Code review | reviewer agent | `reports/review_report.md` (up to 3 fix rounds) |
| 9 QA | QA agent | tests in a real browser and against the API, screenshots, e2e tests, `reports/qa_report.md` (up to 3 fix rounds) |
| 10 Final verify | scripts | `reports/verify_report.md` (compared with the baseline) |
| 11 Ship | orchestrator | `pr_summary.md`, final commit, push + draft PR if possible |

Stages that are not needed are skipped (e.g. a backend-only bug fix skips the frontend phases). Watch progress with `/factory:run status` or open `.factory/log.md`.

**"Not verified" is never "passed".** If a project has no unit tests or e2e tests configured, those checks are reported as *not verified* in the final summary.

---

## 7. When the factory pauses

It stops and asks you only when it really needs a human, for example:

| Pause | What to do |
| --- | --- |
| Missing secrets / services (`.env`, database, test account) | Create the file or start the service yourself (the factory never reads or writes secret files), then reply `done` |
| RISK approval (security-sensitive or destructive change) | Read the item, reply `yes` or explain what to change |
| Unclear requirement | Answer the questions |
| A review/QA round limit reached | Reply e.g. `allow one more round`, or decide how to continue |

The message always starts with `FACTORY PAUSED`, explains why and lists what it needs. You can also close VS Code and continue later with `/factory:run resume`.

---

## 8. Git: what changes and what does not

| What | Where | Affects GitHub? |
| --- | --- | --- |
| New branch `factory/<short-name>` | your local clone only | no |
| Checkpoint commits | that local branch only; `main` is never committed to | no |
| `.factory/` (plans, reports, screenshots) | local, excluded from git, never committed | no |
| **Push + draft pull request** | **Phase 11 only**, if the repo has a remote and you have push rights | **yes** |

**Keep everything local (no push, no PR):** inside the project run `git remote remove origin` before starting. Undo later with `git remote add origin <repo URL>`.

**Throw away a test run:**

```
git switch main
git branch -D factory/<short-name>
```

and delete the `.factory` folder if you like.

---

## 9. Several projects at the same time

- Every project keeps its own run in its own `.factory/` folder; projects never share state.
- Use **one VS Code window (one Claude session) per project**, opened in that project's folder.
- One active run per repository. For two features in the same repo at the same time, create a second working copy (`git worktree add ../myrepo-feature-b`) and run the second one there.
- If two projects use the same local port (e.g. 3000), do not run their dev servers at the same moment.

---

## 10. Update and uninstall

If you installed with option B, replace `claude` in the commands below with the full `claude.exe` path from [option B](#2-installation-one-time-per-computer), or use the `doskey` shortcut.

Update to the latest version of the plugin:

```
claude plugin marketplace update harness
claude plugin update factory@harness
```

Then restart VS Code.

Uninstall:

```
claude plugin uninstall factory@harness
claude plugin uninstall impeccable@harness
claude plugin marketplace remove harness
```

---

## 11. Troubleshooting

| Problem | Solution |
| --- | --- |
| `'claude' is not recognized` | Use [Installation option A or B](#2-installation-one-time-per-computer) (option B calls the `claude.exe` inside the VS Code extension by its full path) |
| `/factory:run` does not appear in the `/` menu | Restart VS Code; check `claude plugin list` shows `factory@harness` enabled |
| Claude says it cannot start the pipeline / "only you can start it" | Type `/factory:run` yourself and paste the requirement as one line (long pastes become attachments) |
| "Working tree has uncommitted changes" | Commit or stash your changes, then start again |
| "No git repository in ..." | Open the repository folder, or add the repo URL to the request |
| `doctor` says browser NOT ready | Install Google Chrome, run `doctor` again |
| `doctor` says design NOT ready | Run `claude plugin install factory@harness` again (it installs `impeccable`), then `doctor` |
| Run paused for `.env` / database | Create `.env` / start the service as the message says, reply `done` |
| Push failed (`Permission ... denied`) | Git is logged in to a GitHub account without access to that repo; the work stays committed locally. Fix the account (`gh auth login`) and push the branch yourself |
| Many permission prompts | Normal: approve them, or choose a less strict permission mode in Claude Code. The factory's own rules stay enforced in every mode |
| VS Code was closed during a run | Open the project again and type `/factory:run resume` |

---

## 12. What is inside, credits and license

- **Agents:** planner, backend-dev, frontend-dev, reviewer, qa-tester.
- **Skills:** orchestrator, stack discovery, planning, API contracts (existing APIs stay unchanged), backend security, safe database migrations, PostgreSQL / MySQL / MongoDB / Firestore best practices, frontend design (Impeccable), UI/UX, unit and end-to-end testing, code review, bug-fix regression.
- **Tools:** the factory CLI (state, gates, baseline-aware verification, local app runner, headless browser, design gate).
- Detailed technical documentation: [plugins/factory/README.md](plugins/factory/README.md).

### License

MIT, see [LICENSE](LICENSE). Third-party material keeps its own license; each vendored skill folder contains its `LICENSE` and a `SOURCE.md` (origin, commit, changes):

- PostgreSQL rules: [supabase/agent-skills](https://github.com/supabase/agent-skills) (MIT)
- MySQL rules: [planetscale/database-skills](https://github.com/planetscale/database-skills) (MIT)
- MongoDB skills: [mongodb/agent-skills](https://github.com/mongodb/agent-skills) (Apache-2.0)
- Firebase skills: [firebase/agent-skills](https://github.com/firebase/agent-skills) (Apache-2.0)
- API design, authentication and security references: [mrgoonie/claudekit-skills](https://github.com/mrgoonie/claudekit-skills) (MIT)
- Impeccable: [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0), installed from upstream as a dependency
- Browser automation: [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser) (Apache-2.0), downloaded on first use

### Develop the plugin

```
node --test tests/                          # script tests
claude plugin validate ./plugins/factory    # check manifest, skills, agents, hooks
claude --plugin-dir ./plugins/factory       # try the working copy without installing
```
