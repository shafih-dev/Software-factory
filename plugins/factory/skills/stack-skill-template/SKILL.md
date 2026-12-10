---
name: stack-skill-template
description: Guide and template for adding a new stack-specific skill (stack-<tech>) to the software factory. Use when the user asks to add, write or update a stack skill for a technology the factory met in a client repo.
disable-model-invocation: true
---

# Adding a stack skill

Generic factory skills stay technology-neutral. Knowledge about one technology lives in a separate **stack skill**.

## Naming and location
- Folder: `~/.claude/skills/stack-<tech>/SKILL.md` (lowercase, hyphens: `stack-django`, `stack-react-vite`, `stack-dotnet-efcore`).
- One technology (or one tightly coupled pair) per skill. Add a version qualifier only if behaviour really differs between major versions (`stack-angular-legacy`).
- Never put stack skills inside the factory plugin folder (it is replaced on every plugin update). Stack skills are YOURS: keep them in `~/.claude/skills/`.

## How agents find it
1. Phase 1 (discover-stack) lists `~/.claude/skills/stack-*` folders whose `description` matches the technologies detected, and writes them under "Stack skills" in `.factory/project.md`.
2. Dev, reviewer and QA agents load those skills by name with the Skill tool.
3. The description is also visible to Claude's normal skill matching, so it must say precisely when it applies.

## What to include (keep SKILL.md under ~150 lines; put detail in supporting files)
- `description`: "Stack skill for <tech>. Use when a factory run or task touches a repo that uses <tech> (<detection signals: manifest dependency, config file names>)."
- Detection signals: files/dependencies that prove the repo uses this tech.
- Commands that are typical for this stack, as hints only. The repo's own scripts and CI always win and go in project.md.
- Conventions and idioms: project layout, where routes/models/components/tests live, naming.
- Testing: unit and e2e tooling commonly used with this stack, how to run a single test, common fixtures.
- Migrations/data: how schema changes are usually made and what is destructive.
- Pitfalls: things agents commonly get wrong in this stack.
- The mandatory rule: "If the repo already does it differently, follow the repo."

## What NOT to include
- Secrets, client names, client-specific URLs
- Long tutorials or copied documentation (link to official docs instead)
- Pinned tool versions unless essential

## Workflow
1. Copy `template/SKILL.template.md` to `~/.claude/skills/stack-<tech>/SKILL.md` and replace `TECH`.
2. Fill it in from what you learned on a real job (the run's `.factory/project.md` and reports are good sources).
3. Start a new Claude Code session (or check `/skills`) to confirm it loads.
